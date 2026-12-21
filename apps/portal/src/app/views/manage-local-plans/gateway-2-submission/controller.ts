import type { PortalService } from '#service';
import { formatDisplayDate } from '#util/date.ts';
import { type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import multer from 'multer';
import {
	buildGetJourney,
	buildGetJourneyResponseFromSession,
	buildList,
	buildSave,
	buildSaveDataToSession,
	JourneyResponse,
	question,
	type SaveDataFn,
	type SaveParams,
	saveDataToSession,
	validate,
	validationErrorHandler
} from '@planning-inspectorate/dynamic-forms';
import { createJourney, JOURNEY_ID } from './journey.ts';
import {
	CHECK_ANSWERS_REDIRECT_QUERY,
	CHECK_ANSWERS_REDIRECTS,
	createGateway2Questions,
	GW2QUESTIONS
} from './questions.ts';
import { buildSaveController } from './save.ts';
import { DocumentUtil } from '@pins/local-plans-lib/util/documents.ts';
import { updateGateway2Status } from '@pins/local-plans-lib/status/gateway-2-status.ts';
import { asyncHandler } from '@planning-inspectorate/core/util';
import {
	createFileUploaderDeleteController,
	createFileUploaderUploadController,
	fileUploaderQuestionMiddleware,
	type FileUploaderQuestionProps,
	type FileUploaderSession,
	type UploadedFile
} from '@pins/local-plans-lib/forms/custom-components/file-uploader/index.ts';
import type { CaseModel } from '@pins/local-plans-database/src/client/models/Case.ts';
import type { Gateway2InfoModel } from '@pins/local-plans-database/src/client/models/Gateway2Info.ts';
import type { Gateway2WorkshopModel } from '@pins/local-plans-database/src/client/models/Gateway2Workshop.ts';
import { DOCUMENT_SET_ID, gateway2SetIds } from '@pins/local-plans-database/src/seed/static-data/ids/document-set.ts';
import { buildGateway2ReportFilesViewModel } from '../../plan-page/gateway-2-report.ts';
import { STATUS, StatusTag } from '../../../types.ts';

type Gateway2WorkshopSummary = Pick<
	Gateway2WorkshopModel,
	| 'createdDate'
	| 'workshopDate'
	| 'workshopTime'
	| 'workshopEndTime'
	| 'workshopVenueName'
	| 'workshopAddressLine'
	| 'workshopAddressLine2'
	| 'workshopTownOrCity'
	| 'workshopPostcode'
	| 'workshopLocationType'
	| 'remoteMeetingLinkKnown'
	| 'remoteMeetingLink'
>;

type Gateway2SummaryDocument = {
	guid: string;
	name: string;
	documentSetId: string;
	createdAt: Date;
	isTemp: boolean;
	latestDocumentVersion: {
		originalFilename: string | null;
		fileName: string | null;
		dateCreated: Date | null;
		isDeleted: boolean;
	} | null;
};

type Gateway2InfoWithWorkshops = Gateway2InfoModel & {
	workshops?: Gateway2WorkshopSummary[];
};
type Gateway2InfoWithLegacyWorkshopFields = {
	workshopVenue?: string | null;
	workshopDate?: Date | string | null;
};

type CaseWithGateway2Info = CaseModel & {
	gateway2Info?: Gateway2InfoWithWorkshops | null;
	documents?: Gateway2SummaryDocument[];
};
import { getRoutePlanReference } from './utils.ts';
import { setVirusScanViewLocals } from '@pins/local-plans-lib/forms/custom-components/file-uploader/virus-scan.ts';
import { downloadGateway2Document } from './download.ts';
import lusca from 'lusca';

// This file builds the Gateway 2 submission middleware used by the router.
//
// The main sections are:
// - Upload question setup: turns the configured file upload questions into lists
//   and maps that are easier for shared routes to use.
// - Request/session helpers: loads the current case, normalises route params, and
//   keeps the dynamic-forms answers in sync with uploaded files.
// - Upload logging: adds useful context around upload, delete and cleanup events.

// The Gateway 2 upload routes are shared by all of the document questions.
// Keep the question configs in a couple of route-friendly shapes so the URL in
// `:question` decides which field, validation rules and document set are used.
type Gateway2FileUploadQuestion = FileUploaderQuestionProps & {
	fieldName: string;
	url: string;
};

// Ordered list for loading each persisted upload when the case page opens.
export const gateway2FileUploadQuestionConfigs = Object.values(GW2QUESTIONS) as Gateway2FileUploadQuestion[];
// URL list for the file uploader middleware to recognise upload pages.
const gateway2FileUploadQuestionUrls = gateway2FileUploadQuestionConfigs.map((questionConfig) => questionConfig.url);
// Fast lookup for POST routes such as `/local-plan-timetable/upload-documents`.
const gateway2FileUploadQuestionsByUrl = new Map(
	gateway2FileUploadQuestionConfigs.map((questionConfig) => [questionConfig.url, questionConfig])
);
const GATEWAY_2_SUBMIT_ERROR = 'Add at least one document before submitting';

export async function saveGateway2DocumentsForCase(
	service: PortalService,
	req: Request,
	documentSetFolderName: string,
	uploadedFiles: UploadedFile[]
) {
	await DocumentUtil.saveDocuments(service, req, documentSetFolderName, uploadedFiles);
	const caseId = (req as Gateway2Request).currentCase?.id;
	if (!caseId) {
		throw new Error('Cannot update Gateway 2 status without a loaded case');
	}
	await updateGateway2Status(service.db, caseId);
}

type Gateway2Session = Request['session'] &
	FileUploaderSession & {
		editingFromCheckAnswers?: boolean;
		forms?: Record<string, unknown>;
	};

type Gateway2Request = Request & {
	currentCase?: CaseWithGateway2Info;
	session: Gateway2Session;
};

// TODO: This shared Multer middleware uses the largest Gateway 2 question
// upload limit because the upload routes are shared and the current question is
// resolved later.
const upload = multer({
	storage: multer.memoryStorage(),
	limits: {
		fileSize: Math.max(...gateway2FileUploadQuestionConfigs.map((questionConfig) => questionConfig.maxFileSizeBytes))
	}
});

export function handleMulterFileSizeError(err: Error, req: Request, res: Response, next: NextFunction) {
	if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
		const questionUrl = getRouteQuestionUrl(req);
		const questionConfig = questionUrl ? gateway2FileUploadQuestionsByUrl.get(questionUrl) : undefined;
		const sizeLabel = questionConfig?.maxFileSizeLabel ?? '250MB';
		const session = req.session as unknown as {
			errors?: Record<string, { msg: string }>;
			errorSummary?: Array<{ text: string; href: string }>;
		};
		session.errors = { 'upload-form': { msg: 'Errors encountered during file upload' } };
		session.errorSummary = [{ text: `The selected file must be smaller than ${sizeLabel}`, href: '#upload-form' }];
		return res.redirect(redirectToFileUploaderQuestion(req));
	}
	return next(err);
}

