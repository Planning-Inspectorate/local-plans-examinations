import { JourneyResponse } from '@planning-inspectorate/dynamic-forms';
import { type PageLoadContext } from './overview-page-load-handler.ts';
import { Gateway3TabHandler } from './gateway-3-tab-handler.ts';
import { COMMON_CONSTS } from '../../../classes/common-consts.ts';
import { addUploadedDocumentDetailsToAnswers } from './overview-page-helper.ts';
import { fileUploadQuestionConfigs, fileUploaderCaseSessionKeyForField, getParam } from '../controller.ts';
import { Gateway3SaveController } from '../save/gateway-3-save-controller.ts';
import { sortGateway3Submissions } from '#util/util.ts';
import { consumeAlertsFromSession } from '../../../util/alert.ts';
import { resolveExaminationWebsite } from '../../../util/examination-website.ts';
import { GATEWAY_3_DECISION_ID } from '@pins/local-plans-database/src/seed/static-data/ids/index.ts';

export type Gateway3Decision = (typeof GATEWAY_3_DECISION_ID)[keyof typeof GATEWAY_3_DECISION_ID];

/** Form body of the Gateway 3 decision question, which has one radio field per submission, such as `decision-1` */
export type Gateway3DecisionBody = { [field: `decision-${string}`]: string | undefined };

const GATEWAY_3_DECISIONS: readonly string[] = Object.values(GATEWAY_3_DECISION_ID);

function isGateway3Decision(value: string): value is Gateway3Decision {
	return GATEWAY_3_DECISIONS.includes(value);
}

/**
 * Reads the decision chosen for the given Gateway 3 submission.
 * @returns The decision, or null when none was selected, so the question's required validator can show its error
 * @throws When the value is not one of the decision options
 */
export function getGateway3Decision(body: Gateway3DecisionBody, submissionNumber: string): Gateway3Decision | null {
	const decision = body[`decision-${submissionNumber}`]?.trim();
	if (!decision) {
		return null;
	}
	if (!isGateway3Decision(decision)) {
		throw new Error('Invalid Gateway 3 decision');
	}
	return decision;
}

export class Gateway3SubmissionHandler extends Gateway3TabHandler {
	public async handle(context: PageLoadContext): Promise<void> {
		const { req, res, next, service, journeyId, caseRecord } = context;
		const { db } = service;
		if (!req.params.question && req.method == 'GET') {
			await this.tryAddPauseStatusBanner(context);
			consumeAlertsFromSession(req, res);
		}
		const caseReference = getParam(req.params.reference);
		if (req.params.question == undefined) {
			res.redirect(
				`/case/${encodeURIComponent(caseReference)}/${encodeURIComponent(COMMON_CONSTS.GATEWAY_3_JOURNEY_ID)}`
			);
			return;
		}
		const journey3Data = await db.gateway3Info.findUnique({
			include: {
				submissions: true
			},
			where: { caseId: caseRecord.id }
		});
		if (!journey3Data) {
			throw Error('No gateway3info data found');
		}
		const submissionData = sortGateway3Submissions(journey3Data.submissions);
		await addUploadedDocumentDetailsToAnswers(service, caseRecord, req, journey3Data, journeyId);
		const journey4Data = await db.examinationInfo.findUnique({ where: { caseId: caseRecord.id } });
		const journeyResponse = new JourneyResponse(journeyId, '', journey3Data);
		journeyResponse.answers.examinationWebsite = resolveExaminationWebsite({
			examinationInfo: journey4Data,
			gateway3Info: journey3Data
		});
		for (let i = 0; i < submissionData.length; i++) {
			const submissionId = i + 1;
			journeyResponse.answers[`decision-${submissionId}`] = submissionData[i].decision;
			journeyResponse.answers[`completionDate-${submissionId}`] = submissionData[i].completionDate;
		}
		res.locals.journeyResponse = journeyResponse;
		// Flow for uploading a gateway 3 document
		if (
			req.method === 'POST' &&
			String(req.params.question).startsWith('gateway-3-decision') &&
			req.originalUrl.endsWith(String(req.params.question))
		) {
			const submissionNumber = String(req.params.question).replace('gateway-3-decision-', '');
			if (!/^\d+$/.test(submissionNumber)) {
				throw new Error('Invalid submission number');
			}
			const decision = getGateway3Decision(req.body ?? {}, submissionNumber);
			if (!decision) {
				// No decision selected: carry on to the route's validation, which shows the question's error message
				this.addVirusScanStatusToLocals(req, res, journeyId);
				if (next) next();
				return;
			}
			const updatedSubmissions = sortGateway3Submissions(journey3Data?.submissions);
			if (!updatedSubmissions) {
				throw Error('No submission found');
			}
			if (updatedSubmissions.length === 0) {
				updatedSubmissions.push({
					id: crypto.randomUUID(),
					decision: null,
					completionDate: null,
					submittedDate: null,
					gateway3InfoId: journey3Data.id
				});
			}
			const currentSubmission = updatedSubmissions.at(-1);
			if (!currentSubmission) {
				throw Error('Last submission was undefined');
			}
			currentSubmission.decision = decision;
			await new Gateway3SaveController(service, req, caseReference).prepareAndSave({
				submissions: updatedSubmissions
			});
			res.redirect(303, `gateway-3-document-${submissionNumber}`);
			return;
		}
		if (
			req.method === 'POST' &&
			String(req.params.question).startsWith('gateway-3-document') &&
			req.originalUrl.endsWith(String(req.params.question))
		) {
			const submissionNumber = String(req.params.question).replace('gateway-3-document-', '');
			if (!/^\d+$/.test(submissionNumber)) {
				throw new Error('Invalid submission number');
			}
			const questionConfig = fileUploadQuestionConfigs.find((question) => question.url == req.params.question);
			if (!questionConfig) {
				throw new Error(`Could not find question config for question url 'gateway-3-document'`);
			}
			const uploadedFiles =
				req.session.fileUploader?.[fileUploaderCaseSessionKeyForField(req, questionConfig.fieldName)]?.uploadedFiles ??
				[];
			if (uploadedFiles.length > 0) {
				res.redirect(303, `gateway-3-document-${submissionNumber}/check`);
				return;
			}
		}
		this.addVirusScanStatusToLocals(req, res, journeyId);
		if (next) next();
	}
}
