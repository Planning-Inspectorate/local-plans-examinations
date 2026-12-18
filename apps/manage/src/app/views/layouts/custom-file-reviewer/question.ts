import { Question } from '@planning-inspectorate/dynamic-forms/src/questions/question.js';
import { COMMON_CONSTS } from '../../../classes/common-consts.ts';
import { FRONT_OFFICE_GW2_TEXT_QUESTIONS, frontOfficeGateway2questions } from '@pins/local-plans-lib/app/questions.ts';
import escape from 'escape-html';

const EXCLUDED_DOCUMENT_TITLES = new Set(['workshop document']);

export function getReviewableDocuments(group: any): any[] {
	return (group?.documents ?? []).filter(
		(document: any) =>
			!EXCLUDED_DOCUMENT_TITLES.has(
				String(document?.title ?? '')
					.trim()
					.toLowerCase()
			)
	);
}

export default class CustomFileReviewerQuestion extends Question {
	constructor({ ...params }) {
		super({
			...params,
			viewFolder: 'views/layouts/custom-file-reviewer',
			title: params.title,
			question: params.question,
			fieldName: params.fieldName
		});
	}

	toViewModel(options: any) {
		const viewModel = super.toViewModel(options);
		const reference = options.params.reference;
		return {
			...viewModel,
			documentGroups: this.buildSummaryList(Array.isArray(viewModel.answer) ? viewModel.answer : [], reference)
		};
	}

	buildSummaryList(documentGroups: any[], reference: string) {
		return documentGroups.map((group: any) => ({
			category: group.category,
			rows: getReviewableDocuments(group).map((document: any) => {
				const files = document.files ?? [];
				const digitalSupportingMaterialUrl = document.url?.trim();

				const fileLinksHtml =
					document.url !== undefined
						? digitalSupportingMaterialUrl
							? `<a class="govuk-link" href="${escape(
									/^https?:\/\//i.test(digitalSupportingMaterialUrl)
										? digitalSupportingMaterialUrl
										: `https://${digitalSupportingMaterialUrl}`
								)}" rel="noreferrer noopener" target="_blank">${escape(digitalSupportingMaterialUrl)}</a>`
							: '<p class="govuk-body">Not provided</p>'
						: files.length > 0
							? files
									.map((file: any) => {
										const documentGuid = file.metadata?.documentGuid;
										if (!documentGuid) {
											throw new Error(`Document GUID is missing for ${file.fileName}`);
										}
										const downloadUrl = `/case/${encodeURIComponent(reference)}/download-case-document/${encodeURIComponent(documentGuid)}`;

										return `<a class="govuk-link" href="${downloadUrl}">${file.fileName}</a><br>`;
									})
									.join('')
							: '<p class="govuk-body">Not provided</p>';

				const questionConfig = [
					...Object.values(frontOfficeGateway2questions),
					...Object.values(FRONT_OFFICE_GW2_TEXT_QUESTIONS)
				].find(
					(question: any) =>
						question.title.trim().replace(/\s+/g, ' ').toLowerCase() ===
						document.title.trim().replace(/\s+/g, ' ').toLowerCase()
				);

				const actions =
					document.url !== undefined
						? [
								{
									href: questionConfig
										? `/case/${encodeURIComponent(reference)}/${COMMON_CONSTS.GATEWAY_2_JOURNEY_ID}/gateway-2/${questionConfig.url}`
										: '#',
									text: digitalSupportingMaterialUrl ? 'Change' : 'Add',
									visuallyHiddenText: document.title
								}
							]
						: fileLinksHtml.includes('Not provided')
							? [
									{
										href: questionConfig
											? `/case/${encodeURIComponent(reference)}/${COMMON_CONSTS.GATEWAY_2_JOURNEY_ID}/gateway-2/${questionConfig.url}`
											: '#',
										text: 'Add',
										visuallyHiddenText: document.title
									}
								]
							: [
									{
										href: questionConfig
											? `/case/${encodeURIComponent(reference)}/${COMMON_CONSTS.GATEWAY_2_JOURNEY_ID}/gateway-2/${questionConfig.url}/check`
											: '#',
										text: 'Manage',
										visuallyHiddenText: document.title
									},
									{
										href: questionConfig
											? `/case/${encodeURIComponent(reference)}/${COMMON_CONSTS.GATEWAY_2_JOURNEY_ID}/gateway-2/${questionConfig.url}`
											: '#',
										text: 'Add',
										visuallyHiddenText: document.title
									}
								];

				return {
					key: { text: document.title },
					value: { html: fileLinksHtml },
					actions: { items: actions }
				};
			})
		}));
	}

	formatAnswerForSummary(sectionSegment: string, journey: any, answer: unknown) {
		// Documents must not be counted until the Gateway 2 submission has been received from the front office
		const submissionReceived = !!journey?.response?.answers?.actualDate;
		const groups = submissionReceived && Array.isArray(answer) ? answer : [];
		const documentCount = groups.reduce(
			(total, group) =>
				total +
				getReviewableDocuments(group).reduce(
					(groupTotal: number, document: any) => groupTotal + (document.files?.length ?? 0),
					0
				),
			0
		);
		const baseAction = documentCount > 0 ? this.getAction(sectionSegment, journey, answer) : undefined;

		return [
			{
				key: this.title,
				value: `${documentCount} document(s)`,
				action: baseAction
					? {
							...baseAction,
							text: 'Review'
						}
					: undefined
			}
		];
	}
}
