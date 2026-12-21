import type { PortalService } from '#service';
import { sendNotifyEmail } from '@pins/local-plans-lib/govnotify/send-notify-email.ts';

export async function sendLPAEmail(service: PortalService, reference: string): Promise<void> {
	try {
		await sendNotifyEmail(service, reference, 'gw2Submission', {
			notifyReference: `gateway-2-submission:${reference}`,
			logMessages: {
				emailSent: 'gateway 2 submission - LPA email sent',
				failedToSend: 'failed to send gateway 2 submission LPA email'
			}
		});
	} catch (error) {
		service.logger.error({ error, reference }, 'failed to send gateway 2 submission LPA email');
	}
}

export async function sendCOEmail(service: PortalService, reference: string): Promise<void> {
	try {
		await sendNotifyEmail(service, reference, 'gw2SubmissionCo', {
			notifyReference: `gateway-2-submission:${reference}`,
			logMessages: {
				emailSent: 'gateway 2 submission - CO email sent',
				failedToSend: 'failed to send gateway 2 submission CO email'
			}
		});
	} catch (error) {
		service.logger.error({ error, reference }, 'failed to send gateway 2 submission CO email');
	}
}

export type Gateway3Journey = 'submission' | 'resubmission';

interface Gateway3EmailConfig {
	templateKey: string;
	label: string;
}

const GATEWAY_3_EMAILS: Record<
	Gateway3Journey,
	{ notifyReference: string; lpa: Gateway3EmailConfig; caseOfficer: Gateway3EmailConfig }
> = {
	submission: {
		notifyReference: 'gateway-3-submission',
		// GOV_NOTIFY_GW3_SUBMISSION_TEMPLATE_ID
		lpa: { templateKey: 'gw3Submission', label: 'gateway 3 submission LPA email' },
		// GOV_NOTIFY_GW3_SUBMISSION_CO_TEMPLATE_ID
		caseOfficer: { templateKey: 'gw3SubmissionCo', label: 'gateway 3 submission CO email' }
	},
	resubmission: {
		notifyReference: 'gateway-3-resubmission',
		// GOV_NOTIFY_GW3_RESUBMISSION_TEMPLATE_ID
		lpa: { templateKey: 'gw3Resubmission', label: 'gateway 3 resubmission LPA email' },
		// GOV_NOTIFY_GW3_RESUBMISSION_CO_TEMPLATE_ID
		caseOfficer: { templateKey: 'gw3ResubmissionCo', label: 'gateway 3 resubmission CO email' }
	}
};

/**
 * Emails the LPA user who confirmed the Gateway 3 (re)submission.
 * Falls back to the case's LPA contacts when the submitter's email is not known.
 */
export async function sendGw3LPAEmail(
	service: PortalService,
	reference: string,
	journey: Gateway3Journey,
	submitterEmail?: string
): Promise<void> {
	const { notifyReference, lpa } = GATEWAY_3_EMAILS[journey];
	const submitter = submitterEmail?.trim();
	try {
		await sendNotifyEmail(service, reference, lpa.templateKey, {
			recipients: submitter ? [submitter] : undefined,
			notifyReference: `${notifyReference}:${reference}`,
			logMessages: {
				emailSent: `${lpa.label} sent`,
				failedToSend: `failed to send ${lpa.label}`
			}
		});
	} catch (error) {
		service.logger.error({ error, reference }, `failed to send ${lpa.label}`);
	}
}

/**
 * Emails the case officer (Case.caseOfficer) that a Gateway 3 (re)submission has been made.
 */
export async function sendGw3CaseOfficerEmail(
	service: PortalService,
	reference: string,
	journey: Gateway3Journey
): Promise<void> {
	const { notifyReference, caseOfficer } = GATEWAY_3_EMAILS[journey];
	try {
		if (!service.notifyClient) {
			service.logger.warn('Notify client not configured');
			return;
		}
		if (process.env.GOV_NOTIFY_DISABLED === 'true') return;

		const caseRecord = await service.db.case.findUnique({
			where: { reference },
			select: { caseOfficer: true, email: true }
		});
		const caseOfficerEmail = caseRecord?.email;
		if (!caseOfficerEmail?.includes('@')) {
			service.logger.warn({ reference }, `case officer has no email address, ${caseOfficer.label} not sent`);
			return;
		}

		await sendNotifyEmail(service, reference, caseOfficer.templateKey, {
			recipients: [caseOfficerEmail],
			notifyReference: `${notifyReference}:${reference}`,
			logMessages: {
				emailSent: `${caseOfficer.label} sent`,
				failedToSend: `failed to send ${caseOfficer.label}`
			}
		});
	} catch (error) {
		service.logger.error({ error, reference }, `failed to send ${caseOfficer.label}`);
	}
}

/**
 * Sends the LPA and case officer emails for a confirmed Gateway 3 submission or resubmission.
 * Never throws: failures are logged so the submission still completes.
 */
export async function sendGw3SubmissionEmails(
	service: PortalService,
	reference: string,
	journey: Gateway3Journey,
	submitterEmail?: string
): Promise<void> {
	await sendGw3LPAEmail(service, reference, journey, submitterEmail);
	await sendGw3CaseOfficerEmail(service, reference, journey);
}
