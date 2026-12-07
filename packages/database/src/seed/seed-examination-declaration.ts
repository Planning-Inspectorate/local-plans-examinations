import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { loadEnvFile } from 'node:process';
import { newDatabaseClient } from '../index.ts';
import { loadConfig } from '../configuration/config.ts';
import { DOCUMENT_SET_ID, DOCUMENT_SOURCE_SYSTEM_ID, VIRUS_CHECK_STATUS_ID } from './static-data/ids/index.ts';

// prettier-ignore
try { loadEnvFile(path.resolve(__dirname, '../../.env')); } catch {/* ignore errors*/}

const PLAN_REFERENCE = 'PLAN-001';
const REQUIRED_DOCUMENT_SET_IDS = [
	DOCUMENT_SET_ID.EX_LOCAL_PLAN,
	DOCUMENT_SET_ID.EX_MAP_OF_POLICIES,
	DOCUMENT_SET_ID.EX_G3_COMPLETION,
	DOCUMENT_SET_ID.EX_CONSULTATION_ENGAGEMENT,
	DOCUMENT_SET_ID.EX_CONSULTATION_PLAN,
	DOCUMENT_SET_ID.EX_STATEMENT_COMPLIANCE,
	DOCUMENT_SET_ID.EX_STATEMENT_SOUNDNESS
];

export async function seedExaminationDeclarationDocuments({
	documents = REQUIRED_DOCUMENT_SET_IDS.map((documentSetId) => ({ documentSetId, fileName: `${documentSetId}.pdf` }))
}: { documents?: { documentSetId: string; fileName: string }[] } = {}) {
	const dbClient = newDatabaseClient(loadConfig().db);

	try {
		const currentCase = await dbClient.case.findUnique({
			where: { reference: PLAN_REFERENCE },
			select: { id: true }
		});

		if (!currentCase) {
			throw new Error(`Case ${PLAN_REFERENCE} must be seeded before its examination documents`);
		}

		for (const { documentSetId, fileName } of documents) {
			const guid = randomUUID();

			await dbClient.document.create({
				data: {
					guid,
					name: guid,
					caseId: currentCase.id,
					documentSetId,
					versions: {
						create: {
							version: 1,
							originalFilename: fileName,
							fileName,
							mime: 'application/pdf',
							size: 1,
							sourceSystem: DOCUMENT_SOURCE_SYSTEM_ID.FRONT_OFFICE,
							virusCheckStatus: VIRUS_CHECK_STATUS_ID.NOT_SCANNED
						}
					}
				}
			});

			await dbClient.document.update({
				where: { guid },
				data: { latestVersionId: 1 }
			});
		}

		return null;
	} finally {
		await dbClient.$disconnect();
	}
}

if (import.meta.main) {
	seedExaminationDeclarationDocuments();
}
