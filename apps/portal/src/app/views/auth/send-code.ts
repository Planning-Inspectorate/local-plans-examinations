import type { PortalService } from '#service';
import type { AuthCodePersonalisation } from '@pins/local-plans-lib/govnotify/types.ts';

export async function sendAuthCodeNotification(
	service: PortalService,
	recipientEmail: string,
	personalisation: AuthCodePersonalisation
): Promise<void> {
	if (!service.notifyClient) {
		service.logger.warn('Gov Notify not configured — skipping auth code email');
		return;
	}
	const personalisationBody = {
		securityCode: personalisation.securityCode,
		codeExpiry: personalisation.codeExpiry,
		planRef: personalisation.planRef,
		contactInfo: personalisation.contactInfo
	};

	try {
		const reference = personalisation.planRef ? `portal-login:${personalisation.planRef}` : undefined;
		await service.notifyClient.sendAuthCode(recipientEmail, personalisationBody, reference);
		service.logger.info({ email: recipientEmail }, 'Auth code notification sent successfully');
	} catch (error) {
		service.logger.error({ error, email: recipientEmail }, 'Failed to send auth code notification');
		throw error;
	}
}
