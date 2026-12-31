import type { Request, RequestHandler, Response } from 'express';
import type { AsyncRequestHandler } from '@planning-inspectorate/core/util';
import type { PortalService } from '#service';
import { getRoutePlanReference } from '../utils.ts';
import { DocumentUtil } from '@pins/local-plans-lib/util/documents.ts';
import { gateway2FileUploadQuestionConfigs } from '../controller.ts';
import { renderSubmissionFailurePage } from '../../../static/error/submission-failure.ts';
import { ODWServiceBusDataSender } from '@pins/local-plans-lib/odw/odw-service-bus.ts';
import { updateGateway2Status } from '@pins/local-plans-lib/status/gateway-2-status.ts';
import { sendCOEmail, sendLPAEmail } from '#util/notify-helper.ts';

const VIEW_PATH = 'views/manage-local-plans/gateway-2-submission/application-declaration/application-declaration.njk';

/**
 * Renders the review declaration page.
 */
export function buildGetDeclarationPage(): AsyncRequestHandler {
	return async (req: Request, res: Response) => {
		const reference = getRoutePlanReference(req) ?? '';
		const encodedReference = encodeURIComponent(reference);
		const submissionUrl = `/manage-local-plans/${encodedReference}/gateway-2-submission`;

		return res.render(VIEW_PATH, {
			pageTitle: "Are you sure you're ready to submit?",
			pageHeading: "Are you sure you're ready to submit?",
			backLinkUrl: submissionUrl,
			goBackUrl: submissionUrl
		});
	};
}

/**
 * Handles the declaration form submission.
 * Records the submission and redirects to the confirmation page.
 */
export function buildPostDeclarationPage(service: PortalService): RequestHandler {
	return async (req: Request, res: Response) => {
		const reference = getRoutePlanReference(req) ?? '';
		const encodedReference = encodeURIComponent(reference);
		const { logger, db } = service;

		logger.info(`Declaration confirmed for case ${reference}`);

		// get case details for submission update and email
		let caseRecord;
		try {
			caseRecord = await db.case.findUnique({
				where: { reference },
				select: {
					id: true,
					planType: true,
					lpas: { select: { lpaName: true } },
					contacts: {
						select: {
							email: true,
							lpa: { select: { lpaCode: true, lpaName: true } }
						}
					}
				}
			});
		} catch (error) {
			logger.error({ error }, `Failed to retrieve case ${reference}`);
			return renderSubmissionFailurePage(res, { planReference: reference });
		}
		if (!caseRecord) {
			logger.error(`No case found for reference ${reference}`);
			return renderSubmissionFailurePage(res, { planReference: reference });
		}

		// Record the submission date on the case and gateway2Info, and release the LPA's documents to manage
		const submissionDate = new Date();
		try {
			const documentSetIds = await DocumentUtil.getDocumentSetIdsByFolderName(
				service,
				gateway2FileUploadQuestionConfigs.map((questionConfig) => questionConfig.url)
			);
			await db.$transaction([
				db.case.update({
					where: { reference },
					data: { submissionDate }
				}),
				db.gateway2Info.update({
					where: { caseId: caseRecord.id },
					data: { actualDate: submissionDate }
				}),
				DocumentUtil.commitTempDocuments(service, caseRecord.id, [...documentSetIds.values()])
			]);
		} catch (error) {
			logger.error({ error }, `Failed to update submission date for case ${reference}`);
			return renderSubmissionFailurePage(res, { planReference: reference });
		}
		await updateGateway2Status(db, caseRecord.id);
		new ODWServiceBusDataSender(service).sendUpdateMessageSafe({ caseReference: reference }, false, false);

		res.locals.submissionCompleted = true;

		// send GOV.UK Notify emails to the submitting LPA user and the case officer
		await sendLPAEmail(service, reference, req.session?.authenticatedEmail).catch((error) => {
			logger.error({ error }, `Failed to send LPA email for case ${reference}`);
		});
		await sendCOEmail(service, reference).catch((error) => {
			logger.error({ error }, `Failed to send CO email for case ${reference}`);
		});

		return res.redirect(`/manage-local-plans/${encodedReference}/gateway-2/confirmation`);
	};
}
