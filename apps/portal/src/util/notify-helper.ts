import type { PortalService } from '#service';
import { sendNotifyEmail } from '@pins/local-plans-lib/govnotify/send-notify-email.ts';

/**
 * Emails only the LPA user who confirmed the Gateway 2 submission, whether or not they are a case contact.
 * `submitterEmail` is the signed-in user's `session.authenticatedEmail` (login clears `session.email`).
 */
export async function sendLPAEmail(service: PortalService, reference: string, submitterEmail?: string): Promise<void> {
	const submitter = submitterEmail?.trim();
	if (!submitter) {
		service.logger.warn({ reference }, 'submitter email not known, gateway 2 submission LPA email not sent');
		return;
	}
	try {
		await sendNotifyEmail(service, reference, 'gw2Submission', {
			recipients: [submitter],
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

/**
 * Emails the case officer that a Gateway 2 submission has been made.
 */
export async function sendCOEmail(service: PortalService, reference: string): Promise<void> {
	await sendCaseOfficerEmail(service, reference, 'gw2SubmissionCo', {
		notifyReference: 'gateway-2-submission',
		label: 'gateway 2 submission CO email'
	});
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
