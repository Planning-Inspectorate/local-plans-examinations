import { addDays } from 'date-fns';
import { type GovTemplateIdsKeys, loadGovNotifyConfig } from '../config.ts';
import type { AuthSession } from '#util/cached-entra-client.ts';
import type { ManageService } from '#service';
import type { Request } from 'express';
import { getExaminingInspectorContacts } from '#util/util.ts';
import { getExaminingInspectorNames } from '../util/util.ts';
import { formatDateToString, parseDate } from '../util/date.ts';
import { type NotifyEmailTemplateKey, TemplateLogMessages, TemplatePersonalisationFields } from './notify-consts.ts';

const TO_BE_CONFIRMED = 'to be confirmed';
const CONTACT_INFO = 'If you need to contact us, call 0303 444 5000';

// Display text for the workshop location type answers, matching the options on the location type question
const WORKSHOP_TYPE_TEXT: Record<string, string> = {
	'in-person': 'In-person',
	hybrid: 'Hybrid',
	remote: 'Remote'
};

export interface SendNotifyEmailOptions {
	recipients?: string[];
	personalisation?: Record<string, any>;
}

/**
 * Returns the Gov Notify config when emails can be sent, otherwise null.
 * Logs a warning when the client is missing; stays silent when Notify is disabled.
 */
function getNotifyConfig(service: ManageService) {
	if (!service.notifyClient) {
		service.logger.warn('Notify client not configured');
		return null;
	}
	const config = loadGovNotifyConfig();
	return config.disabled ? null : config;
}

function templateEnvVarName(templateKey: GovTemplateIdsKeys): string {
	const snakeCase = templateKey.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase();
	return `GOV_NOTIFY_${snakeCase}_TEMPLATE_ID`;
}

/**
 * Extracts the useful parts of a Notify/Axios error without logging request headers (which contain the bearer token).
 */
function notifyErrorDetails(error: unknown) {
	const err = error as { message?: string; response?: { status?: number; data?: { errors?: unknown } } };
	return {
		message: err?.message,
		status: err?.response?.status,
		errors: err?.response?.data?.errors
	};
}

async function getGw2Info(service: ManageService, reference: string) {
	const caseRecord = await service.db.case.findUnique({
		where: { reference },
		select: { id: true }
	});
	return service.db.gateway2Info.findUnique({
		where: { caseId: caseRecord?.id }
	});
}

async function getAssessorEmail(service: ManageService, req: Request, assessorId: string | null | undefined) {
	const entraClient = service.getEntraClient(req.session as AuthSession)!;
	const allInspectors = await entraClient.listAllGroupMembers(service.entraGroupIds.inspectors ?? '');
	const inspectorId = allInspectors.find((inspector) => inspector.id === assessorId)?.id;
	return entraClient.getUserEmailFromId(inspectorId ?? '');
}

/**
 * The assessor is saved as their Entra user id, so look up their name to build the initial and last name.
 * Falls back to their Entra display name (or the saved value itself) when Entra has no given name or surname.
 */
async function getAssessorNamePersonalisation(
	service: ManageService,
	req: Request,
	assessorId: string
): Promise<{ initial: string; lastname: string }> {
	const entraClient = service.getEntraClient(req.session as AuthSession);
	let firstName: string | null | undefined;
	let lastName: string | null | undefined;
	try {
		({ givenName: firstName, surname: lastName } = (await entraClient?.getUserName(assessorId)) ?? {});
	} catch (error) {
		service.logger.warn({ assessorId, ...notifyErrorDetails(error) }, 'Could not look up the assessor name in Entra');
	}
	if (!firstName && !lastName) {
		let displayName = assessorId;
		try {
			const inspectors = (await entraClient?.listAllGroupMembers(service.entraGroupIds.inspectors ?? '')) ?? [];
			displayName = inspectors.find((inspector) => inspector.id === assessorId)?.displayName || assessorId;
		} catch {
			/* use the saved value */
		}
		const nameParts = displayName.trim().split(/\s+/);
		firstName = nameParts[0];
		lastName = nameParts.length > 1 ? nameParts.at(-1) : '';
	}
	return {
		initial: firstName?.charAt(0).toUpperCase() ?? '',
		lastname: lastName ?? ''
	};
}

