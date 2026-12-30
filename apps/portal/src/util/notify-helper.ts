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
	await sendCaseOfficerEmail(service, reference, 'gw2SubmissionCo', {
		notifyReference: 'gateway-2-submission',
		label: 'gateway 2 submission CO email'
	});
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
 * Emails only the LPA user who confirmed the Gateway 3 (re)submission, whether or not they are a case contact.
 * `submitterEmail` is the signed-in user's `session.authenticatedEmail` (login clears `session.email`).
 */
export async function sendGw3LPAEmail(
	service: PortalService,
	reference: string,
	journey: Gateway3Journey,
	submitterEmail?: string
): Promise<void> {
	const { notifyReference, lpa } = GATEWAY_3_EMAILS[journey];
	const submitter = submitterEmail?.trim();
	if (!submitter) {
		service.logger.warn({ reference }, `submitter email not known, ${lpa.label} not sent`);
		return;
	}
	try {
		await sendNotifyEmail(service, reference, lpa.templateKey, {
			recipients: [submitter],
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
 * Emails the case officer that a Gateway 3 (re)submission has been made.
 */
export async function sendGw3CaseOfficerEmail(
	service: PortalService,
	reference: string,
	journey: Gateway3Journey
): Promise<void> {
	const { notifyReference, caseOfficer } = GATEWAY_3_EMAILS[journey];
	await sendCaseOfficerEmail(service, reference, caseOfficer.templateKey, {
		notifyReference,
		label: caseOfficer.label
	});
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

/**
 * Emails the case's case officer.
 *
 * `Case.caseOfficer` is the officer's Entra object ID, so their address is looked up in Entra.
 * Do not use `Case.email`: that is the case's primary LPA contact, not the case officer.
 * Never throws: failures are logged.
 */
async function sendCaseOfficerEmail(
	service: PortalService,
	reference: string,
	templateKey: string,
	{ notifyReference, label }: { notifyReference: string; label: string }
): Promise<void> {
	try {
		// skip the case and Entra lookups when no email can be sent anyway
		if (!service.notifyClient) {
			service.logger.warn('Notify client not configured');
			return;
		}
		if (process.env.GOV_NOTIFY_DISABLED === 'true') return;

		const caseRecord = await service.db.case.findUnique({
			where: { reference },
			select: { caseOfficer: true }
		});
		const caseOfficerId = caseRecord?.caseOfficer?.trim();
		if (!caseOfficerId) {
			service.logger.warn({ reference }, `case has no case officer, ${label} not sent`);
			return;
		}
		if (!service.entraClient) {
			service.logger.warn({ reference }, `Entra client not configured, ${label} not sent`);
			return;
		}

		const caseOfficerEmail = await service.entraClient.getUserEmail(caseOfficerId);
		if (!caseOfficerEmail?.includes('@')) {
			service.logger.warn(
				{ reference, caseOfficerId },
				`case officer has no email address in Entra, ${label} not sent`
			);
			return;
		}

		await sendNotifyEmail(service, reference, templateKey, {
			recipients: [caseOfficerEmail],
			notifyReference: `${notifyReference}:${reference}`,
			logMessages: {
				emailSent: `${label} sent`,
				failedToSend: `failed to send ${label}`
			}
		});
	} catch (error) {
		service.logger.error({ error, reference }, `failed to send ${label}`);
	}
}
