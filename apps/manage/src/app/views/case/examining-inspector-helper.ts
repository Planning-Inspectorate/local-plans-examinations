import type { NextFunction, Request, Response } from 'express';
import { body, validationResult } from 'express-validator';
import type * as authSession from '@planning-inspectorate/core/auth';
import type { ManageService } from '#service';
import type { PrismaClient } from '@pins/local-plans-database/src/client/client.ts';
import { questions as caseQuestions } from './questions.ts';
import { formatDateToString } from '../../util/date.ts';
import { COMMON_CONSTS } from '../../classes/common-consts.ts';

const questions = caseQuestions as Record<string, any>;

/**
 * Examining inspectors are stored like the gateway assessors (LP-1018 follows the same
 * pattern): the first inspector and their appointment date are on the ExaminationInfo
 * row, any inspectors appointed after that are in the ExaminingInspector table.
 */
export type ExaminingInspectorRecord = {
	id: string;
	examiningInspector: string;
	appointmentDate: Date;
	createdDate: Date;
};

export type ExaminingInspectorDetails = {
	examiningInspector1?: string | null;
	examiningInspectorAppointmentDate?: Date | null;
	additionalExaminingInspectors?: ExaminingInspectorRecord[] | null;
};

export type ExaminingInspectorEntry = {
	key: string;
	examiningInspector: string;
	appointmentDate: Date | null;
};

/** Key of the inspector stored on the ExaminationInfo row. Additional inspectors use their row id. */
export const FIRST_INSPECTOR_KEY = 'first';

export type ExaminingInspectorDb = Pick<PrismaClient, 'examinationInfo' | 'examiningInspector' | '$transaction'>;

const INSPECTOR_SELECT = {
	id: true,
	examiningInspector1: true,
	examiningInspectorAppointmentDate: true,
	additionalExaminingInspectors: true
} as const;

async function findInfo(db: ExaminingInspectorDb, caseId: string) {
	return db.examinationInfo.findUnique({
		where: { caseId },
		select: INSPECTOR_SELECT
	});
}

async function saveFirst(
	db: ExaminingInspectorDb,
	caseId: string,
	details: { examiningInspector: string; appointmentDate: Date }
) {
	await db.examinationInfo.upsert({
		where: { caseId },
		update: {
			examiningInspector1: details.examiningInspector,
			examiningInspectorAppointmentDate: details.appointmentDate
		},
		create: {
			caseId,
			examiningInspector1: details.examiningInspector,
			examiningInspectorAppointmentDate: details.appointmentDate
		}
	});
}

async function createAdditional(
	db: ExaminingInspectorDb,
	examinationInfoId: string,
	details: { examiningInspector: string; appointmentDate: Date }
) {
	await db.examiningInspector.create({
		data: { examinationInfoId, ...details }
	});
}

async function deleteAdditional(db: ExaminingInspectorDb, id: string) {
	await db.examiningInspector.delete({ where: { id } });
}

/**
 * List the examining inspectors of a case in the order they are numbered on the
 * examination tab: the first inspector, then the additional inspectors in the
 * order they were appointed.
 */
export function toExaminingInspectors(
	details: ExaminingInspectorDetails | null | undefined
): ExaminingInspectorEntry[] {
	const inspectors: ExaminingInspectorEntry[] = [];
	if (details?.examiningInspector1) {
		inspectors.push({
			key: FIRST_INSPECTOR_KEY,
			examiningInspector: details.examiningInspector1,
			appointmentDate: details.examiningInspectorAppointmentDate ?? null
		});
	}
	const additional = [...(details?.additionalExaminingInspectors ?? [])].sort(
		(a, b) => new Date(a.createdDate).getTime() - new Date(b.createdDate).getTime() || a.id.localeCompare(b.id)
	);
	for (const inspector of additional) {
		inspectors.push({
			key: inspector.id,
			examiningInspector: inspector.examiningInspector,
			appointmentDate: inspector.appointmentDate
		});
	}
	return inspectors;
}

/** Get the examining inspectors of a case */
export async function getExaminingInspectors(
	db: ExaminingInspectorDb,
	caseId: string
): Promise<ExaminingInspectorEntry[]> {
	return toExaminingInspectors(await findInfo(db, caseId));
}

/** Add an examining inspector, keeping any inspectors already appointed */
export async function addExaminingInspector(
	db: ExaminingInspectorDb,
	caseId: string,
	details: { examiningInspector: string; appointmentDate: Date }
): Promise<void> {
	const info = await findInfo(db, caseId);
	if (!info || toExaminingInspectors(info).length === 0) {
		await saveFirst(db, caseId, details);
		return;
	}
	await createAdditional(db, info.id, details);
}

