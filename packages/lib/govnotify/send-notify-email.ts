import type { Logger } from 'pino';
import type { PrismaClient } from '@pins/local-plans-database/src/client/client.ts';
import type { GovNotifyClient } from './gov-notify-client.ts';

export const DEFAULT_CONTACT_INFO = 'If you need to contact us, call 0303 444 5000';

export interface NotifyEmailService {
	db: PrismaClient;
	logger: Logger;
	notifyClient?: GovNotifyClient | null;
	localPlansTeamEmail?: string;
}

export interface NotifyEmailLogMessages {
	emailSent: string;
	failedToSend: string;
}

export interface SendNotifyEmailOptions {
	recipients?: string[];
	personalisation?: Record<string, unknown>;
	notifyReference?: string;
	logMessages?: NotifyEmailLogMessages;
	throwOnError?: boolean;
}

const DEFAULT_LOG_MESSAGES: NotifyEmailLogMessages = {
	emailSent: 'Notify email sent',
	failedToSend: 'Failed to send notify email'
};

/**
 * The env var a template ID is read from, e.g. `gw2WorkshopLpa` → `GOV_NOTIFY_GW2_WORKSHOP_LPA_TEMPLATE_ID`.
 */
export function templateEnvVarName(templateKey: string): string {
	const snakeCase = templateKey.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase();
	return `GOV_NOTIFY_${snakeCase}_TEMPLATE_ID`;
}

/**
 * Turns a plan type id such as `local-plan` into `Local Plan`.
 */
export function formatPlanType(planType: string): string {
	return planType
		.split('-')
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
		.join(' ');
}

/**
 * Extracts the useful parts of a Notify/Axios error without logging request headers (which contain the bearer token).
 */
export function notifyErrorDetails(error: unknown) {
	const err = error as { message?: string; response?: { status?: number; data?: { errors?: unknown } } };
	return {
		message: err?.message,
		status: err?.response?.status,
		errors: err?.response?.data?.errors
	};
}

export async function sendNotifyEmail<TemplateKey extends string>(
	service: NotifyEmailService,
	reference: string,
	templateKey: TemplateKey,
	options: SendNotifyEmailOptions = {}
): Promise<void> {
	const { db, logger, notifyClient } = service;
	if (!notifyClient) {
		logger.warn('Notify client not configured');
		return;
	}
	if (process.env.GOV_NOTIFY_DISABLED === 'true') return;

	const portalUrl = process.env.PORTAL_URL;
	const envVarName = templateEnvVarName(templateKey);
	const templateId = process.env[envVarName];
	if (!portalUrl) throw new Error('PORTAL_URL environment variable is not set');
	if (!templateId) throw new Error(`${envVarName} environment variable is not set`);

	const caseRecord = await db.case.findUnique({
		where: { reference },
		select: { planType: true, lpas: true, contacts: true }
	});
	if (!caseRecord) throw new Error(`Case not found for reference '${reference}'`);

	const { logMessages = DEFAULT_LOG_MESSAGES, throwOnError = false } = options;
	const recipients = options.recipients ?? caseRecord.contacts.map((contact) => contact.email);
	const uniqueRecipients = [...new Set(recipients.map((email) => email?.trim()).filter(Boolean))];

	const personalisation = {
		portalLoginURL: `${portalUrl}/login`,
		['plan_ref']: reference,
		['authority_name']: caseRecord.lpas.map((lpa) => lpa.lpaName).join(', '),
		['plan_type']: formatPlanType(caseRecord.planType),
		['team_email_address']: service.localPlansTeamEmail ?? process.env.LOCAL_PLANS_TEAM_EMAIL ?? '',
		['contact_info']: DEFAULT_CONTACT_INFO,
		...options.personalisation
	};
	const notifyReference = options.notifyReference ?? `${templateKey}:${reference}`;

	const results = await Promise.allSettled(
		uniqueRecipients.map(async (email) => {
			try {
				await notifyClient.sendEmail(templateId, email, { personalisation, reference: notifyReference });
				logger.info({ email, templateKey }, logMessages.emailSent);
			} catch (error) {
				console.error(error);
				logger.error({ email, templateKey, ...notifyErrorDetails(error) }, logMessages.failedToSend);
				throw error;
			}
		})
	);

	const failure = results.find((result) => result.status === 'rejected');
	if (throwOnError && failure) throw failure.reason;
}