// Marks the user as editing from the check answers page.
export function setAsEditingFromCya(req: Request, _: Response, next: NextFunction) {
	const request = req as Gateway2Request;
	request.session.editingFromCheckAnswers = true;
	next();
}

// Saves the answer and sends the user back to check answers when needed.
function redirectAfterCyaEdit(req: Request, res: Response, next: NextFunction) {
	const request = req as Gateway2Request;
	const returnToCya = getCheckAnswersRedirect(req) ?? request.session.editingFromCheckAnswers === true;
	buildSave(saveDataToSession, returnToCya)(req, res, next);
}

// Saves the case answer and returns to check answers by default.
function redirectAfterCaseQuestionEdit(saveDataToCase: ReturnType<typeof buildSaveDataToCase>) {
	return (req: Request, res: Response, next: NextFunction) => {
		const returnToCya = getCheckAnswersRedirect(req) ?? true;
		buildSave(saveDataToCase, returnToCya)(req, res, next);
	};
}

// TODO: Move this to a shared manage-local-plans utility when Gateway 3 or
// other manage workflow sections use the same check answers redirect pattern.
// Reads the check answers redirect query and converts it to true or false.
function getCheckAnswersRedirect(req: Request): boolean | undefined {
	const redirect = Array.isArray(req.query?.[CHECK_ANSWERS_REDIRECT_QUERY])
		? req.query[CHECK_ANSWERS_REDIRECT_QUERY][0]
		: req.query?.[CHECK_ANSWERS_REDIRECT_QUERY];

	if (redirect === CHECK_ANSWERS_REDIRECTS.CHECK_YOUR_ANSWERS) {
		return true;
	}

	if (redirect === CHECK_ANSWERS_REDIRECTS.NEXT_QUESTION) {
		return false;
	}
}

