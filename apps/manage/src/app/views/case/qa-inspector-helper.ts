import type { Request } from 'express';
import { startOfDay } from '@planning-inspectorate/dynamic-forms';
import type { PrismaClient } from '@pins/local-plans-database/src/client/client.ts';
import { questions } from './questions.ts';
import { COMMON_CONSTS } from '../../classes/common-consts.ts';
import { formatDateToString } from '../../util/date.ts';

const questionsMap = questions as Record<string, any>;

/** A QA inspector saved on the examination of a case */
export type QaInspectorRecord = {
	id: string;
	name: string;
	appointmentDate: Date;
	createdDate: Date;
};

/** Key of the session object that holds QA inspector drafts */
const SESSION_KEY = 'qaInspectorDrafts';

function draftKey(reference: string) {
	return reference;
}

type QaInspectorDraft = {
	name: string;
	appointedDate?: string;
	/** which question was last saved, so the confirm page's Back link can go to the previous page */
	lastEdited?: 'name' | 'date';
};

function getDrafts(req: Request): Record<string, QaInspectorDraft> | undefined {
	const session = req.session as unknown as Record<string, any> | undefined;
	return session?.[SESSION_KEY];
}

export function getQaInspectorDraft(req: Request, reference: string): QaInspectorDraft | undefined {
	return getDrafts(req)?.[draftKey(reference)];
}

export function setQaInspectorDraft(req: Request, reference: string, draft: QaInspectorDraft) {
	const session = req.session as unknown as Record<string, any>;
	session[SESSION_KEY] = { ...session[SESSION_KEY], [draftKey(reference)]: draft };
}

export function clearQaInspectorDraft(req: Request, reference: string) {
	const drafts = getDrafts(req);
	if (drafts) {
		delete drafts[draftKey(reference)];
	}
}

/**
 * The answers the QA inspector journey questions read from, built from the session draft.
 * The appointment date falls back to today (UK time), so the Change page pre-populates
 * the fields with the same default the confirm page displays (LPBO-478 QA fix).
 */
export function qaInspectorDraftAnswers(draft: QaInspectorDraft | undefined): Record<string, unknown> {
	if (!draft) {
		return {};
	}
	return {
		qaInspectorName: draft.name ?? '',
		qaInspectorAppointmentDate: draft.appointedDate ?? startOfDay().toISOString()
	};
}

/**
 * Merges a journey question save into the session draft, normalising the appointment
 * date to ISO. ISO keeps the date parseable so the date question rehydrates its
 * day/month/year inputs when the user returns via the Confirm page's Change link.
 */
export function updateQaInspectorDraft(
	draft: QaInspectorDraft | undefined,
	answers: Record<string, unknown>
): QaInspectorDraft {
	const updated = { ...(draft ?? { name: '' }) };
	if (answers?.qaInspectorName !== undefined) {
		updated.name = String(answers.qaInspectorName).trim();
		updated.lastEdited = 'name';
	}
	if (answers?.qaInspectorAppointmentDate !== undefined) {
		const answerDate = answers.qaInspectorAppointmentDate;
		updated.appointedDate = answerDate ? new Date(String(answerDate)).toISOString() : undefined;
		updated.lastEdited = 'date';
	}
	return updated;
}

/**
 * The QA inspector question is a select, so the draft holds the value of the selected option
 * (the Entra user id when auth is enabled). Resolve it to the name shown to the user and saved
 * on the QaInspector row, falling back to the stored value when it is not one of the options.
 */
export function resolveQaInspectorDisplayName(value: string): string {
	const options: { value: string; text: string }[] = questionsMap.qaInspectorName.options ?? [];
	const option = options.find((item) => item.value === value);
	return option?.text || value;
}

/** Build the urls for the add / remove QA inspector pages of a case's examination */
export function getQaInspectorUrls(reference: string) {
	const tabUrl = `/case/${encodeURIComponent(reference)}/examination`;
	const baseUrl = `${tabUrl}/${COMMON_CONSTS.QA_INSPECTOR_BASE_PATH}`;
	return {
		tabUrl,
		baseUrl,
		questionUrl: `${baseUrl}/${COMMON_CONSTS.QA_INSPECTOR_SECTION}/${questionsMap.qaInspectorName.url}`,
		dateUrl: `${baseUrl}/${COMMON_CONSTS.QA_INSPECTOR_SECTION}/${questionsMap.qaInspectorAppointmentDate.url}`,
		checkUrl: `${baseUrl}/check`,
		removeUrl: `${baseUrl}/remove`
	};
}

/** The QA inspectors of a case's examination, in the order they are numbered on the tab */
export async function getQaInspectors(db: PrismaClient, caseId: string): Promise<QaInspectorRecord[]> {
	const examinationInfo = await db.examinationInfo.findUnique({
		where: { caseId },
		select: { id: true, qaInspectors: true }
	});
	if (!examinationInfo) {
		return [];
	}
	return [...(examinationInfo.qaInspectors ?? [])].sort(
		(a, b) => new Date(a.createdDate).getTime() - new Date(b.createdDate).getTime() || a.id.localeCompare(b.id)
	);
}

/**
 * Add a QA inspector to a case's examination, creating the examination row if the case does not have one yet
 */
export async function addQaInspector(
	db: PrismaClient,
	caseId: string,
	details: { name: string; appointmentDate: Date }
): Promise<void> {
	const examinationInfo = await db.examinationInfo.upsert({
		where: { caseId },
		update: {},
		create: { caseId }
	});
	await db.qaInspector.create({
		data: { examinationInfoId: examinationInfo.id, name: details.name, appointmentDate: details.appointmentDate }
	});
}

/**
 * Remove one QA inspector from a case's examination.
 * Returns the inspector that was removed, or null if there is no inspector with the given id.
 */
export async function removeQaInspector(
	db: PrismaClient,
	caseId: string,
	inspectorId: string
): Promise<QaInspectorRecord | null> {
	const examinationInfo = await db.examinationInfo.findUnique({
		where: { caseId },
		select: { id: true }
	});
	if (!examinationInfo) {
		return null;
	}
	const inspector = await db.qaInspector.findFirst({
		where: { id: inspectorId, examinationInfoId: examinationInfo.id }
	});
	if (!inspector) {
		return null;
	}
	await db.qaInspector.delete({ where: { id: inspector.id } });
	return inspector;
}

/**
 * Build the locals that case-overview.njk needs to render the QA inspector block on the examination tab
 */
export async function buildQaInspectorTabLocals(db: PrismaClient, reference: string) {
	const { questionUrl, removeUrl } = getQaInspectorUrls(reference);
	const inspectors = await getQaInspectors(db, (await resolveCaseId(db, reference)) ?? '');
	const qaInspectors = inspectors.map((inspector, index) => ({
		number: index + 1,
		name: inspector.name,
		appointedDate: formatDateToString(new Date(inspector.appointmentDate)),
		removeLink: `${removeUrl}/${encodeURIComponent(inspector.id)}`
	}));
	return { qaInspectorLink: questionUrl, qaInspectors };
}

async function resolveCaseId(db: PrismaClient, reference: string): Promise<string | undefined> {
	const caseRecord = await db.case.findUnique({ where: { reference }, select: { id: true } });
	return caseRecord?.id;
}
