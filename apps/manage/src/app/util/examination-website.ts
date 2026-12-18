import type { PrismaClient } from '@pins/local-plans-database/src/client/client.ts';
import { EXAMINATION_STATUS_ID } from '@pins/local-plans-database/src/seed/static-data/ids/index.ts';
import { compareGateway3Submissions } from '#util/util.ts';

type ExaminationWebsiteSources = {
	/**
	 * ExaminationInfo row: `examinationWebsiteUrl` is saved by the Portal examination journey as soon as the LPA answers
	 * the question, before the declaration; `examinationWebsite` is saved by Manage. `status` tells us whether the LPA
	 * has submitted the examination yet.
	 */
	examinationInfo?: {
		examinationWebsite?: string | null;
		examinationWebsiteUrl?: string | null;
		status?: string | null;
	} | null;
	/**
	 * Gateway3Info row: `examinationWebsiteUrl` is saved by the Portal Gateway 3 journey as soon as the LPA answers the
	 * question, before the declaration, including while a resubmission is being prepared. The latest of `submissions`
	 * tells us whether the LPA has submitted it yet.
	 */
	gateway3Info?: {
		actualDate?: Date | null;
		examinationWebsiteUrl?: string | null;
		submissions?: Gateway3SubmissionDates[] | null;
	} | null;
};

/** Statuses in which the LPA is still completing the Portal examination journey (matches the Portal's editable statuses) */
const UNSUBMITTED_EXAMINATION_STATUSES = new Set<string>([
	EXAMINATION_STATUS_ID.READY_TO_START,
	EXAMINATION_STATUS_ID.IN_PROGRESS,
	EXAMINATION_STATUS_ID.CANNOT_START_YET
]);

function isExaminationSubmitted(status: string | null | undefined): boolean {
	return !status || !UNSUBMITTED_EXAMINATION_STATUSES.has(status);
}

type Gateway3SubmissionDates = { submittedDate?: Date | null; completionDate?: Date | null };

/**
 * Whether the LPA has submitted the current Gateway 3 submission. Only the latest submission counts: after a
 * "resubmission required" decision Manage adds a blank submission, and the LPA can change the website in the Portal
 * before submitting it again. Submissions made before `submittedDate` existed only have a `completionDate`, set when
 * the decision is recorded.
 */
function isGateway3Submitted(submissions: Gateway3SubmissionDates[] | null | undefined): boolean {
	const latestSubmission = (submissions ?? []).toSorted(compareGateway3Submissions).at(-1);
	return Boolean(latestSubmission?.submittedDate || latestSubmission?.completionDate);
}

type ExaminationWebsiteDatabase = Pick<PrismaClient, 'examinationInfo' | 'gateway3Info'>;

export function resolveExaminationWebsite({ examinationInfo, gateway3Info }: ExaminationWebsiteSources): string | null {
	const candidates = [
		isExaminationSubmitted(examinationInfo?.status) ? examinationInfo?.examinationWebsiteUrl : null,
		isGateway3Submitted(gateway3Info?.submissions) ? gateway3Info?.examinationWebsiteUrl : null,
		examinationInfo?.examinationWebsite
	];
	for (const candidate of candidates) {
		if (typeof candidate === 'string' && candidate.trim().length > 0) {
			return candidate.trim();
		}
	}
	return null;
}

export async function syncPortalExaminationWebsite(
	db: ExaminationWebsiteDatabase,
	caseId: string,
	website: string | undefined
) {
	if (typeof website !== 'string' || website.trim().length === 0) {
		return;
	}
	const examinationWebsiteUrl = website.trim();
	const submittedInPortal = { caseId, examinationWebsiteUrl: { not: null } };
	await db.examinationInfo.updateMany({ where: submittedInPortal, data: { examinationWebsiteUrl } });
	await db.gateway3Info.updateMany({ where: submittedInPortal, data: { examinationWebsiteUrl } });
}
