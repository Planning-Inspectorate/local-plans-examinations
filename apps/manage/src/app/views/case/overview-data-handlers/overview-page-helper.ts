import type { PrismaClient } from '@pins/local-plans-database/src/client/client.ts';
import type { ManageService } from '#service';
import type { Request } from 'express';
import { DocumentUtil } from '@pins/local-plans-lib/util/documents.ts';
import {
	journeyFileUploadQuestionConfigs,
	fileUploaderCaseSessionKeyForField,
	type UploadDocumentRequest
} from '../controller.ts';
import { COMMON_CONSTS } from '../../../classes/common-consts.ts';
import { fileUploadQuestionProperties } from '../questions.ts';
import { sortGateway3Submissions } from '#util/util.ts';

export async function getOverviewData(db: PrismaClient, reference: string) {
	return db.case.findUnique({
		where: { reference },
		include: {
			lpas: true,
			contacts: true,
			gateway2Info: {
				select: {
					assessorName: true
				}
			},
			gateway3Info: {
				select: {
					programmeOfficerFirstName: true,
					programmeOfficerLastName: true,
					programmeOfficerEmail: true,
					assessorName: true,
					examinationWebsiteUrl: true,
					submissions: { select: { submittedDate: true, completionDate: true } }
				}
			},
			caseHistories: {
				orderBy: { date: 'desc' }
			},
			examinationInfo: {
				select: {
					examinationWebsite: true,
					examinationWebsiteUrl: true,
					status: true,
					qaInspector1: true,
					qaInspector2: true,
					qaInspector3: true,
					examiningInspectors: {
						orderBy: [{ createdDate: 'asc' }, { id: 'asc' }],
						select: {
							id: true,
							examiningInspector: true,
							appointmentDate: true,
							createdDate: true
						}
					}
				}
			},
			notes: true
		}
	});
}

export /**
 * Load the documents for the given case and prepopulate the answer fields with their names
 * @param service The manage service
 * @param currentCase The case from the database
 * @param req The request object
 * @param answers The answers that the details should be added to
 */
async function addUploadedDocumentDetailsToAnswers(
	service: ManageService,
	currentCase: any,
	req: Request,
	answers: any,
	journeyId: string
) {
	const request = req as UploadDocumentRequest;
	request.currentCase = currentCase;
	let overrideJourneyId = journeyId;
	if (journeyId == COMMON_CONSTS.GATEWAY_3_REPORT_JOURNEY_ID) {
		overrideJourneyId = COMMON_CONSTS.GATEWAY_3_JOURNEY_ID;
	}
	let relevantFileUploadQuestionConfigs = journeyFileUploadQuestionConfigs[overrideJourneyId];
	if (overrideJourneyId == 'gateway-3') {
		// Filter down the available file upload questions for gateway 3 to only include "active" submissions, since there are many "hidden" questions to allow multiple gw3 submissions
		// Submission 1 is always available, even before its row has been created
		const lastSubmissionId = Math.max(1, answers.submissions?.length ?? 0);
		relevantFileUploadQuestionConfigs = relevantFileUploadQuestionConfigs.filter((elem: any) =>
			Number(elem.fieldName.replace('gateway3Documents-', ''))
				? Number(elem.fieldName.replace('gateway3Documents-', '')) <= lastSubmissionId
				: true
		);
	}
	if (!relevantFileUploadQuestionConfigs) {
		return;
	}

	const documentSetIdsByFolderName = await DocumentUtil.getDocumentSetIdsByFolderName(
		service,
		relevantFileUploadQuestionConfigs.map((questionConfig: any) => questionConfig.url)
	);

	const uploadPageUrls = new Set(
		Object.values(fileUploadQuestionProperties)
			.map((question) => question.url)
			.filter((url): url is string => Boolean(url))
	);

	const gateway3SubmissionNumber = String(req.params.question).match(/^gateway-3-document-(\d+)$/)?.[1];
	const isIssuedGateway3Document =
		gateway3SubmissionNumber &&
		sortGateway3Submissions(answers.submissions ?? [])[Number(gateway3SubmissionNumber) - 1]?.completionDate;
	const isManageDocumentRemoval =
		req.params.question === COMMON_CONSTS.EXAMINATION_REPORT_QUESTION &&
		(req.url.includes('/remove/') || req.body?.returnToManage === 'true');
	const isUploadPages =
		!!req.params.question &&
		uploadPageUrls.has(req.params.question as string) &&
		!req.url.includes('/check') &&
		!isIssuedGateway3Document &&
		!isManageDocumentRemoval;

	for (const questionConfig of relevantFileUploadQuestionConfigs) {
		const documentSetId = documentSetIdsByFolderName.get(questionConfig.url);
		if (!documentSetId) {
			throw new Error(`Missing document set reference data for "${questionConfig.url}". Run the database static seed.`);
		}

		const uploadedFiles = isUploadPages
			? await DocumentUtil.loadTempUploadedDocuments(service, currentCase.id, documentSetId)
			: await DocumentUtil.loadUploadedDocuments(service, currentCase.id, documentSetId);
		if (
			isUploadPages &&
			!gateway3SubmissionNumber &&
			(journeyFileUploadQuestionConfigs[overrideJourneyId].some((config: any) => config.url === questionConfig.url) ||
				journeyFileUploadQuestionConfigs[overrideJourneyId].some((config: any) =>
					config.url.startsWith(questionConfig.fieldName)
				))
		) {
			uploadedFiles.unshift(...(await DocumentUtil.loadUploadedDocuments(service, currentCase.id, documentSetId)));
		}

		req.session.fileUploader = {
			...request.session.fileUploader,
			[fileUploaderCaseSessionKeyForField(req, questionConfig.fieldName)]: {
				uploadedFiles
			}
		};
		if (uploadedFiles.length > 0) {
			answers[questionConfig.fieldName] = uploadedFiles;
		} else {
			delete answers[questionConfig.fieldName];
		}
	}
}
