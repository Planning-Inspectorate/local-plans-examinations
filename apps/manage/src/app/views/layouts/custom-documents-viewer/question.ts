import { Question } from '@planning-inspectorate/dynamic-forms/src/questions/question.js';
import { COMMON_CONSTS } from '../../../classes/common-consts.ts';
import type { Journey } from '@planning-inspectorate/dynamic-forms';
import {
	DOCUMENT_LABELS,
	PROCEDURAL_DOCUMENTS_SET,
	CONSULTATION_DOCUMENTS_SET,
	PLAN_CONTENT_EVIDENCE_BACKGROUND_DOCUMENTS_SET
} from '@pins/local-plans-database/src/seed/static-data/ids/document-set.ts';
import type { Gateway3DocumentFile } from '../../case/overview-data-handlers/gateway-3-tab-handler.ts';
import { isGateway3SubmissionReceived } from '#util/util.ts';

const { RESUBMISSION_DOCUMENTS_LABEL } = COMMON_CONSTS;

type JourneyAnswers = Journey['response']['answers'];
type ExtendedAnswers = JourneyAnswers & {
	optionalData?: Record<string, unknown>;
	proceduralData?: Record<string, unknown>;
	consultationData?: Record<string, unknown>;
	planContentData?: Record<string, unknown>;
	documentFiles?: Record<string, Gateway3DocumentFile[]>;
	resubmissionDocumentFiles?: Record<number, Gateway3DocumentFile[]>;
	[key: string]: unknown;
};

export default class CustomDocumentsQuestion extends Question {
	private config: { actionButtonVisibleInSummary: boolean };

	constructor({ ...params }) {
		super({
			...params,
			viewFolder: 'views/layouts/custom-documents-viewer',
			title: params.title,
			question: params.question,
			fieldName: params.fieldName
		});

		this.config = {
			actionButtonVisibleInSummary: true
		};
	}

	formatAnswerForSummary(sectionSegment: string, journey: Journey) {
		const answers = journey.response.answers ?? {};
		const submissionNumber = Number(sectionSegment.split('-').at(-1)) || 1;
		const documentCount = this.getDocumentsCount(journey.response.answers, submissionNumber);
		return [
			{
				key: this.title,
				value: `${documentCount} document(s)`,
				action: this.config.actionButtonVisibleInSummary ? this.getAction(sectionSegment, journey, answers) : undefined
			}
		];
	}

	private getDocumentsCount(answers: ExtendedAnswers, submissionNumber: number) {
		// Documents must not be counted until the LPA has submitted this submission in the front office
		if (
			!isGateway3SubmissionReceived(answers as Parameters<typeof isGateway3SubmissionReceived>[0], submissionNumber)
		) {
			return 0;
		}
		if (submissionNumber > 1) return answers.resubmissionDocumentFiles?.[submissionNumber]?.length ?? 0;
		// Count the compiled files, not the joined file names, so a name containing ", " is still one document
		const documentFiles = answers?.documentFiles ?? {};
		return [
			...Object.keys(PROCEDURAL_DOCUMENTS_SET),
			...Object.keys(CONSULTATION_DOCUMENTS_SET),
			...Object.keys(PLAN_CONTENT_EVIDENCE_BACKGROUND_DOCUMENTS_SET)
		].reduce((total, field) => total + (documentFiles[field]?.length ?? 0), 0);
	}

	public setActionLink(submissionId: string, reference: string, answers: ExtendedAnswers) {
		const submissionUrl = `/case/${reference}/${COMMON_CONSTS.GATEWAY_3_JOURNEY_ID}/gateway-3-submission-${submissionId}`;
		const documentCount = this.getDocumentsCount(answers, Number(submissionId));
		this.actionLink = {
			href: `${submissionUrl}/gateway-3-review-documents-${submissionId}`,
			text: documentCount > 0 ? 'Review' : ''
		};
	}

