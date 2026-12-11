import { JourneyResponse } from '@planning-inspectorate/dynamic-forms';
import { OverviewPageLoadHandler, type PageLoadContext } from './overview-page-load-handler.ts';
import { COMMON_CONSTS } from '../../../classes/common-consts.ts';
import { addUploadedDocumentDetailsToAnswers } from './overview-page-helper.ts';
import { getParam } from '../controller.ts';
import type { PrismaClient } from '@pins/local-plans-database/src/client/client.ts';
import {
	DOCUMENT_LABELS,
	PROCEDURAL_DOCUMENTS_SET,
	CONSULTATION_DOCUMENTS_SET,
	PLAN_CONTENT_EVIDENCE_BACKGROUND_DOCUMENTS_SET,
	REQUIRED_DOCUMENT_SETS
} from '@pins/local-plans-database/src/seed/static-data/ids/document-set.ts';
import { consumeAlertsFromSession } from '../../../util/alert.ts';
import { buildAssessorTabLocals } from '../assessor-helper.ts';
import { resolveExaminationWebsite } from '../../../util/examination-website.ts';
import { sortGateway3Submissions } from '#util/util.ts';

const { RESUBMISSION_DOCUMENTS_FIELD, RESUBMISSION_DOCUMENTS_LABEL } = COMMON_CONSTS;
const RESUBMISSION_DOCUMENT_SET_PREFIX = 'g3-document-';

type Gateway3Answers = {
	id: string;
	caseId: string;
	expectedSubmissionForExaminationDate?: Date | null;
	submissionForExaminationDate?: Date | null;
	examiningInspector1?: string | null;
	examiningInspector2?: string | null;
	examiningInspector3?: string | null;
	examiningInspectorAppointmentDate?: Date | null;
	examinationWebsite?: string | null;
	submissions?: {
		id: string;
		decision: string | null;
		completionDate: Date | null;
		submittedDate?: Date | null;
		gateway3InfoId: string | null;
	}[];
};

export type Gateway3DocumentFile = {
	guid: string;
	fileName: string;
};

export type CompiledGateway3Answers = Gateway3Answers & {
	proceduralData: {
		[key: string]: string;
	};
	consultationData: {
		[key: string]: string;
	};
	planContentData: {
		[key: string]: string;
	};
	documentFiles: {
		[key: string]: Gateway3DocumentFile[];
	};
	resubmissionDocumentFiles: {
		[submissionNumber: number]: Gateway3DocumentFile[];
	};
	gateway3ReportFileGuids: {
		[submissionNumber: number]: string[];
	};
};

/**
 * Compiles data for Gateway3 by retrieving and organizing relevant document information
 * for a specified case. It fetches documents from the database, groups them by their
 * document set IDs, and maps them to their corresponding fields based on predefined
 * required and optional document sets.
 *
 * @param {PrismaClient} db - The database client used to fetch document data.
 * @param {Gateway3Answers} currentData - The existing Gateway3 data that will be supplemented
 * with compiled document information.
 * @returns {Promise<CompiledGateway3Answers>} A promise that resolves to the compiled
 * Gateway3 data including document information grouped by page section, plus the individual
 * files for each field so they can be downloaded.
 */