// Builds the URL for the current file upload question.
function redirectToFileUploaderQuestion(req: Request) {
	const planReference = getRoutePlanReference(req);
	const planPath = planReference ? `/${encodeURIComponent(planReference)}` : '';
	return `${req.baseUrl}${planPath}/gateway-2-submission/${req.params.section}/${req.params.question}`;
}

function getRouteQuestionUrl(req: Request): string | undefined {
	const questionUrl = Array.isArray(req.params.question) ? req.params.question[0] : req.params.question;
	return questionUrl || undefined;
}

function getRouteFileUploadQuestion(req: Request): Gateway2FileUploadQuestion {
	const questionUrl = getRouteQuestionUrl(req);
	const questionConfig = questionUrl ? gateway2FileUploadQuestionsByUrl.get(questionUrl) : undefined;
	if (!questionConfig) {
		throw new Error(`No Gateway 2 file upload question configured for "${questionUrl ?? ''}"`);
	}

	return questionConfig;
}

function buildFileUploadRouteHandler(handlersByQuestionUrl: Map<string, RequestHandler>): RequestHandler {
	return (req, res, next) => {
		const questionUrl = getRouteQuestionUrl(req);
		const handler = questionUrl ? handlersByQuestionUrl.get(questionUrl) : undefined;
		if (!handler || typeof handler !== 'function') {
			return renderNotFound(res);
		}

		return handler(req, res, next);
	};
}

// Loads the case for the plan reference and creates the journey response.
function buildGetJourneyResponseFromCase(service: PortalService): RequestHandler {
	return async (req, res, next) => {
		const routePlanReference = getRoutePlanReference(req);
		const planReference = getPlanReference(req);
		if (!planReference) {
			return renderNotFound(res);
		}

		const currentCase = await service.db.case.findUnique({
			where: { reference: planReference },
			include: {
				gateway2Info: {
					include: {
						workshops: {
							select: {
								createdDate: true,
								workshopDate: true,
								workshopTime: true,
								workshopEndTime: true,
								workshopVenueName: true,
								workshopAddressLine: true,
								workshopAddressLine2: true,
								workshopTownOrCity: true,
								workshopPostcode: true,
								workshopLocationType: true,
								remoteMeetingLinkKnown: true,
								remoteMeetingLink: true
							},
							orderBy: { createdDate: 'desc' }
						}
					}
				},
				documents: {
					where: {
						documentSetId: {
							in: gateway2SetIds
						},
						isDeleted: false
					},
					orderBy: { createdAt: 'asc' },
					select: {
						guid: true,
						name: true,
						documentSetId: true,
						createdAt: true,
						isTemp: true,
						latestDocumentVersion: {
							select: {
								originalFilename: true,
								fileName: true,
								dateCreated: true,
								isDeleted: true
							}
						}
					}
				}
			}
		});

		if (!currentCase) {
			return renderNotFound(res);
		}

		const request = req as Gateway2Request;
		request.currentCase = currentCase;
		const answers = getCaseScopedSessionAnswers(req, routePlanReference ?? planReference);
		const documentSetIdsByFolderName = await DocumentUtil.getDocumentSetIdsByFolderName(
			service,
			gateway2FileUploadQuestionConfigs.map((questionConfig) => questionConfig.url)
		);

		for (const questionConfig of gateway2FileUploadQuestionConfigs) {
			const documentSetId = documentSetIdsByFolderName.get(questionConfig.url);
			if (!documentSetId) {
				throw new Error(
					`Missing document set reference data for "${questionConfig.url}". Run the database static seed.`
				);
			}

			const uploadedFiles = await DocumentUtil.loadUploadedDocuments(service, currentCase.id, documentSetId, {
				includeTemp: true
			});
			setFileUploaderUploadedFiles(
				request,
				fileUploaderCaseSessionKeyForField(req, questionConfig.fieldName),
				uploadedFiles
			);
			if (uploadedFiles.length > 0) {
				answers[questionConfig.fieldName] = uploadedFiles;
			} else {
				delete answers[questionConfig.fieldName];
			}
		}

		// Load digital supporting material link from the database.
		const digitalSupportingMaterialLink = currentCase.gateway2Info?.digitalSupportingMaterialLink;
		if (digitalSupportingMaterialLink) {
			answers['digitalSupportingMaterialLink'] = digitalSupportingMaterialLink;
		} else {
			delete answers['digitalSupportingMaterialLink'];
		}

		res.locals.journeyResponse = new JourneyResponse(JOURNEY_ID, currentCase.id, {
			...answers
		});

		return next();
	};
}

