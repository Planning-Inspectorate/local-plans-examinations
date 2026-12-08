import type { Request } from 'express';
import type * as authSession from '@planning-inspectorate/core/auth';
import type { ManageService } from '#service';
import type { PrismaClient } from '@pins/local-plans-database/src/client/client.ts';
import { questions } from './questions.ts';
import { COMMON_CONSTS } from '../../classes/common-consts.ts';
import { formatDateToString } from '../../util/date.ts';

const questionsMap = questions as Record<string, any>;

export type QaInspectorRecord = {
	id: string;
	name: string;
	appointmentDate: Date | null;
	createdDate: Date;
};

export type QaInspectorReturnTo = 'overview' | 'check';

type QaInspectorDraft = {
	name: string;
	appointedDate?: string;
	lastEdited?: 'name' | 'date';
};

const SESSION_KEY = 'qaInspectorDrafts';

function getDrafts(req: Request): Record<string, QaInspectorDraft> | undefined {
	const session = req.session as unknown as Record<string, any> | undefined;
	return session?.[SESSION_KEY];
}

export function getQaInspectorDraft(req: Request, reference: string): QaInspectorDraft | undefined {
	return getDrafts(req)?.[reference];
}

export function setQaInspectorDraft(req: Request, reference: string, draft: QaInspectorDraft): void {
	const session = req.session as unknown as Record<string, any>;
	session[SESSION_KEY] = { ...session[SESSION_KEY], [reference]: draft };
}

export function clearQaInspectorDraft(req: Request, reference: string): void {
	const drafts = getDrafts(req);
	if (drafts) delete drafts[reference];
}

export function getQaInspectorUrls(reference: string) {
	const tabUrl = `/case/${encodeURIComponent(reference)}/examination`;
	const baseUrl = `${tabUrl}/${COMMON_CONSTS.QA_INSPECTOR_BASE_PATH}`;
	const section = COMMON_CONSTS.QA_INSPECTOR_SECTION;
	return {
		tabUrl,
		baseUrl,
		questionUrl: `${baseUrl}/${section}/${questionsMap.qaInspectorName.url}`,
		dateUrl: `${baseUrl}/${section}/${questionsMap.qaInspectorAppointmentDate.url}`,
		checkUrl: `${baseUrl}/check`,
		removeUrl: `${baseUrl}/remove`
	};
}

export function appendQaInspectorReturnTo(url: string, returnTo?: QaInspectorReturnTo): string {
	return returnTo ? `${url}?returnTo=${returnTo}` : url;
}

export function getQaInspectorReturnTo(value: unknown): QaInspectorReturnTo | undefined {
	return value === 'overview' || value === 'check' ? value : undefined;
}

/**
 * QA inspectors are stored as the selected option value (the Entra user id when auth is enabled).
 * Resolve that value to the display name used in confirmation pages and examination summaries.
 */
export async function resolveQaInspectorDisplayName(
	service: ManageService,
	req: Request,
	inspector: string
): Promise<string> {
	const options: { value: string; text: string }[] = questionsMap.qaInspectorName.options ?? [];
	const option = options.find((item) => item.value === inspector);
	if (option?.text) return option.text;
	if (!service.authDisabled) {
		try {
			const entraClient = service.getEntraClient(req.session as authSession.SessionWithAuth);
			const displayName = entraClient ? await entraClient.getUserDisplayName(inspector) : undefined;
			if (displayName) return displayName;
		} catch {
			/* empty */
		}
	}
	return inspector;
}

export async function getQaInspectors(db: PrismaClient, caseId: string): Promise<QaInspectorRecord[]> {
	const examinationInfo = await db.examinationInfo.findUnique({
		where: { caseId },
		select: { id: true, qaInspectors: true }
	});
	if (!examinationInfo) return [];
	return [...(examinationInfo.qaInspectors ?? [])].sort(
		(a, b) => new Date(a.createdDate).getTime() - new Date(b.createdDate).getTime() || a.id.localeCompare(b.id)
	);
}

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

export async function removeQaInspector(
	db: PrismaClient,
	caseId: string,
	inspectorId: string
): Promise<QaInspectorRecord | null> {
	const examinationInfo = await db.examinationInfo.findUnique({ where: { caseId }, select: { id: true } });
	if (!examinationInfo) return null;
	const inspector = await db.qaInspector.findFirst({
		where: { id: inspectorId, examinationInfoId: examinationInfo.id }
	});
	if (!inspector) return null;
	await db.qaInspector.delete({ where: { id: inspector.id } });
	return inspector;
}

export async function buildQaInspectorTabLocals(
	db: PrismaClient,
	reference: string,
	service?: ManageService,
	req?: Request,
	returnTo?: QaInspectorReturnTo,
	inspectorRecords?: QaInspectorRecord[]
) {
	const { questionUrl, removeUrl } = getQaInspectorUrls(reference);
	const caseRecord = inspectorRecords
		? undefined
		: await db.case.findUnique({ where: { reference }, select: { id: true } });
	const inspectors = inspectorRecords ?? (caseRecord ? await getQaInspectors(db, caseRecord.id) : []);
	const qaInspectors = await Promise.all(
		inspectors.map(async (inspector, index) => ({
			number: index + 1,
			name: service && req ? await resolveQaInspectorDisplayName(service, req, inspector.name) : inspector.name,
			appointedDate: inspector.appointmentDate
				? formatDateToString(new Date(inspector.appointmentDate))
				: 'Not provided',
			removeLink: appendQaInspectorReturnTo(`${removeUrl}/${encodeURIComponent(inspector.id)}`, returnTo)
		}))
	);
	return { qaInspectorLink: appendQaInspectorReturnTo(questionUrl, returnTo), qaInspectors };
}
