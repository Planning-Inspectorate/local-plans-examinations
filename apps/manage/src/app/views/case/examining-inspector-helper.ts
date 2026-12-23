import type { NextFunction, Request, Response } from 'express';
import { body, validationResult } from 'express-validator';
import type * as authSession from '@planning-inspectorate/core/auth';
import type { ManageService } from '#service';
import type { PrismaClient } from '@pins/local-plans-database/src/client/client.ts';
import { questions as caseQuestions } from './questions.ts';
import { formatDateToString } from '../../util/date.ts';
import { COMMON_CONSTS } from '../../classes/common-consts.ts';
import { EXAMINING_INSPECTOR_FIELDS } from '../../classes/case-field-mappings.ts';

const questions = caseQuestions as Record<string, any>;

export type ExaminingInspectorRecord = {
	id: string;
	examiningInspector: string;
	appointmentDate: Date;
	createdDate: Date;
};

export type ExaminingInspectorEntry = {
	key: string;
	examiningInspector: string;
	appointmentDate: Date | null;
};

export type ExaminingInspectorDb = Pick<PrismaClient, 'examinationInfo' | 'examiningInspector'>;

export async function findInfo(db: ExaminingInspectorDb, caseId: string) {
	return db.examinationInfo.findUnique({
		where: { caseId },
		select: { id: true }
	});
}

/**
 * List the examining inspectors of a case in the order they are numbered on the
 * examination tab in the order they were appointed.
 */
export function toExaminingInspectors(
	records: ExaminingInspectorRecord[] | null | undefined
): ExaminingInspectorEntry[] {
	return [...(records ?? [])].map((inspector) => ({
		key: inspector.id,
		examiningInspector: inspector.examiningInspector,
		appointmentDate: inspector.appointmentDate
	}));
}

/** Get the examining inspectors of a case */
export async function getExaminingInspectors(
	db: ExaminingInspectorDb,
	caseId: string
): Promise<ExaminingInspectorEntry[]> {
	const info = await findInfo(db, caseId);

	if (info) {
		const records = await db.examiningInspector.findMany({
			where: { examinationInfoId: info.id },
			orderBy: [{ createdDate: 'asc' }, { id: 'asc' }]
		});

		return toExaminingInspectors(records);
	}
	return [];
}

/** Add an examining inspector, keeping any inspectors already appointed */
export async function addExaminingInspector(
	db: ExaminingInspectorDb,
	caseId: string,
	details: { examiningInspector: string; appointmentDate: Date }
): Promise<void> {
	const info = await findInfo(db, caseId);

	if (!info) {
		throw new Error(`Examination information not found`);
	}

	await db.examiningInspector.create({
		data: {
			examinationInfoId: info.id,
			...details
		}
	});
}

export async function removeExaminingInspector(
	db: ExaminingInspectorDb,
	caseId: string,
	key: string
): Promise<ExaminingInspectorEntry | null> {
	const info = await findInfo(db, caseId);

	if (!info) {
		return null;
	}

	const inspector = await db.examiningInspector.findFirst({
		where: {
			id: key,
			examinationInfoId: info.id
		}
	});

	if (!inspector) {
		return null;
	}

	await db.examiningInspector.delete({
		where: { id: inspector.id }
	});

	return {
		key: inspector.id,
		examiningInspector: inspector.examiningInspector,
		appointmentDate: inspector.appointmentDate
	};
}

/**
 * Update the appointment date of an appointed inspector, leaving the row (and its
 * position in the appointment order) unchanged. Returns the removed inspector when
 * no update was possible.
 */
export async function updateExaminingInspectorAppointmentDate(
	db: ExaminingInspectorDb,
	caseId: string,
	key: string,
	appointmentDate: Date
): Promise<ExaminingInspectorEntry | null> {
	const info = await findInfo(db, caseId);

	if (!info) {
		return null;
	}

	const existing = await db.examiningInspector.findFirst({
		where: {
			id: key,
			examinationInfoId: info.id
		}
	});

	if (!existing) {
		return null;
	}

	const updated = await db.examiningInspector.update({
		where: { id: existing.id },
		data: { appointmentDate }
	});

	return {
		key: updated.id,
		examiningInspector: updated.examiningInspector,
		appointmentDate: updated.appointmentDate
	};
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
		removeUrl: `${baseUrl}/remove`,
		editDateUrl: `${baseUrl}/edit-date`
	};
}

/** Build the url of the "Remove examining inspector?" page for one appointed inspector */
export function getExaminingInspectorRemoveUrl(reference: string, key: string) {
	return `${getExaminingInspectorUrls(reference).removeUrl}/${encodeURIComponent(key)}`;
}

/** Build the url of the "When was the inspector appointed?" edit page for one appointed inspector */
export function getExaminingInspectorEditDateUrl(reference: string, key: string) {
	return `${getExaminingInspectorUrls(reference).editDateUrl}/${encodeURIComponent(key)}`;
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
		// until the user has explicitly chosen a date, the date question is pre-populated
		// with the automatic appointment date (today), matching what the confirm page shows
		examiningInspectorAppointmentDate: draft.appointedDate ?? new Date()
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
			removeLink: getExaminingInspectorRemoveUrl(reference, inspector.key),
			appointmentDateEditLink: getExaminingInspectorEditDateUrl(reference, inspector.key)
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

/**
 * LP-1018: the Examining Inspector 1-3 slot answers are stored in the ExaminingInspector
 * table, mapped to the appointments in order of appointment. Answers that are unchanged
 * (or for slots that do not exist) are ignored, so the save only touches the slots the
 * user actually edited. Returns whether anything changed.
 */
export async function saveExaminingInspectorSlots(
	tx: ExaminingInspectorDb,
	caseId: string,
	slotAnswers: Partial<Record<'examiningInspector1' | 'examiningInspector2' | 'examiningInspector3', string>>
): Promise<boolean> {
	const info = await findInfo(tx, caseId);

	if (!info) {
		return false;
	}

	const existing = await tx.examiningInspector.findMany({
		where: { examinationInfoId: info.id },
		orderBy: [{ createdDate: 'asc' }, { id: 'asc' }]
	});

	let changed = false;

	for (const [index, field] of EXAMINING_INSPECTOR_FIELDS.entries()) {
		if (slotAnswers[field] === undefined) continue;

		const name = slotAnswers[field]?.trim() ?? '';
		const current = existing[index];

		if (!name) {
			if (current) {
				await tx.examiningInspector.delete({ where: { id: current.id } });
				changed = true;
			}
			continue;
		}

		if (current) {
			if (current.examiningInspector !== name) {
				await tx.examiningInspector.update({
					where: { id: current.id },
					data: {
						examiningInspector: name,
						appointmentDate: new Date()
					}
				});
				changed = true;
			}
		} else {
			await tx.examiningInspector.create({
				data: {
					examinationInfoId: info.id,
					examiningInspector: name,
					appointmentDate: new Date()
				}
			});
			changed = true;
		}
	}

	return changed;
}