export const compileGateway3Data = async (
	db: PrismaClient,
	currentData: Gateway3Answers
): Promise<CompiledGateway3Answers> => {
	const documents = await db.document.findMany({
		where: {
			caseId: currentData.caseId,
			isDeleted: false,
			isTemp: false,
			documentSetId: {
				in: [
					...Object.values(PROCEDURAL_DOCUMENTS_SET),
					...Object.values(CONSULTATION_DOCUMENTS_SET),
					...Object.values(PLAN_CONTENT_EVIDENCE_BACKGROUND_DOCUMENTS_SET)
				]
			}
		},
		include: { latestDocumentVersion: true }
	});

	const resubmissionDocuments = await db.document.findMany({
		where: {
			caseId: currentData.caseId,
			isTemp: false,
			documentSetId: { startsWith: RESUBMISSION_DOCUMENT_SET_PREFIX }
		},
		include: { latestDocumentVersion: true },
		orderBy: { createdAt: 'asc' }
	});

	const gateway3Info = await db.gateway3Info.findUnique({
		where: { caseId: currentData.caseId },
		select: {
			examinationWebsiteUrl: true,
			submissions: { select: { submittedDate: true, completionDate: true } }
		}
	});
	const examinationInfo = await db.examinationInfo.findUnique({
		where: { caseId: currentData.caseId },
		select: { examinationWebsite: true, examinationWebsiteUrl: true, status: true }
	});

	const documentsBySetId = new Map<string, typeof documents>();
	for (const document of documents) {
		const group = documentsBySetId.get(document.documentSetId) ?? [];
		group.push(document);
		documentsBySetId.set(document.documentSetId, group);
	}

	const fileNameFor = (document: (typeof documents)[number]) =>
		document.latestDocumentVersion?.originalFilename ?? document.name;

	const documentsForFields = (sets: Record<string, string>) =>
		Object.fromEntries(
			Object.entries(sets).map(([field, setId]) => [
				field,
				(documentsBySetId.get(setId) ?? []).map(fileNameFor).join(', ')
			])
		);

	const filesForFields = (sets: Record<string, string>) =>
		Object.fromEntries(
			Object.entries(sets).map(([field, setId]) => [
				field,
				(documentsBySetId.get(setId) ?? []).map((document) => ({
					guid: document.guid,
					fileName: fileNameFor(document)
				}))
			])
		);

	const resubmissionDocumentFiles: CompiledGateway3Answers['resubmissionDocumentFiles'] = {};
	const gateway3ReportFileGuids: CompiledGateway3Answers['gateway3ReportFileGuids'] = {};
	const resubmissionDocumentsBySetId = new Map<string, typeof resubmissionDocuments>();

	for (const document of resubmissionDocuments) {
		const group = resubmissionDocumentsBySetId.get(document.documentSetId) ?? [];
		group.push(document);
		resubmissionDocumentsBySetId.set(document.documentSetId, group);
	}

	const sortedSubmissions = sortGateway3Submissions(currentData.submissions ?? []);
	for (const [setId, setDocuments] of resubmissionDocumentsBySetId) {
		const submissionNumber = Number(setId.slice(RESUBMISSION_DOCUMENT_SET_PREFIX.length));
		if (!Number.isInteger(submissionNumber) || submissionNumber < 1) continue;

		const submission = sortedSubmissions[submissionNumber - 1];
		const deletedDocuments = setDocuments.filter((document) => document.isDeleted);
		const reportDocuments = submission?.completionDate ? setDocuments.filter((document) => !document.isDeleted) : [];
		if (reportDocuments.length > 0) {
			gateway3ReportFileGuids[submissionNumber] = reportDocuments.map((document) => document.guid);
		}

		if (submissionNumber === 1) continue;
		const lpaDocuments = submission?.completionDate ? deletedDocuments : setDocuments;
		resubmissionDocumentFiles[submissionNumber] = lpaDocuments.map((document) => ({
			guid: document.guid,
			fileName: fileNameFor(document)
		}));
	}

	const data = {
		resubmissionDocumentFiles,
		gateway3ReportFileGuids,
		proceduralData: documentsForFields(PROCEDURAL_DOCUMENTS_SET),
		consultationData: documentsForFields(CONSULTATION_DOCUMENTS_SET),
		planContentData: documentsForFields(PLAN_CONTENT_EVIDENCE_BACKGROUND_DOCUMENTS_SET),
		documentFiles: filesForFields({
			...PROCEDURAL_DOCUMENTS_SET,
			...CONSULTATION_DOCUMENTS_SET,
			...PLAN_CONTENT_EVIDENCE_BACKGROUND_DOCUMENTS_SET
		}),
		// Same address as the Overview and Examination tabs: read from where the Portal submitted it
		examinationWebsite: resolveExaminationWebsite({ examinationInfo, gateway3Info })
	};

	return { ...data, ...currentData };
};