/**
 * Remove one examining inspector, leaving the others in place. When the first
 * inspector is removed, the next inspector takes its place (and its key), so the
 * remaining inspectors keep their order. Returns the inspector that was removed,
 * or null when there is no inspector with the given key.
 */
export async function removeExaminingInspector(
	db: ExaminingInspectorDb,
	caseId: string,
	key: string
): Promise<ExaminingInspectorEntry | null> {
	const info = await findInfo(db, caseId);
	const inspectors = toExaminingInspectors(info);
	const inspector = inspectors.find((item) => item.key === key);
	if (!inspector) {
		return null;
	}
	if (inspector.key !== FIRST_INSPECTOR_KEY) {
		await deleteAdditional(db, inspector.key);
		return inspector;
	}
	const nextInspector = inspectors.find((item) => item.key !== FIRST_INSPECTOR_KEY);
	if (!nextInspector) {
		// the last inspector is removed: clear the ExaminationInfo fields
		await db.examinationInfo.upsert({
			where: { caseId },
			update: { examiningInspector1: null, examiningInspectorAppointmentDate: null },
			create: { caseId }
		});
		return inspector;
	}
	await db.$transaction(async (transaction) => {
		await transaction.examinationInfo.update({
			where: { id: (info as { id: string }).id },
			data: {
				examiningInspector1: nextInspector.examiningInspector,
				examiningInspectorAppointmentDate: nextInspector.appointmentDate
			}
		});
		await transaction.examiningInspector.delete({ where: { id: nextInspector.key as string } });
	});
	return inspector;
}

export const DUPLICATE_EXAMINING_INSPECTOR_ERROR = 'This inspector has already been assigned to the examination';

/** Whether the given inspector is already appointed to this examination */
export function isExistingInspectingInspector(
	inspectors: ExaminingInspectorEntry[],
	inspectorId: string | null | undefined
): boolean {
	const value = String(inspectorId ?? '').trim();
	return value !== '' && inspectors.some((inspector) => inspector.examiningInspector === value);
}

/**
 * Middleware for the "Who is the examining inspector?" page that adds a validation
 * error when the selected inspector has already been appointed. It runs after the
 * question's own validators and before validationErrorHandler, so the error is shown
 * on the page in the same way as the other validation errors.
 */
export function buildDuplicateExaminingInspectorValidator(
	db: ExaminingInspectorDb,
	getCaseId: (req: Request, res: Response) => string,
	fieldName = 'examiningInspector1'
) {
	return async (req: Request, res: Response, next: NextFunction) => {
		try {
			// only check for a duplicate once the question's own validation has passed
			if (!validationResult(req).isEmpty()) {
				return next();
			}
			const inspectors = await getExaminingInspectors(db, getCaseId(req, res));
			await body(fieldName)
				.custom((value) => !isExistingInspectingInspector(inspectors, value))
				.withMessage(DUPLICATE_EXAMINING_INSPECTOR_ERROR)
				.run(req);
			next();
		} catch (error) {
			next(error);
		}
	};
}

/**
 * Build the urls for the add / remove examining inspector pages of a case's examination
 */
export function getExaminingInspectorUrls(reference: string) {
	const tabUrl = `/case/${encodeURIComponent(reference)}/${COMMON_CONSTS.EXAMINATION_JOURNEY_ID}`;
	const baseUrl = `${tabUrl}/${COMMON_CONSTS.EXAMINING_INSPECTOR_BASE_PATH}`;
	return {
		tabUrl,
		baseUrl,
		questionUrl: `${baseUrl}/${COMMON_CONSTS.EXAMINING_INSPECTOR_SECTION}/${questions.examiningInspectorExam.url}`,
		dateUrl: `${baseUrl}/${COMMON_CONSTS.EXAMINING_INSPECTOR_SECTION}/${questions.examiningInspectorAppointmentDateExam.url}`,
		checkUrl: `${baseUrl}/check`,
		removeUrl: `${baseUrl}/remove`
	};
}

/** Build the url of the "Remove examining inspector?" page for one appointed inspector */
export function getExaminingInspectorRemoveUrl(reference: string, key: string) {
	return `${getExaminingInspectorUrls(reference).removeUrl}/${encodeURIComponent(key)}`;
}

const SESSION_KEY = 'examiningInspectorDrafts';

function draftKey(reference: string) {
	return reference;
}