export function setGateway2CheckAnswersViewData(req: Request, res: Response, next: NextFunction) {
	setGateway2CheckAnswersViewLocals(req, res);
	next();
}

function setGateway2StatusTag(currentCase: CaseWithGateway2Info | undefined) {
	if (!currentCase) {
		return '';
	}

	const gateway2Info = currentCase.gateway2Info;

	if (gateway2Info?.reportIssuedDate) {
		return StatusTag[STATUS.Completed];
	}

	if (currentCase.submissionDate) {
		return StatusTag[STATUS.UnderReview];
	}

	if (currentCase.documents?.length) {
		return StatusTag[STATUS.InProgress];
	}

	return StatusTag[STATUS.ReadyToStart];
}

export function setGateway2CheckAnswersViewLocals(req: Request, res: Response) {
	const request = req as Gateway2Request;
	const planReference = getRoutePlanReference(req);
	const currentCase = request.currentCase;

	res.locals.pageTitle = 'Gateway 2 submission';
	res.locals.pageHeading = 'Gateway 2 submission';
	res.locals.pageCaption = currentCase?.planTitle;
	res.locals.statusTag = setGateway2StatusTag(currentCase);

	if (planReference) {
		const encodedPlanReference = encodeURIComponent(planReference);
		res.locals.backLinkUrl = `/manage-local-plans/${encodedPlanReference}`;
		res.locals.saveAndComeBackUrl = `/manage-local-plans/${encodedPlanReference}`;
	}

	res.locals.targetDate = formatDisplayDate(currentCase?.gateway2Info?.expectedDate) ?? 'Not set';
	const gateway2Info = currentCase?.gateway2Info;
	const documents = currentCase?.documents ?? [];
	res.locals.gateway2ReportFiles = buildGateway2ReportFilesViewModel(
		planReference,
		gateway2Info?.reportIssuedDate
			? documents.flatMap((document) => {
					if (document.documentSetId !== DOCUMENT_SET_ID.G2_REPORT || document.isTemp) {
						return [];
					}

					const version = document.latestDocumentVersion;
					if (!version || version.isDeleted) {
						return [];
					}

					return [
						{
							fileName: version.originalFilename ?? version.fileName ?? document.name,
							documentGuid: document.guid,
							dateCreated: version.dateCreated ?? document.createdAt
						}
					];
				})
			: []
	);
	res.locals.workshopDocuments = buildGateway2ReportFilesViewModel(
		planReference,
		documents.flatMap((document) => {
			if (document.documentSetId !== DOCUMENT_SET_ID.G2_WORKSHOP_DOCUMENTS) {
				return [];
			}

			const version = document.latestDocumentVersion;
			if (!version || version.isDeleted) {
				return [];
			}

			return [
				{
					fileName: version.originalFilename ?? version.fileName ?? document.name,
					documentGuid: document.guid,
					dateCreated: version.dateCreated ?? document.createdAt
				}
			];
		})
	);
	setGateway2WorkshopViewLocals(res, gateway2Info);
	setVirusScanViewLocals(
		res,
		gateway2FileUploadQuestionConfigs.map((questionConfig) => questionConfig.fieldName)
	);
}

export function buildGateway2CheckAnswersList(): RequestHandler {
	return (req, res, next) => {
		const request = req as Gateway2Request;
		return buildList({
			pageCaption: request.currentCase?.planTitle
		})(req, res, next);
	};
}

function validateGateway2Submission(): RequestHandler {
	return (req, res, next) => {
		const journeyResponse = res.locals.journeyResponse as JourneyResponse | undefined;
		const answers = journeyResponse?.answers ?? {};
		const hasAnsweredQuestion = gateway2FileUploadQuestionConfigs.some((questionConfig) => {
			const answer = answers[questionConfig.fieldName];
			return Array.isArray(answer) && answer.length > 0;
		});

		if (hasAnsweredQuestion) {
			return next();
		}

		setGateway2CheckAnswersViewLocals(req, res);
		res.status(400);
		res.locals.errors = {
			submit: {
				text: GATEWAY_2_SUBMIT_ERROR
			}
		};
		res.locals.errorSummary = [
			{
				text: GATEWAY_2_SUBMIT_ERROR,
				href: '#procedural-documents'
			}
		];

		return buildGateway2CheckAnswersList()(req, res, next);
	};
}