/**
 * The week the GW2 workshop is likely to be in, as shown on the portal's GW2 submission complete page
 * (see getWorkshopWeekMonday in the portal's gateway-2-submission utils).
 */
export function getWorkshopWeekMonday(submissionDate: Date | null | undefined): string {
	return submissionDate ? formatDateToString(addDays(submissionDate, 2)) : TO_BE_CONFIRMED;
}

/**
 * Adds whole days on the UK calendar. Dates are saved as UK midnight (23:00 UTC the day before in BST),
 * so adding days in the server's time zone can land on the wrong day when the clocks change.
 */
function addUkCalendarDays(date: Date, days: number): Date {
	const [day, month, year] = new Intl.DateTimeFormat('en-GB', {
		timeZone: 'Europe/London',
		day: 'numeric',
		month: 'numeric',
		year: 'numeric'
	})
		.format(date)
		.split('/')
		.map(Number);
	// midday UTC is the same calendar day in the UK whether or not it is BST
	return new Date(Date.UTC(year, month - 1, day + days, 12));
}

function toDate(value: unknown): Date | undefined {
	if (value instanceof Date) {
		return Number.isNaN(value.getTime()) ? undefined : value;
	}
	if (typeof value === 'string' && value.trim()) {
		try {
			return parseDate(value.trim());
		} catch {
			return undefined;
		}
	}
	return undefined;
}

/**
 * The workshop id is the number at the end of the check your answers url (check-your-answers-<id>).
 * Only that workshop's answers are unpacked to the root of the journey answers.
 */
function getWorkshopId(req: Request, answers: Record<string, any>): number {
	const workshopId = String(req.url ?? '')
		.split('?')[0]
		.match(/check-your-answers-([1-9]\d*)$/)?.[1];
	return workshopId ? Number(workshopId) : (answers.workshops as unknown[] | undefined)?.length || 1;
}

/**
 * Builds the workshop dates and format personalisation for the workshop being confirmed.
 * There is no end date question, so the end date is worked out from the start date and the expected number of days.
 */
export function buildWorkshopPersonalisation(answers: Record<string, any>, workshopId: number) {
	// Assessor appointment answers contain saved workshops without unpacking their fields.
	const workshopAnswers = answers.workshops?.[workshopId - 1] ?? {};
	const startDate = toDate(answers[`workshopDate-${workshopId}`] ?? workshopAnswers.workshopDate);
	const expectedDaysKnown =
		answers[`workshopExpectedDaysKnown-${workshopId}`] ?? workshopAnswers.workshopExpectedDaysKnown;
	const expectedDays = Number(
		answers[`workshopExpectedDaysKnown-${workshopId}_workshopExpectedDays`] ??
			answers[`workshopExpectedDays-${workshopId}`] ??
			workshopAnswers.workshopExpectedDays
	);
	const endDate =
		startDate && expectedDaysKnown !== 'no' && Number.isInteger(expectedDays) && expectedDays > 0
			? addUkCalendarDays(startDate, expectedDays - 1)
			: undefined;
	const workshopType = String(
		answers[`workshopLocationType-${workshopId}`] ?? workshopAnswers.workshopLocationType ?? ''
	);

	return {
		['workshop_start_date']: startDate ? formatDateToString(startDate) : TO_BE_CONFIRMED,
		['workshop_end_date']: endDate ? formatDateToString(endDate) : TO_BE_CONFIRMED,
		['workshop_type']: WORKSHOP_TYPE_TEXT[workshopType] ?? (workshopType || TO_BE_CONFIRMED),
		// a hybrid workshop needs both an online meeting link and a venue
		['if_workshop_online']: workshopType === 'remote' || workshopType === 'hybrid' ? 'yes' : 'no',
		['if_workshop_in-person']: workshopType === 'in-person' || workshopType === 'hybrid' ? 'yes' : 'no'
	};
}

