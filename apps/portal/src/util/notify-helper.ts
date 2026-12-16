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

export async function sendLPAEmailGW3(service: PortalService, reference: string): Promise<void> {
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

export async function sendLPAEmailCO(service: PortalService, reference: string): Promise<void> {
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