function formatDisplayTime(date: Date) {
	return date.toLocaleTimeString('en-GB', {
		hour: '2-digit',
		minute: '2-digit',
		hour12: false
	});
}

function toDate(value: Date | string): Date {
	return value instanceof Date ? value : new Date(value);
}

function getLatestWorkshop(workshops: Gateway2WorkshopSummary[] | undefined): Gateway2WorkshopSummary | undefined {
	return workshops?.toSorted((a, b) => toDate(b.createdDate).getTime() - toDate(a.createdDate).getTime())[0];
}

function isNonEmptyString(value: string | null | undefined): value is string {
	return typeof value === 'string' && value.trim() !== '';
}

// Returns the venue as address lines so the view can show one line per row.
function formatWorkshopVenue(workshop: Gateway2WorkshopSummary): string[] | undefined {
	const addressLines = [
		workshop.workshopVenueName,
		workshop.workshopAddressLine,
		workshop.workshopAddressLine2,
		workshop.workshopTownOrCity,
		workshop.workshopPostcode
	].filter(isNonEmptyString);

	return addressLines.length ? addressLines : undefined;
}

const MIDDAY = Date.UTC(2000, 0, 1, 12);
const MIDNIGHT = Date.UTC(2000, 0, 1, 0);
const TIME_PATTERN = /^(\d{1,2}):(\d{2})$/;

const HOUR_ONLY: Intl.DateTimeFormatOptions = {
	hour: 'numeric',
	hourCycle: 'h12',
	timeZone: 'UTC'
};

const HOUR_MINUTE: Intl.DateTimeFormatOptions = {
	...HOUR_ONLY,
	minute: '2-digit'
};

function parseTime(time: string): Date | null {
	const match = TIME_PATTERN.exec(time.trim());
	if (!match) {
		return null;
	}

	const hour = Number(match[1]);
	const minute = Number(match[2]);

	if (hour > 23 || minute > 59) {
		return null;
	}

	return new Date(Date.UTC(2000, 0, 1, hour, minute));
}

export function formatWorkshopTime(time: string): string {
	const date = parseTime(time);
	if (!date) {
		return time;
	}

	const timestamp = date.getTime();
	if (timestamp === MIDDAY) {
		return 'midday';
	}

	if (timestamp === MIDNIGHT) {
		return 'midnight';
	}

	const options = date.getUTCMinutes() === 0 ? HOUR_ONLY : HOUR_MINUTE;

	return date.toLocaleTimeString('en-US', options).replace(/\s/g, '').toLowerCase();
}

function formatWorkshopStartTime(time: string | null | undefined, date: Date | string | null | undefined) {
	const displayDate = date ? formatDisplayDate(toDate(date)) : undefined;
	const displayTime = isNonEmptyString(time) ? formatWorkshopTime(time) : undefined;
	const parts = [displayTime, displayDate].filter(Boolean);

	return parts.length ? parts.join(', ') : undefined;
}

function formatWorkshopMeetingLink(workshop: Gateway2WorkshopSummary): string | undefined {
	if (workshop.workshopLocationType === 'in-person' || workshop.remoteMeetingLinkKnown === 'no') {
		return undefined;
	}

	return isNonEmptyString(workshop.remoteMeetingLink) ? workshop.remoteMeetingLink : undefined;
}

function setGateway2WorkshopViewLocals(res: Response, gateway2Info: Gateway2InfoWithWorkshops | null | undefined) {
	const latestWorkshop = getLatestWorkshop(gateway2Info?.workshops);
	if (latestWorkshop) {
		res.locals.hasWorkshop = true;
		res.locals.workshopFormat = latestWorkshop.workshopLocationType ?? undefined;
		res.locals.workshopVenue = formatWorkshopVenue(latestWorkshop);
		res.locals.workShopStartTime = formatWorkshopStartTime(latestWorkshop.workshopTime, latestWorkshop.workshopDate);
		res.locals.workshopMeetingLink = formatWorkshopMeetingLink(latestWorkshop);
		return;
	}

	// Older cases store a single venue string and date-time on gateway2Info.
	const legacyWorkshopInfo = gateway2Info as (Gateway2InfoModel & Gateway2InfoWithLegacyWorkshopFields) | undefined;
	const legacyDate = legacyWorkshopInfo?.workshopDate ? toDate(legacyWorkshopInfo.workshopDate) : undefined;
	res.locals.workshopFormat = undefined;
	res.locals.workshopVenue = legacyWorkshopInfo?.workshopVenue || undefined;
	res.locals.workShopStartTime = legacyDate
		? formatWorkshopStartTime(formatDisplayTime(legacyDate), legacyDate)
		: undefined;
	res.locals.workshopMeetingLink = undefined;
	res.locals.hasWorkshop = Boolean(res.locals.workshopVenue || res.locals.workShopStartTime);
}