function getDrafts(req: Request): Record<string, ExaminingInspectorDraft> | undefined {
	const session = req.session as unknown as Record<string, any> | undefined;
	return session?.[SESSION_KEY];
}

export type ExaminingInspectorDraft = {
	inspectorId: string;
	appointedDate?: string;
	/** which question was last saved, so the confirm page's Back link can go to the previous page */
	lastEdited?: 'inspector' | 'date';
};

export function getExaminingInspectorDraft(req: Request, reference: string): ExaminingInspectorDraft | undefined {
	return getDrafts(req)?.[draftKey(reference)];
}

export function setExaminingInspectorDraft(req: Request, reference: string, draft: ExaminingInspectorDraft) {
	const session = req.session as unknown as Record<string, any>;
	session[SESSION_KEY] = { ...session[SESSION_KEY], [draftKey(reference)]: draft };
}

export function clearExaminingInspectorDraft(req: Request, reference: string) {
	const drafts = getDrafts(req);
	if (drafts) {
		delete drafts[draftKey(reference)];
	}
}

/**
 * The answers the examining inspector journey questions read from, built from the session draft
 */
export function examiningInspectorDraftAnswers(draft: ExaminingInspectorDraft | undefined): Record<string, unknown> {
	if (!draft) {
		return {};
	}
	return {
		examiningInspector1: draft.inspectorId ?? '',
		examiningInspectorAppointmentDate: draft.appointedDate
	};
}

/**
 * Merges a journey question save into the session draft, normalising the appointment
 * date to ISO. ISO keeps the date parseable so the date question rehydrates its
 * day/month/year inputs when the user returns via the confirm page's Change link.
 */
export function updateExaminingInspectorDraft(
	draft: ExaminingInspectorDraft | undefined,
	answers: Record<string, unknown>
): ExaminingInspectorDraft {
	const updated: ExaminingInspectorDraft = { ...(draft ?? { inspectorId: '' }) };
	if (answers?.examiningInspector1 !== undefined) {
		updated.inspectorId = String(answers.examiningInspector1 ?? '').trim();
		updated.lastEdited = 'inspector';
	}
	if (answers?.examiningInspectorAppointmentDate !== undefined) {
		const answerDate = answers.examiningInspectorAppointmentDate;
		updated.appointedDate = answerDate ? new Date(String(answerDate)).toISOString() : undefined;
		updated.lastEdited = 'date';
	}
	return updated;
}

/**
 * The examining inspector questions store the value of the selected option (the Entra
 * user id when auth is enabled). Resolve it to the name that should be shown to the
 * user, falling back to the stored value.
 */
export async function resolveExaminingInspectorDisplayName(
	service: ManageService,
	req: Request,
	inspectorId: string | null | undefined
): Promise<string> {
	const value = String(inspectorId ?? '');
	const options: { value: string; text: string }[] = questions.examiningInspectorExam.options ?? [];
	const option = options.find((item) => item.value === value);
	if (option?.text) {
		return option.text;
	}
	if (!service.authDisabled) {
		try {
			const entraClient = service.getEntraClient(req.session as authSession.SessionWithAuth);
			const displayName = entraClient ? await entraClient.getUserDisplayName(value) : undefined;
			if (displayName) {
				return displayName;
			}
		} catch {
			/* empty */
		}
	}
	return value;
}

/**
 * Build the locals that case-overview.njk needs to render the "Inspectors" block on
 * the examination tab
 */
export async function buildExaminingInspectorTabLocals(
	service: ManageService,
	req: Request,
	reference: string,
	caseId: string
) {
	const { questionUrl } = getExaminingInspectorUrls(reference);
	const inspectors = [];
	for (const [index, inspector] of (await getExaminingInspectors(service.db, caseId)).entries()) {
		inspectors.push({
			number: index + 1,
			name: await resolveExaminingInspectorDisplayName(service, req, inspector.examiningInspector),
			appointedDate: inspector.appointmentDate ? formatDateToString(new Date(inspector.appointmentDate)) : '',
			removeLink: getExaminingInspectorRemoveUrl(reference, inspector.key)
		});
	}
	return { inspectorLink: questionUrl, inspectingInspectors: inspectors };
}

export function escapeHtml(value: string): string {
	return value
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#39;');
}

/**
 * Get the back link url for an examining inspector question
 * Return to either confirmation page (if user came from there)
 * else return to the examination tab.
 */
export function getExaminingInspectorBackUrl(reference: string, returnTo?: string): string {
	const urls = getExaminingInspectorUrls(reference);

	return returnTo === 'check' ? urls.checkUrl : urls.tabUrl;
}