	toViewModel(options: any) {
		const submissionId = options.section.segment.split('-').at(-1);
		this.setActionLink(submissionId, options.params.reference!, options.journey.response.answers);
		const viewModel = super.toViewModel(options);
		const {
			journey: {
				response: { answers }
			}
		} = options;

		const NOT_PROVIDED = 'Not provided';

		const isBlank = (value: unknown) =>
			value === null || value === undefined || (typeof value === 'string' && value.trim() === '');

		const withNotAdded = (data: Record<string, unknown>) =>
			Object.fromEntries(Object.entries(data).map(([key, value]) => [key, isBlank(value) ? NOT_PROVIDED : value]));

		const viewAnswers = {
			...withNotAdded(answers),
			...(answers.optionalData && { optionalData: withNotAdded(answers.optionalData) }),
			proceduralData: withNotAdded(answers.proceduralData ?? {}),
			consultationData: withNotAdded(answers.consultationData ?? {}),
			planContentData: withNotAdded(answers.planContentData ?? {})
		};

		const toRows = (fields: string[], data: Record<string, unknown> = {}) =>
			Object.fromEntries(fields.map((field) => [DOCUMENT_LABELS[field], data[field]]));

		const rowsMapProceduralData = toRows(Object.keys(PROCEDURAL_DOCUMENTS_SET), viewAnswers.proceduralData);
		const rowsMapConsultationData = toRows(Object.keys(CONSULTATION_DOCUMENTS_SET), viewAnswers.consultationData);
		const planContentFields = Object.keys(PLAN_CONTENT_EVIDENCE_BACKGROUND_DOCUMENTS_SET);
		const rowsMapPlanContentData = toRows(
			[...planContentFields.slice(0, 1), 'examinationWebsite', ...planContentFields.slice(1)],
			viewAnswers.planContentData
		);

		const documentFiles: Record<string, Gateway3DocumentFile[]> = answers.documentFiles ?? {};
		const downloadUrlFor = (file: Gateway3DocumentFile) =>
			`/case/${encodeURIComponent(options.params.reference)}/download-case-document/${encodeURIComponent(file.guid)}`;

		const toFileRows = (fields: string[]) =>
			Object.fromEntries(
				fields.map((field) => [
					DOCUMENT_LABELS[field],
					(documentFiles[field] ?? []).map((file) => ({
						fileName: file.fileName,
						downloadUrl: downloadUrlFor(file)
					}))
				])
			);

		const proceduralDocumentFiles = toFileRows(Object.keys(PROCEDURAL_DOCUMENTS_SET));
		const consultationDocumentFiles = toFileRows(Object.keys(CONSULTATION_DOCUMENTS_SET));
		const planContentDocumentFiles = toFileRows(Object.keys(PLAN_CONTENT_EVIDENCE_BACKGROUND_DOCUMENTS_SET));

		// Prepend https:// when there is no scheme, matching the Examination website summary row
		const examinationWebsite = isBlank(answers.examinationWebsite) ? '' : String(answers.examinationWebsite).trim();
		const examinationWebsiteLink = examinationWebsite
			? {
					label: DOCUMENT_LABELS.examinationWebsite,
					text: examinationWebsite,
					href: /^https?:\/\//i.test(examinationWebsite) ? examinationWebsite : `https://${examinationWebsite}`
				}
			: undefined;

		const resubmissionFiles =
			Number(submissionId) > 1 ? (answers.resubmissionDocumentFiles?.[Number(submissionId)] ?? []) : null;
		const resubmissionDocumentFiles = resubmissionFiles && {
			[RESUBMISSION_DOCUMENTS_LABEL]: resubmissionFiles.map((file: any) => ({
				fileName: file.fileName,
				downloadUrl: downloadUrlFor(file)
			}))
		};

		const issueDecisionUrl = `/case/${options.params.reference}/gateway-3/${options.params.section}/gateway-3-decision-${submissionId}`;

		return {
			...viewModel,
			rowsMapProceduralData,
			rowsMapConsultationData,
			rowsMapPlanContentData,
			proceduralDocumentFiles,
			consultationDocumentFiles,
			planContentDocumentFiles,
			examinationWebsiteLink,
			resubmissionDocumentFiles,
			resubmissionDocumentData: { [RESUBMISSION_DOCUMENTS_LABEL]: '' },
			resubmissionDocumentsLabel: RESUBMISSION_DOCUMENTS_LABEL,
			issueDecisionUrl
		};
	}
}
