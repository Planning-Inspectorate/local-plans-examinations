import { createHash, randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { newDatabaseClient } from '../../packages/database/src/index.ts';
import { seedCy } from '../../packages/database/src/seed/seed-cy.ts';
import {
	DOCUMENT_SET_ID,
	EXAMINATION_STATUS_ID,
	GATEWAY_3_DECISION_ID,
	PLAN_TYPE_ID,
	VIRUS_CHECK_STATUS_ID
} from '../../packages/database/src/seed/static-data/ids/index.ts';
import { BlobFileStorageAdapter } from '../../packages/lib/storage/blob-storage.ts';
import { settings, type Settings } from './settings.ts';

export function ownedCases(runId: string) {
	if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(runId)) {
		throw new Error('PERFORMANCE_RUN_ID must be a UUID');
	}
	return { deleteReason: `local-plans-performance:${runId}` };
}

function documentStorage(config: Settings) {
	return new BlobFileStorageAdapter({
		containerName:
			process.env.BLOB_STORE_CONTAINER || (config.local ? 'local-plans-performance' : 'local-planning-documents'),
		connectionString:
			process.env.BLOB_STORE_CONNECTION_STRING || (config.local ? 'UseDevelopmentStorage=true' : undefined),
		accountUrl: process.env.BLOB_STORE_ACCOUNT_URL,
		basePath: 'performance',
		createContainerIfNotExists: config.local
	});
}

async function seedPortalDocument(
	db: ReturnType<typeof newDatabaseClient>,
	config: Settings,
	caseId: string,
	runId: string
) {
	const buffer = await readFile('cypress/fixtures/files/test-document.pdf');
	const file = await documentStorage(config).upload(
		{ originalname: 'performance-document.pdf', mimetype: 'application/pdf', size: buffer.length, buffer },
		{ folderPath: `${runId}/${caseId}` }
	);
	const { guid } = await db.document.create({
		data: {
			name: file.id,
			caseId,
			documentSetId: DOCUMENT_SET_ID.G3_MAP_OF_POLICIES,
			versions: {
				create: {
					version: 1,
					originalFilename: file.fileName,
					fileName: file.fileName,
					mime: file.mimeType,
					size: file.size,
					blobStorageContainer: file.containerName,
					blobStoragePath: file.path,
					virusCheckStatus: VIRUS_CHECK_STATUS_ID.SCANNED
				}
			}
		}
	});
	await db.document.update({ where: { guid }, data: { latestVersionId: 1 } });
	return { guid, checksum: createHash('md5').update(buffer).digest('hex') };
}

export async function seedPerformanceCases(config: Settings, runId: string) {
	const where = ownedCases(runId);
	const db = newDatabaseClient(config.database);
	const references: Record<string, string[]> = { manage: [], portal: [] };
	try {
		const lpa = await db.lPA.findFirstOrThrow({ orderBy: { lpaCode: 'asc' } });
		const caseData = {
			...where,
			email: 'performance@example.gov.uk',
			caseOfficer: config.userId,
			caseOfficerName: 'Performance service account',
			planTypeLookup: { connect: { id: PLAN_TYPE_ID.LOCAL_PLAN } },
			lpas: { connect: { lpaCode: lpa.lpaCode } }
		};
		for (let index = 0; index < config.manageUsers; index++) {
			const { reference } = await seedCy({
				seedReferenceData: false,
				caseData: {
					...caseData,
					reference: `PLAN-${Date.now()}${index}`,
					planTitle: `Performance case ${index + 1}`,
					gateway1Info: { create: {} },
					gateway2Info: { create: {} },
					gateway3Info: { create: { submissions: { create: {} } } },
					examinationInfo: { create: {} }
				}
			});
			references.manage.push(reference);
			await writeFile(join(config.privateDir, `manage-${index + 1}.csv`), `${reference}\n`, { mode: 0o600 });
		}
		if (config.portalUsers) {
			const caseId = randomUUID();
			const submitted = new Date('2026-09-01T12:00:00Z');
			const { reference } = await seedCy({
				seedReferenceData: false,
				caseData: {
					...caseData,
					id: caseId,
					email: config.portalEmail,
					reference: `PLAN-${Date.now()}`,
					planTitle: 'Performance Portal case',
					submissionDate: submitted,
					gateway2Info: { create: { actualDate: submitted, reportIssuedDate: submitted } },
					gateway3Info: {
						create: {
							actualDate: submitted,
							submissions: {
								create: {
									submittedDate: submitted,
									completionDate: submitted,
									decision: GATEWAY_3_DECISION_ID.PROCEED_TO_EXAMINATION
								}
							}
						}
					},
					examinationInfo: {
						create: { status: EXAMINATION_STATUS_ID.SUBMITTED, submissionForExaminationDate: submitted }
					}
				}
			});
			// Readers can share the case and file; only their sessions need to be separate.
			references.portal = Array(config.portalUsers).fill(reference);
			const document = await seedPortalDocument(db, config, caseId, runId);
			await writeFile(join(config.privateDir, 'portal.csv'), `${reference},${document.guid},${document.checksum}\n`, {
				mode: 0o600
			});
		}
		await writeFile(join(config.privateDir, 'references.json'), JSON.stringify(references), { mode: 0o600 });
		await writeFile(join(config.resultsDir, 'cases.json'), JSON.stringify({ runId, references }, null, 2));
	} finally {
		await db.$disconnect();
	}
}

export async function cleanupPerformanceCases(config: Settings, runId: string) {
	const where = ownedCases(runId);
	const db = newDatabaseClient(config.database);
	try {
		// Only this workload's records; unexpected dependants make the transaction fail safely.
		await db.$transaction([
			db.caseHistory.deleteMany({ where: { case: where } }),
			db.document.updateMany({ where: { case: where }, data: { latestVersionId: null } }),
			db.documentVersionAvScan.deleteMany({ where: { documentVersion: { document: { case: where } } } }),
			db.documentVersion.deleteMany({ where: { document: { case: where } } }),
			db.document.deleteMany({ where: { case: where } }),
			db.gateway1Info.deleteMany({ where: { case: where } }),
			db.gateway2Info.deleteMany({ where: { case: where } }),
			db.gateway3Submission.deleteMany({ where: { gateway3Info: { case: where } } }),
			db.gateway3Info.deleteMany({ where: { case: where } }),
			db.examinationInfo.deleteMany({ where: { case: where } }),
			db.case.deleteMany({ where })
		]);
		if (config.portalUsers) {
			const storage = documentStorage(config);
			for (const file of await storage.list({ folderPath: `${runId}/` })) await storage.delete(file);
		}
	} finally {
		await db.$disconnect();
	}
}

if (import.meta.main) {
	const config = settings();
	const runId = process.env.PERFORMANCE_RUN_ID || '';
	if (process.argv[2] === 'seed') await seedPerformanceCases(config, runId);
	else if (process.argv[2] === 'cleanup') await cleanupPerformanceCases(config, runId);
	else throw new Error('Expected seed or cleanup');
}