const SUBMITTED_TEMPLATE = 'views/manage-local-plans/gateway-2-submission/check-your-answers-submitted.njk';

export function buildSubmittedGateway2View(): RequestHandler {
	return (req, res, next) => {
		const request = req as Gateway2Request;
		const currentCase = request.currentCase;

		if (!currentCase?.submissionDate) {
			return next();
		}

		const journey = res.locals.journey;
		if (journey) {
			journey.taskListTemplate = SUBMITTED_TEMPLATE;
		}

		res.locals.submissionDate = formatDisplayDate(currentCase.submissionDate);
		res.locals.submissionTime = formatDisplayTime(currentCase.submissionDate);
		res.locals.submitter = currentCase.email;
		delete res.locals.saveAndComeBackUrl;
		setGateway2WorkshopViewLocals(res, currentCase.gateway2Info);

		return next();
	};
}

// Saves case-scoped answers into the session and persists text fields to the database.
function buildSaveDataToCase(service: PortalService): SaveDataFn {
	const saveDataToCaseSession = buildSaveDataToSession({ reqParam: 'planReference' });

	return async (params: SaveParams) => {
		await saveDataToCaseSession(params);
		const digitalSupportingMaterialLink = params.data.answers?.digitalSupportingMaterialLink;
		if (typeof digitalSupportingMaterialLink !== 'string') {
			return;
		}
		await service.db.gateway2Info.update({
			where: { caseId: params.referenceId },
			data: { digitalSupportingMaterialLink }
		});
	};
}

// Gets saved answers for this plan and journey from the session.
function getCaseScopedSessionAnswers(req: Request, planReference: string): Record<string, unknown> {
	const request = req as Gateway2Request;
	const planForms = asRecord(request.session.forms?.[planReference]);
	const answers = asRecord(planForms?.[JOURNEY_ID]);
	if (!answers) {
		return {};
	}

	return Object.fromEntries(
		Object.entries(answers).map(([key, value]) => [key, typeof value === 'boolean' ? (value ? 'yes' : 'no') : value])
	);
}

// Retrieves the plan reference from the params and creates the file upload session key.
// Example format: LP-TEST-001:gateway2CoverLetter.
function fileUploaderCaseSessionKey(req: Request) {
	const questionConfig = getRouteFileUploadQuestion(req);
	return fileUploaderCaseSessionKeyForField(req, questionConfig.fieldName);
}

function fileUploaderCaseSessionKeyForField(req: Request, fieldName: string) {
	return `${req.params.planReference}:${fieldName}`;
}

// Populates the generic file uploader session from persisted case documents.
function setFileUploaderUploadedFiles(req: Gateway2Request, sessionKey: string, uploadedFiles: UploadedFile[]) {
	req.session.fileUploader = {
		...req.session.fileUploader,
		[sessionKey]: {
			uploadedFiles
		}
	};
}

// Keeps a Gateway 2 file upload answer in sync with uploaded files.
export function syncGateway2UploadAnswer(req: Request, fieldName: string, uploadedFiles: UploadedFile[]) {
	if (!req.session) {
		return;
	}

	const request = req as Gateway2Request;
	const planReference = getRoutePlanReference(req);
	const forms = (request.session.forms ??= {});
	const answers = planReference
		? getOrCreateRecord(getOrCreateRecord(forms, planReference), JOURNEY_ID)
		: getOrCreateRecord(forms, JOURNEY_ID);

	if (uploadedFiles.length > 0) {
		answers[fieldName] = uploadedFiles;
		return;
	}

	delete answers[fieldName];
}

// Gets the decoded plan reference in the format used by the database.
function getPlanReference(req: Request): string | undefined {
	return getRoutePlanReference(req);
}

