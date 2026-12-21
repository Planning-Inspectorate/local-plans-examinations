import type { Request } from 'express';
import type * as authSession from '@planning-inspectorate/core/auth';
import type { ManageService } from '#service';
import type { PrismaClient } from '@pins/local-plans-database/src/client/client.ts';
import { formatDateToString } from '../../util/date.ts';
import { questions } from './questions.ts';
import { COMMON_CONSTS } from '../../classes/common-consts.ts';

export type QaInspectorRecord = {
	id: string;
	name: string;
	appointmentDate: Date;
	createdDate: Date;
};

export type QaInspectorOverviewRow = {
	number: number;
	name: string;
	actionText: 'Add' | 'Change';
	link: string;
};

export type QaInspectorOverview = QaInspectorOverviewRow[];

type QaInspectorDb = Pick<PrismaClient, 'examinationInfo' | 'qaInspector'>;

const QA_INSPECTOR_SELECT = {
	id: true,
	name: true,
	appointmentDate: true,
	createdDate: true
} as const;

export function getQaInspectorUrls(reference: string) {
	const tabUrl = `/case/${encodeURIComponent(reference)}/examination`;
	const baseUrl = `${tabUrl}/${COMMON_CONSTS.QA_INSPECTOR_BASE_PATH}`;
	return {
		tabUrl,
		baseUrl,
		questionUrl: `${baseUrl}/${COMMON_CONSTS.QA_INSPECTOR_SECTION}/${questions.qaInspectorName.url}`,
		appointmentDateUrl: `${baseUrl}/${COMMON_CONSTS.QA_INSPECTOR_SECTION}/${questions.qaInspectorAppointmentDate.url}`,
		checkUrl: `${baseUrl}/check`,
		removeUrl: `${baseUrl}/remove`
	};
}

export function getQaInspectorRemoveUrl(reference: string, id: string) {
	return `${getQaInspectorUrls(reference).removeUrl}/${encodeURIComponent(id)}`;
}

function sortQaInspectors(records: QaInspectorRecord[]): QaInspectorRecord[] {
	return [...records].sort(
		(a, b) => new Date(a.createdDate).getTime() - new Date(b.createdDate).getTime() || a.id.localeCompare(b.id)
	);
}

export async function getQaInspectors(db: QaInspectorDb, caseId: string): Promise<QaInspectorRecord[]> {
	const examinationInfo = await db.examinationInfo.findUnique({
		where: { caseId },
		select: { qaInspectors: { select: QA_INSPECTOR_SELECT } }
	});

	return sortQaInspectors(examinationInfo?.qaInspectors ?? []);
}

export async function buildQaInspectorOverview(
	service: ManageService,
	req: Request,
	reference: string,
	records: QaInspectorRecord[]
): Promise<QaInspectorOverview> {
	const sortedInspectors = sortQaInspectors(records);
	const urls = getQaInspectorUrls(reference);
	const rows: QaInspectorOverviewRow[] = await Promise.all(
		sortedInspectors.map(async (inspector, index) => {
			const query = new URLSearchParams({
				mode: 'change',
				inspectorId: inspector.id,
				returnTo: 'overview'
			});
			return {
				number: index + 1,
				name: await resolveQaInspectorDisplayName(service, req, inspector.name),
				actionText: 'Change' as const,
				link: `${urls.questionUrl}?${query.toString()}`
			};
		})
	);

	rows.push({
		number: sortedInspectors.length + 1,
		name: 'Not started',
		actionText: 'Add',
		link: `${urls.questionUrl}?returnTo=overview`
	});
	return rows;
}

export async function updateQaInspector(
	db: QaInspectorDb,
	caseId: string,
	id: string,
	details: Pick<QaInspectorRecord, 'name' | 'appointmentDate'>
): Promise<QaInspectorRecord | null> {
	const inspector = await db.qaInspector.findFirst({
		where: { id, examinationInfo: { caseId } },
		select: QA_INSPECTOR_SELECT
	});
	if (!inspector) return null;

	return db.qaInspector.update({
		where: { id },
		data: details,
		select: QA_INSPECTOR_SELECT
	});
}

export async function addQaInspector(
	db: QaInspectorDb,
	caseId: string,
	details: Pick<QaInspectorRecord, 'name' | 'appointmentDate'>
): Promise<QaInspectorRecord> {
	const examinationInfo = await db.examinationInfo.findUnique({ where: { caseId }, select: { id: true } });
	if (!examinationInfo) {
		throw new Error(`Could not find examination information for case '${caseId}'`);
	}

	return db.qaInspector.create({
		data: {
			examinationInfoId: examinationInfo.id,
			...details
		},
		select: QA_INSPECTOR_SELECT
	});
}

export async function removeQaInspector(
	db: QaInspectorDb,
	caseId: string,
	id: string
): Promise<QaInspectorRecord | null> {
	const inspector = await db.qaInspector.findFirst({
		where: { id, examinationInfo: { caseId } },
		select: QA_INSPECTOR_SELECT
	});
	if (!inspector) return null;

	await db.qaInspector.delete({ where: { id } });
	return inspector;
}

/**
 * The database stores the selected inspector value. Resolve it to the display name used in the UI.
 */
export async function resolveQaInspectorDisplayName(
	service: ManageService,
	req: Request,
	inspector: string
): Promise<string> {
	const options: { value: string; text: string }[] = questions.qaInspectorName.options ?? [];
	const option = options.find((item) => item.value === inspector);
	if (option?.text) return option.text;

	if (!service.authDisabled) {
		try {
			const entraClient = service.getEntraClient(req.session as authSession.SessionWithAuth);
			const displayName = entraClient ? await entraClient.getUserDisplayName(inspector) : undefined;
			if (displayName) return displayName;
		} catch {
			// Fall back to the stored value if the directory is unavailable.
		}
	}

	return inspector;
}

export async function buildQaInspectorTabLocals(
	service: ManageService,
	req: Request,
	reference: string,
	records: QaInspectorRecord[]
) {
	const urls = getQaInspectorUrls(reference);
	const qaInspectors = [];
	for (const [index, inspector] of records.entries()) {
		qaInspectors.push({
			number: index + 1,
			name: await resolveQaInspectorDisplayName(service, req, inspector.name),
			appointedDate: inspector.appointmentDate
				? formatDateToString(new Date(inspector.appointmentDate))
				: 'Not provided',
			removeLink: getQaInspectorRemoveUrl(reference, inspector.id)
		});
	}

	return { qaInspectorLink: urls.questionUrl, qaInspectors };
}
