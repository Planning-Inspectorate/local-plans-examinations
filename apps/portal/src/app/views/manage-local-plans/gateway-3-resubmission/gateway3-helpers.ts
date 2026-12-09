import type { CaseDocument, ResubmissionRequest, SubmissionRow } from './controller.ts';
import { DOCUMENT_SET_ID, GATEWAY_3_DECISION_ID } from '@pins/local-plans-database/src/seed/static-data/ids/index.ts';
import { STATUS, StatusTag } from '../../../types.ts';
import type { UploadedFile } from '@pins/local-plans-lib/storage/index.ts';
import type { Response } from 'express';

export function getRoutePlanReference(req: ResubmissionRequest): string | undefined {
	const planReference = Array.isArray(req.params.planReference)
		? req.params.planReference[0]
		: req.params.planReference;
	return planReference || undefined;
}

export function formatDisplayDate(date: Date | null | undefined) {
	if (!date) {
		return undefined;
	}
	return date.toLocaleDateString('en-GB', {
		day: 'numeric',
		month: 'long',
		year: 'numeric'
	});
}

export function renderNotFound(res: Response) {
	return res.status(404).render('views/layouts/error', {
		pageTitle: 'Page not found',
		messages: [
			'If you typed the web address, check it is correct.',
			'If you pasted the web address, check you copied the entire address.'
		]
	});
}

export function fileUploaderSessionKey(req: ResubmissionRequest) {
	const submissionNumber = getSubmissionNumber(req);
	return `${req.params.planReference}:resubmissionDocuments:${submissionNumber}`;
}

export function getUploadedDocuments(req: ResubmissionRequest): UploadedFile[] {
	const request = req as ResubmissionRequest;
	const sessionKey = fileUploaderSessionKey(req);
	return request.session.fileUploader?.[sessionKey]?.uploadedFiles ?? [];
}

/**
 * Derives the current submission number from the case's Gateway 3 submissions.
 * The submissions are sorted via sortGateway3Submissions so the pending
 * (null completionDate) placeholder is always last.
 */
export function getSubmissionNumber(req: ResubmissionRequest): number {
	const request = req as ResubmissionRequest;
	const gateway3Info = request.currentCase?.gateway3Info as Record<string, unknown> | undefined;
	const submissions = (gateway3Info?.submissions ?? []) as unknown[];
	return submissions.length;
}

/**
 * Returns the document set folder name for the current submission.
 * Each submission uses its own indexed folder: `gateway-3-document-{N}`.
 */
export function getResubmissionDocumentSetFolderName(req: ResubmissionRequest): string {
	const submissionNumber = getSubmissionNumber(req);
	return `gateway-3-document-${submissionNumber}`;
}

/** Sorted Gateway 3 submissions for the loaded case (placeholder row, if any, is last). */
export function getSubmissions(req: ResubmissionRequest): SubmissionRow[] {
	const request = req as ResubmissionRequest;
	return request.currentCase?.gateway3Info?.submissions ?? [];
}

export function isSubmitted(submission: SubmissionRow | undefined): boolean {
	return Boolean(submission?.submittedDate || submission?.completionDate);
}

export function hasDecision(submission: SubmissionRow | undefined): boolean {
	return Boolean(submission?.completionDate && submission.decision);
}

/**
 * True while the LPA can still edit and submit a resubmission.
 * The BO may pre-create an empty submission after issuing a resubmission decision.
 * Allow access when the latest completed (or only) submission has the resubmission decision
 * AND the LPA has not already submitted (submittedDate is still null).
 */
export function isResubmissionOpen(submissions: SubmissionRow[]): boolean {
	const latestSubmission = submissions.at(-1);
	return (
		latestSubmission?.decision === GATEWAY_3_DECISION_ID.RESUBMISSION_REQUIRED ||
		(submissions.length > 1 &&
			!latestSubmission?.completionDate &&
			!latestSubmission?.submittedDate &&
			!latestSubmission?.decision &&
			submissions.at(-2)?.decision === GATEWAY_3_DECISION_ID.RESUBMISSION_REQUIRED)
	);
}

/** True once a resubmission (submission 2+) has been sent: under review or complete. */
export function hasSubmittedResubmission(submissions: SubmissionRow[]): boolean {
	return submissions.length > 1 && isSubmitted(submissions.at(-1)) && !isResubmissionOpen(submissions);
}

export function isGateway3Complete(submissions: SubmissionRow[]): boolean {
	const latest = submissions.at(-1);
	return Boolean(latest?.completionDate && latest.decision === GATEWAY_3_DECISION_ID.PROCEED_TO_EXAMINATION);
}

export function getGateway3StatusTag(submissions: SubmissionRow[]) {
	if (isResubmissionOpen(submissions)) {
		return StatusTag[STATUS.ResubmissionRequired];
	}
	if (isGateway3Complete(submissions)) {
		return StatusTag[STATUS.Completed];
	}
	return StatusTag[STATUS.UnderReview];
}

/** All documents in the `g3-document-{N}` set (BO report and LPA uploads share this set). */
export function getGateway3SetDocuments(documents: CaseDocument[], submissionNumber: number): CaseDocument[] {
	const setId = DOCUMENT_SET_ID[`G3_DOCUMENT_${submissionNumber}`];
	return setId ? documents.filter((d) => d.documentSetId === setId) : [];
}

/**
 * BO report for submission N: the active documents in set N.
 * Only valid once submission N has a decision — before that the active
 * documents in the set are the LPA's own uploads.
 */
export function getReportDocuments(documents: CaseDocument[], submissionNumber: number): CaseDocument[] {
	return getGateway3SetDocuments(documents, submissionNumber).filter((d) => !d.isDeleted);
}

/**
 * LPA uploads for resubmission N (N >= 2). Saving the BO report into the set
 * soft-deletes the LPA uploads, so once any soft-deleted documents exist they
 * are the LPA files; until then every document in the set is an LPA upload.
 */
export function getLpaResubmissionDocuments(documents: CaseDocument[], submissionNumber: number): CaseDocument[] {
	const allDocs = getGateway3SetDocuments(documents, submissionNumber);
	const softDeletedDocs = allDocs.filter((d) => d.isDeleted);
	return softDeletedDocs.length > 0 ? softDeletedDocs : allDocs;
}

/**
 * Date a BO report was issued: the submission's completionDate, which the BO
 * sets when it issues the decision. Falls back to the report upload date only
 * when no completionDate has been recorded.
 */
export function getReportIssuedDate(
	submission: { completionDate: Date | null } | undefined,
	reportDoc: CaseDocument | undefined
): Date | null | undefined {
	return submission?.completionDate ?? reportDoc?.latestDocumentVersion?.dateCreated;
}