type NotifyCase = Awaited<ReturnType<typeof getNotifyCase>>;

function getNotifyCase(service: ManageService, reference: string) {
	return service.db.case.findUnique({
		where: { reference },
		select: {
			id: true,
			lpas: true,
			planType: true,
			contacts: true
		}
	});
}

/**
 * The plan details shown in the GW2 templates: reference, planning authority and plan type.
 */
function buildCasePersonalisation(reference: string, caseRecord: NotifyCase) {
	return {
		['plan_ref']: reference,
		['authority_name']: (caseRecord?.lpas.map((lpa) => lpa.lpaName) ?? []).join(', '),
		['plan_type']: (caseRecord?.planType ?? '')
			.split('-')
			.map((word: string) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
			.join(' ')
	};
}

export const sendNotifyEmail = async (
	service: ManageService,
	reference: string,
	templateKey: NotifyEmailTemplateKey,
	options: SendNotifyEmailOptions = {}
) => {
	const config = getNotifyConfig(service);
	if (!config) return;

	const portalUrl = process.env.PORTAL_URL;
	const templateId = config.templateIds[templateKey];
	if (!portalUrl) throw new Error('PORTAL_URL environment variable is not set');
	if (!templateId) throw new Error(`${templateEnvVarName(templateKey)} environment variable is not set`);

	const caseRecord = await getNotifyCase(service, reference);
	const recipients = options.recipients ?? [...new Set(caseRecord!.contacts.map((contact) => contact.email))];

	const notifyReference = `create-case:${reference}`;
	const personalisationDetails: Record<string, any> = {
		portalLoginURL: `${portalUrl}/login`,
		...buildCasePersonalisation(reference, caseRecord),
		['team_email_address']: service.localPlansTeamEmail,
		['contact_info']: CONTACT_INFO,
		...options.personalisation
	};

	const missingFields = (TemplatePersonalisationFields[templateKey] ?? []).filter(
		(field) =>
			personalisationDetails[field] === undefined ||
			personalisationDetails[field] === null ||
			personalisationDetails[field] === ''
	);
	if (missingFields.length) {
		service.logger.error({ reference, templateKey, missingFields }, 'Notify email is missing personalisation');
	}

	const { emailSent, failedToSend } = TemplateLogMessages[templateKey];

	await Promise.allSettled(
		recipients.map(async (email) => {
			try {
				await service.notifyClient?.sendEmail(templateId, email.trim(), {
					personalisation: personalisationDetails,
					reference: notifyReference
				});
				service.logger.info({ email, templateKey }, emailSent);
			} catch (error) {
				service.logger.error({ email, templateKey, ...notifyErrorDetails(error) }, failedToSend);
			}
		})
	);
};

export async function sendGw2WorkshopSetUpNotifyEmail(
	service: ManageService,
	req: Request,
	reference: string,
	answers: Record<string, any>
) {
	if (!getNotifyConfig(service)) return;

	// GW2 workshop details template
	const personalisation = {
		...buildCasePersonalisation(reference, await getNotifyCase(service, reference)),
		...buildWorkshopPersonalisation(answers, getWorkshopId(req, answers)),
		['team_email_address']: service.localPlansTeamEmail,
		['contact_info']: CONTACT_INFO
	};

	const gw2Info = await getGw2Info(service, reference);
	const assessorEmail = await getAssessorEmail(service, req, gw2Info?.assessorName);

	// Notify the GW2 assessor (aka inspector)
	await sendNotifyEmail(service, reference, 'gw2WorkshopInspector', {
		recipients: [assessorEmail],
		personalisation
	});
	// All LPAs notified
	await sendNotifyEmail(service, reference, 'gw2WorkshopLpa', { personalisation });
}

export async function sendGw2AssessorAppointedNotifyEmail(
	service: ManageService,
	req: Request,
	reference: string,
	assessorName: string,
	answers: Record<string, any> = {}
) {
	if (!getNotifyConfig(service)) return;

	const gw2Info = await getGw2Info(service, reference);
	const assessorEmail = await getAssessorEmail(service, req, assessorName);
	const { initial, lastname } = await getAssessorNamePersonalisation(service, req, assessorName);

	// GW2 assessor appointed template
	const personalisation = {
		...buildCasePersonalisation(reference, await getNotifyCase(service, reference)),
		// details of the latest workshop set up for the case (to be confirmed until one has been set up)
		...buildWorkshopPersonalisation(answers, getWorkshopId(req, answers)),
		['gw2_assessor_initial']: initial,
		['gw2_assessor_lastname']: lastname,
		// the workshop has not been arranged yet, so use the likely week shown to the LPA when they submitted GW2
		['workshop_week_monday']: getWorkshopWeekMonday(gw2Info?.actualDate),
		['contact_info']: CONTACT_INFO
	};

	await sendNotifyEmail(service, reference, 'gw2AssessorUpdatedAssessor', {
		recipients: [assessorEmail],
		personalisation
	});
	// All LPAs notified
	await sendNotifyEmail(service, reference, 'gw2AssessorUpdatedLpa', { personalisation });
}

export async function sendWorkshopDocsUploadedNotifyEmail(service: ManageService, req: Request, reference: string) {
	await sendNotifyEmail(service, reference, 'gw2WorkshopAgenda');
}

export async function sendWorkshopReportUploadedNotifyEmail(service: ManageService, req: Request, reference: string) {
	await sendNotifyEmail(service, reference, 'gw2ReportUploaded');
}

export async function sendGw3AssessorAppointedNotifyEmail(
	service: ManageService,
	req: Request,
	reference: string,
	assessorName: string
) {
	if (!getNotifyConfig(service)) return;

	const assessorEmail = await getAssessorEmail(service, req, assessorName);
	const personalisation = {
		['gw3_assessor_initial']: assessorName[0],
		['gw3_assessor_lastname']: assessorName.split(' ').slice(-1)[0]
	};

	// Send to assessor
	await sendNotifyEmail(service, reference, 'gw3AssessorUpdatedAssessor', {
		recipients: [assessorEmail],
		personalisation
	});
	// All LPAs notified
	await sendNotifyEmail(service, reference, 'gw3AssessorUpdatedLpa', { personalisation });
}

export async function sendGw3PassNotifyEmail(service: ManageService, req: Request, reference: string) {
	await sendNotifyEmail(service, reference, 'gw3Pass');
}

export async function sendGw3ResubmissionNeededNotifyEmail(service: ManageService, req: Request, reference: string) {
	await sendNotifyEmail(service, reference, 'gw3ResubmissionRequired');
}

type ExaminationEmailParams = {
	request?: Request & { session: AuthSession };
	personalisation?: Record<string, string>;
	/** For the appointed inspector email: only email these inspectors instead of every examining inspector */
	inspectorIds?: string[];
};

type ExaminationEmailHandler = (service: ManageService, reference: string) => Promise<void>;

type InspectorName = { firstName?: string | null; lastName?: string | null };

const INSPECTOR_SLOTS = ['lead_inspector', 'inspector2', 'inspector3', 'inspector4'] as const;

/**
 * Builds a mapping of inspector personalization fields for the configured inspector slots.
 *
 * @param inspectors - Inspectors used to populate each slot, defaulting to an empty list.
 * @return A record containing each slot's uppercase first-name initial and last name, with empty strings for missing values.
 */
function buildInspectorPersonalisation(inspectors: InspectorName[] = []): Record<string, string> {
	return Object.fromEntries(
		INSPECTOR_SLOTS.flatMap((slot, i) => [
			[`${slot}_initial`, inspectors[i]?.firstName?.charAt(0).toUpperCase() ?? ''],
			[`${slot}_lastname`, inspectors[i]?.lastName ?? '']
		])
	);
}

/**
 * Creates the email handler map used to send examination-related notification emails.
 *
 * @param params - The parameters used to configure the examination email handlers.
 * @param params.request - The request context required by handlers that need request-specific data.
 * @param params.personalisation - Additional personalisation values to include when sending notification emails.
 * @param params.inspectorIds - The inspectors to send the appointed inspector email to, defaulting to every examining inspector.
 * @return A partial record of notification template keys mapped to their corresponding examination email handlers.
 */
function getExaminationEmailHandlers({
	request,
	personalisation = {},
	inspectorIds
}: ExaminationEmailParams): Partial<Record<NotifyEmailTemplateKey, ExaminationEmailHandler>> {
	return {
		appointedInspector: async (service, reference) => {
			if (!request) {
				throw new Error('Request object is required for sending appointed inspector notify email');
			}
			const inspectors = await getExaminingInspectorNames(service, reference, request);
			return sendAppointedInspectorNotifyEmail(
				service,
				reference,
				request,
				{
					...buildInspectorPersonalisation(inspectors),
					...personalisation
				},
				inspectorIds
			);
		},

		appointedInspectorLpa: async (service, reference) => {
			if (!request) {
				throw new Error('Request object is required for sending LPA notify email');
			}
			const inspectors = await getExaminingInspectorNames(service, reference, request);
			return sendLPANotifications(service, reference, {
				...buildInspectorPersonalisation(inspectors),
				...personalisation
			});
		},
		examinationOutcomeSound: (service, reference) => sendSoundNotifyEmail(service, reference, personalisation),
		examinationOutcomeUnsound: (service, reference) => sendUnSoundNotifyEmail(service, reference, personalisation)
	};
}

export async function sendExaminationNotifyEmail(
	service: ManageService,
	reference: string,
	templateKey: NotifyEmailTemplateKey,
	params: ExaminationEmailParams = {}
) {
	try {
		await getExaminationEmailHandlers(params)[templateKey]?.(service, reference);
	} catch (error) {
		service.logger.error({ error, reference, templateKey }, 'Failed to send examination notify email');
	}
}

export async function sendAppointedInspectorNotifyEmail(
	service: ManageService,
	reference: string,
	req: Request & { session: AuthSession },
	personalisation?: Record<string, string>,
	inspectorIds?: string[]
) {
	const caseRecord = await service.db.case.findUnique({ where: { reference }, select: { id: true, planBand: true } });
	if (!caseRecord) {
		throw new Error(`Case not found for reference '${reference}'`);
	}
	const examInfo = await service.db.examinationInfo.findUnique({ where: { caseId: caseRecord.id } });
	const recipients = await getExaminingInspectorContacts(service, req, examInfo, inspectorIds);
	await sendNotifyEmail(service, reference, 'appointedInspector', {
		recipients,
		personalisation: { ...personalisation, ['plan_band']: caseRecord.planBand ?? '' }
	});
}

export async function sendLPANotifications(
	service: ManageService,
	reference: string,
	personalisation?: Record<string, string>
) {
	await sendNotifyEmail(service, reference, 'appointedInspectorLpa', { personalisation });
}

export async function sendSoundNotifyEmail(
	service: ManageService,
	reference: string,
	personalisation?: Record<string, string>
) {
	await sendNotifyEmail(service, reference, 'examinationOutcomeSound', {
		personalisation: { ...personalisation, ['plan_outcome']: 'sound' }
	});
}

export async function sendUnSoundNotifyEmail(
	service: ManageService,
	reference: string,
	personalisation?: Record<string, string>
) {
	await sendNotifyEmail(service, reference, 'examinationOutcomeUnsound', {
		personalisation: { ...personalisation, ['plan_outcome']: 'unsound' }
	});
}
