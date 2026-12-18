import { randomUUID } from 'node:crypto';
import { newDatabaseClient } from '../../packages/database/src/index.ts';
import { loadConfig } from '../../packages/database/src/configuration/config.ts';
import { seedCy } from '../../packages/database/src/seed/seed-cy.ts';
import {
	DOCUMENT_SET_ID,
	DOCUMENT_SOURCE_SYSTEM_ID,
	EXAMINATION_STATUS_ID,
	GATEWAY_3_DECISION_ID,
	VIRUS_CHECK_STATUS_ID
} from '../../packages/database/src/seed/static-data/ids/index.ts';
import {
	gateway3DocumentsAnswer,
	gateway3RequiredSubmissionDocuments,
	gateway3Resubmission,
	type Gateway3SubmissionDocument
} from '../fixtures/manage/gateway-3.ts';

/** When the seeded LPA submitted Gateway 3, matching the Gateway 3 actual date seedCy sets */
const GATEWAY_3_SUBMITTED_DATE = new Date('2026-08-01T12:00:00.000Z');

export type Gateway3SubmissionDocumentsSeedOptions = {
	documents?: readonly Gateway3SubmissionDocument[];
	/** Examination website the LPA entered in the Portal Gateway 3 submission */
	examinationWebsiteUrl?: string;
	/** Examination website the LPA entered later, in the Portal examination submission, which is marked as submitted */
	examinationSubmissionWebsiteUrl?: string;
	submitted?: boolean;
	resubmission?: boolean;
};

/**
 * Seeds a manage case with Gateway 3 submission documents already added by the LPA.
 * Defaults to every required document, so the case can move on to a Gateway 3 decision.
 * Pass examinationWebsiteUrl to also seed the examination website the LPA submitted. The submission is marked as
 * submitted too, as Manage only shows the Gateway 3 website once the LPA has submitted the declaration.
 */
export async function seedGateway3SubmissionDocuments({
	documents = gateway3RequiredSubmissionDocuments,
	examinationWebsiteUrl,
	examinationSubmissionWebsiteUrl,
	submitted = true,
	resubmission = false
}: Gateway3SubmissionDocumentsSeedOptions = {}) {
	if (process.env.ENVIRONMENT_SMOKE === 'true') {
		throw new Error('Gateway 3 submission document seeds are only for the isolated regression database');
	}
	const seededCase = await seedCy({
		gateway3Submission: resubmission
			? {
					decision: GATEWAY_3_DECISION_ID.RESUBMISSION_REQUIRED,
					completionDate: new Date(gateway3Resubmission.reportIssuedDate)
				}
			: undefined
	});
	const db = newDatabaseClient(loadConfig().db);
	try {
		const { id: caseId } = await db.case.findUniqueOrThrow({
			where: { reference: seededCase.reference },
			select: { id: true }
		});

		if (resubmission) {
			await db.gateway3Info.update({
				where: { caseId },
				data: { submissions: { create: { submittedDate: new Date(gateway3Resubmission.submittedDate) } } }
			});
		}
		const submissionDocuments = resubmission
			? [
					...documents,
					{ documentSetKey: 'G3_DOCUMENT_1', fileName: gateway3DocumentsAnswer.fileName },
					{ documentSetKey: 'G3_DOCUMENT_2', fileName: gateway3DocumentsAnswer.fileName2 }
				]
			: documents;

		// Content checks need document metadata; file transfers remain covered by the portal upload journeys.
		for (const { documentSetKey, fileName } of submissionDocuments) {
			const documentSetId = DOCUMENT_SET_ID[documentSetKey];
			if (!documentSetId) {
				throw new Error(`Unknown Gateway 3 document set "${documentSetKey}"`);
			}
			const guid = randomUUID();
			await db.document.create({
				data: {
					guid,
					name: guid,
					caseId,
					documentSetId,
					versions: {
						create: {
							version: 1,
							originalFilename: fileName,
							fileName,
							mime: 'application/pdf',
							size: 1,
							sourceSystem:
								documentSetId === DOCUMENT_SET_ID.G3_DOCUMENT_1
									? DOCUMENT_SOURCE_SYSTEM_ID.BACK_OFFICE
									: DOCUMENT_SOURCE_SYSTEM_ID.FRONT_OFFICE,
							virusCheckStatus: VIRUS_CHECK_STATUS_ID.SCANNED
						}
					}
				}
			});
			await db.document.update({ where: { guid }, data: { latestVersionId: 1 } });
		}

		if (examinationWebsiteUrl || !submitted) {
			await db.gateway3Info.update({
				where: { caseId },
				data: {
					...(examinationWebsiteUrl && { examinationWebsiteUrl }),
					...(!submitted && { actualDate: null }),
					...(examinationWebsiteUrl &&
						submitted &&
						!resubmission && {
							submissions: { updateMany: { where: {}, data: { submittedDate: GATEWAY_3_SUBMITTED_DATE } } }
						})
				}
			});
		}
		if (examinationSubmissionWebsiteUrl) {
			await db.examinationInfo.update({
				where: { caseId },
				// Manage only shows the Portal examination website once the LPA has submitted the examination
				data: { examinationWebsiteUrl: examinationSubmissionWebsiteUrl, status: EXAMINATION_STATUS_ID.SUBMITTED }
			});
		}
		return seededCase;
	} finally {
		await db.$disconnect();
	}
}
