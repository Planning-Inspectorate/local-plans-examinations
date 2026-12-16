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

//64ef83ec-bcc5-4131-9b17-72714f52a638

//3fbaadbb-a9ee-48a5-ad3c-09e4e01fcff9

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
//7690727a-9d09-4566-bf3a-36598d6ba497

//c275505d-d9fd-4c9a-a495-cdcfcf502f0c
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