export const getMissingRequiredDocuments = (answers: CompiledGateway3Answers, submissionNumber = 1) =>
	submissionNumber > 1
		? (answers.resubmissionDocumentFiles?.[submissionNumber]?.length ?? 0) > 0
			? []
			: [RESUBMISSION_DOCUMENTS_FIELD]
		: (Object.keys(REQUIRED_DOCUMENT_SETS) as Array<keyof typeof REQUIRED_DOCUMENT_SETS>).filter(
				(field) => !answers.proceduralData[field] && !answers.consultationData[field] && !answers.planContentData[field]
			);

const toDocumentId = (field: string) =>
	`document-${(field === RESUBMISSION_DOCUMENTS_FIELD
		? RESUBMISSION_DOCUMENTS_LABEL
		: (DOCUMENT_LABELS[field] ?? field)
	)
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')}`;

const toErrorText = (field: string) => {
	if (field === RESUBMISSION_DOCUMENTS_FIELD) return `${RESUBMISSION_DOCUMENTS_LABEL} are required.`;
	const label = DOCUMENT_LABELS[field] ?? field;
	return `${label.charAt(0).toLocaleUpperCase()}${label.slice(1)} document is required.`;
};

export class Gateway3TabHandler extends OverviewPageLoadHandler {
	public async handle(context: PageLoadContext): Promise<void> {
		const { req, res, next, service, journeyId, caseRecord } = context;
		if (!req.params.question && req.method == 'GET') {
			await this.tryAddPauseStatusBanner(context);
			consumeAlertsFromSession(req, res);
		}
		if (
			req.method === 'GET' &&
			String(req.params.question).startsWith('gateway-3-decision') &&
			req.originalUrl.endsWith(String(req.params.question))
		) {
			const submissionId = Number(String(req.params.question).split('-').at(-1));
			const caseReference = getParam(req.params.reference);

			const gateway3Info = await service.db.gateway3Info.findUnique({ where: { caseId: caseRecord.id } });
			if (!gateway3Info) {
				throw Error('No gateway3info data found');
			}
			const compiled = await compileGateway3Data(service.db, gateway3Info);
			const missing = getMissingRequiredDocuments(compiled, submissionId);

			if (missing.length > 0) {
				req.session.gateway3DocumentErrors = missing.map((field) => ({
					text: toErrorText(field),
					href: `#${toDocumentId(field)}`
				}));
				res.redirect(
					`/case/${encodeURIComponent(caseReference)}/${COMMON_CONSTS.GATEWAY_3_JOURNEY_ID}/${encodeURIComponent(String(req.params.section))}/gateway-3-review-documents-${submissionId}`
				);
				return;
			}

			// Navigate to gw3 report subjourney
			res.redirect(
				`/case/${encodeURIComponent(caseReference)}/${encodeURIComponent(COMMON_CONSTS.GATEWAY_3_REPORT_JOURNEY_ID)}/gateway-3-submission-${submissionId}/gateway-3-decision-${submissionId}`
			);
			return;
		}
		const { db } = service;

		const journey3Data = await db.gateway3Info.findUnique({
			include: {
				submissions: true,
				additionalAssessors: true
			},
			where: { caseId: caseRecord.id }
		});
		if (!journey3Data) {
			throw Error('No gateway3info data found');
		}
		await addUploadedDocumentDetailsToAnswers(
			service,
			caseRecord,
			req,
			journey3Data,
			COMMON_CONSTS.GATEWAY_3_JOURNEY_ID
		);

		if (
			req.method === 'GET' &&
			String(req.params.question).startsWith('gateway-3-review-documents') &&
			req.session.gateway3DocumentErrors
		) {
			res.locals.errorSummary = req.session.gateway3DocumentErrors;
			delete req.session.gateway3DocumentErrors;
		}

		// compileGateway3Data decides where the examination website comes from, so nothing is added to journey3Data first
		const journeyResponse = new JourneyResponse(journeyId, '', journey3Data);
		journeyResponse.answers = await compileGateway3Data(db, {
			...journey3Data
		});

		if (journeyId === COMMON_CONSTS.GATEWAY_3_JOURNEY_ID) {
			Object.assign(
				res.locals,
				await buildAssessorTabLocals(service, req, String(req.params.reference), 'gateway-3', journey3Data)
			);
		}

		res.locals.journeyResponse = journeyResponse;
		this.addVirusScanStatusToLocals(req, res, journeyId);

		if (next) next();
	}
}