// Renders the standard page not found screen.
function renderNotFound(res: Response) {
	return res.status(404).render('views/static/error/404-error');
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
	return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

function getOrCreateRecord(container: Record<string, unknown>, key: string): Record<string, unknown> {
	const existingValue = asRecord(container[key]);
	if (existingValue) {
		return existingValue;
	}

	const value: Record<string, unknown> = {};
	container[key] = value;
	return value;
}

function gateway2UploadLogContext(req: Request, questionConfig: Gateway2FileUploadQuestion) {
	const request = req as Gateway2Request;
	return {
		planReference: getRoutePlanReference(req),
		caseId: request.currentCase?.id,
		fieldName: questionConfig.fieldName,
		questionUrl: questionConfig.url
	};
}

function logGateway2Uploaded(
	service: PortalService,
	req: Request,
	questionConfig: Gateway2FileUploadQuestion,
	uploadedFiles: UploadedFile[]
) {
	service.logger.info(
		{
			...gateway2UploadLogContext(req, questionConfig),
			fileCount: uploadedFiles.length
		},
		'Gateway 2 document uploaded'
	);
}

function logGateway2UploadFailed(
	service: PortalService,
	req: Request,
	questionConfig: Gateway2FileUploadQuestion,
	{ errors, error }: { errors?: Array<{ text: string; href: string }>; error?: unknown }
) {
	const context = {
		...gateway2UploadLogContext(req, questionConfig),
		errorCount: errors?.length ?? 0
	};

	if (error) {
		service.logger.error({ ...context, error }, 'Gateway 2 document upload failed');
		return;
	}

	service.logger.warn(context, 'Gateway 2 document upload failed');
}

function logGateway2UploadCleanupFailed(
	service: PortalService,
	req: Request,
	questionConfig: Gateway2FileUploadQuestion,
	file: UploadedFile,
	error: unknown
) {
	service.logger.error(
		{
			...gateway2UploadLogContext(req, questionConfig),
			fileId: file.id,
			error
		},
		'Gateway 2 document upload cleanup failed'
	);
}

function logGateway2Deleted(
	service: PortalService,
	req: Request,
	questionConfig: Gateway2FileUploadQuestion,
	uploadedFiles: UploadedFile[]
) {
	service.logger.info(
		{
			...gateway2UploadLogContext(req, questionConfig),
			fileId: req.params.fileId,
			remainingFileCount: uploadedFiles.length
		},
		'Gateway 2 document deleted'
	);
}

function logGateway2DeleteFailed(
	service: PortalService,
	req: Request,
	questionConfig: Gateway2FileUploadQuestion,
	fileId: string,
	error: unknown
) {
	service.logger.error(
		{
			...gateway2UploadLogContext(req, questionConfig),
			fileId,
			error
		},
		'Gateway 2 document delete failed'
	);
}

export function buildGateway2Middleware(service: PortalService) {
	// read answers from the session
	const getJourneyResponse = buildGetJourneyResponseFromSession(JOURNEY_ID);
	const getJourney = buildGetJourney((req, journeyResponse) =>
		createJourney(req, journeyResponse, createGateway2Questions(getRoutePlanReference(req)))
	);
	const getJourneyResponseFromCase = asyncHandler(buildGetJourneyResponseFromCase(service));
	const saveToDatabase = asyncHandler(buildSaveController(service));
	const saveDataToCase = buildSaveDataToCase(service);
	const fileUploaderStorage = () => service.createFileStorage(JOURNEY_ID);
	const uploadGateway2Document = buildFileUploadRouteHandler(
		new Map(
			gateway2FileUploadQuestionConfigs.map((questionConfig) => [
				questionConfig.url,
				createFileUploaderUploadController({
					fieldName: questionConfig.fieldName,
					question: questionConfig,
					storage: fileUploaderStorage,
					destination: (req) => ({
						folderPath: `${req.sessionID ?? 'session'}/${questionConfig.url}`,
						metadata: {
							journeyId: JOURNEY_ID,
							fieldName: questionConfig.fieldName,
							documentSetFolderName: questionConfig.url
						}
					}),
					onFilesChange: ({ req, uploadedFiles }) => {
						syncGateway2UploadAnswer(req, questionConfig.fieldName, uploadedFiles);
						logGateway2Uploaded(service, req, questionConfig, uploadedFiles);
					},
					onUploadError: ({ req, errors, error }) =>
						logGateway2UploadFailed(service, req, questionConfig, { errors, error }),
					onUploadCleanupError: ({ req, file, error }) =>
						logGateway2UploadCleanupFailed(service, req, questionConfig, file, error),
					redirect: redirectToFileUploaderQuestion
				})
			])
		)
	);
	const uploadGateway2DocumentForCase = buildFileUploadRouteHandler(
		new Map(
			gateway2FileUploadQuestionConfigs.map((questionConfig) => [
				questionConfig.url,
				createFileUploaderUploadController({
					fieldName: questionConfig.fieldName,
					question: questionConfig,
					storage: fileUploaderStorage,
					sessionKey: fileUploaderCaseSessionKey,
					destination: (req) => {
						const request = req as Gateway2Request;
						return {
							folderPath: `${request.currentCase?.id ?? req.params.planReference}/${questionConfig.url}`,
							metadata: {
								journeyId: JOURNEY_ID,
								caseId: request.currentCase?.id,
								caseReference: req.params.planReference,
								fieldName: questionConfig.fieldName,
								documentSetFolderName: questionConfig.url
							}
						};
					},
					onFilesChange: async ({ req, uploadedFiles }) => {
						await DocumentUtil.saveDocuments(service, req, questionConfig.url, uploadedFiles, true);
						syncGateway2UploadAnswer(req, questionConfig.fieldName, uploadedFiles);
						logGateway2Uploaded(service, req, questionConfig, uploadedFiles);
					},
					onUploadError: ({ req, errors, error }) =>
						logGateway2UploadFailed(service, req, questionConfig, { errors, error }),
					onUploadCleanupError: ({ req, file, error }) =>
						logGateway2UploadCleanupFailed(service, req, questionConfig, file, error),
					redirect: redirectToFileUploaderQuestion
				})
			])
		)
	);

	const deleteGateway2Document = buildFileUploadRouteHandler(
		new Map(
			gateway2FileUploadQuestionConfigs.map((questionConfig) => [
				questionConfig.url,
				createFileUploaderDeleteController({
					fieldName: questionConfig.fieldName,
					question: questionConfig,
					storage: fileUploaderStorage,
					onFilesChange: ({ req, uploadedFiles }) => {
						syncGateway2UploadAnswer(req, questionConfig.fieldName, uploadedFiles);
						logGateway2Deleted(service, req, questionConfig, uploadedFiles);
					},
					onDeleteError: ({ req, fileId, error }) =>
						logGateway2DeleteFailed(service, req, questionConfig, fileId, error),
					redirect: redirectToFileUploaderQuestion
				})
			])
		)
	);
	const deleteGateway2DocumentForCase = buildFileUploadRouteHandler(
		new Map(
			gateway2FileUploadQuestionConfigs.map((questionConfig) => [
				questionConfig.url,
				createFileUploaderDeleteController({
					fieldName: questionConfig.fieldName,
					question: questionConfig,
					storage: fileUploaderStorage,
					sessionKey: fileUploaderCaseSessionKey,
					onFilesChange: async ({ req, uploadedFiles }) => {
						await saveGateway2DocumentsForCase(service, req, questionConfig.url, uploadedFiles);
						syncGateway2UploadAnswer(req, questionConfig.fieldName, uploadedFiles);
						logGateway2Deleted(service, req, questionConfig, uploadedFiles);
					},
					onDeleteError: ({ req, fileId, error }) =>
						logGateway2DeleteFailed(service, req, questionConfig, fileId, error),
					redirect: redirectToFileUploaderQuestion
				})
			])
		)
	);

	const fileUploaderMiddleware = fileUploaderQuestionMiddleware({
		questionUrls: gateway2FileUploadQuestionUrls
	});
	const fileUploaderMiddlewareForCase = fileUploaderQuestionMiddleware({
		questionUrls: gateway2FileUploadQuestionUrls,
		sessionKey: fileUploaderCaseSessionKey
	});

	return {
		getJourneyResponse,
		getJourney,
		getJourneyResponseFromCase,
		saveToDatabase,
		upload,
		uploadGateway2Document,
		uploadGateway2DocumentForCase,
		deleteGateway2Document,
		deleteGateway2DocumentForCase,
		fileUploaderMiddleware,
		fileUploaderMiddlewareForCase,
		downloadGateway2Document: asyncHandler(downloadGateway2Document(service)),
		validate,
		validationErrorHandler,
		validateGateway2Submission: validateGateway2Submission(),
		question,
		lusca,
		redirectAfterCaseQuestionEdit: redirectAfterCaseQuestionEdit(saveDataToCase),
		redirectAfterCyaEdit
	};
}
