import { Question } from '@planning-inspectorate/dynamic-forms/src/questions/question.js';
import { COMMON_CONSTS } from '../../../classes/common-consts.ts';
import { frontOfficeGateway2questions } from '@pins/local-plans-lib/app/questions.ts';
import { LPA_STATUS_DOC_MAP } from '../../../classes/status-tag-classes.ts';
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
		console.log('options.params?._csrf', options.params?.csrfToken);
		const viewModel = super.toViewModel(options);
		const reference = options.params.reference;
		const currentAccount = options.params.currentAccountId;
		const lpaStatusDocMap = options.params.caseDetails.documents;
		const csrfToken = options.params?.csrfToken;
		return {
			...viewModel,
			documentGroups: this.buildSummaryList(
				Array.isArray(viewModel.answer) ? viewModel.answer : [],
				reference,
				currentAccount,
				lpaStatusDocMap,
				csrfToken
			)
		};
	}

	buildSummaryList(
		documentGroups: any[],
		reference: string,
		currentAccount: string,
		lpaStatusDocMap: any[],
		csrfToken: string
	) {
		return documentGroups.map((group: any) => ({
			category: group.category,
			rows: getReviewableDocuments(group).map((document: any) => {
				const files = document.files ?? [];

				let statusTag = '';

				const fileLinksHtml =
					files.length > 0
						? files
								.map((file: any) => {
									const downloadUrl = `/case/${encodeURIComponent(reference)}/download-case-document/${encodeURIComponent(file.id)}`;

									return `<a class="govuk-link" href="${downloadUrl}">${file.fileName}</a><br>`;
								})
								.join('')
						: '<p class="govuk-body">Not provided</p>';

				const questionConfig = Object.values(frontOfficeGateway2questions).find(
					(question: any) =>
						question.title.trim().replace(/\s+/g, ' ').toLowerCase() ===
						document.title.trim().replace(/\s+/g, ' ').toLowerCase()
				);

				const baseUrl = questionConfig
					? `/case/${encodeURIComponent(reference)}/${COMMON_CONSTS.GATEWAY_2_JOURNEY_ID}/gateway-2/${questionConfig.url}`
					: '#';

				let actions = `<a href="${baseUrl}" class="govuk-link">Add</a>`;

				if (files.length > 0) {
					actions += ` | <a href="${baseUrl}/check" class="govuk-link">Manage</a><br>`;

					const doc = lpaStatusDocMap.find((item: any) => item.name === files[0].id);

					const accountStatus = doc?.viewStatus?.find((item: any) => item.accountId === currentAccount);

					const status = accountStatus?.status ?? 'unread';

					statusTag = LPA_STATUS_DOC_MAP[status];
					console.log('dsdsdsdsds', statusTag, status);

					switch (status) {
						case 'unread': {
							actions += `
								 | <form method="POST" action="${baseUrl}/read/${doc.guid}" class="govuk-!-display-inline">
									<input type="hidden" name="_csrf" value="${csrfToken}">
									<button type="submit" class="govuk-link" style="background:none;border:0;padding:0;cursor:pointer;font:inherit;text-decoration:underline;"> Read </button>
								</form>
								 | <form method="POST" action="${baseUrl}/flag/${doc.guid}" class="govuk-!-display-inline">
									<input type="hidden" name="_csrf" value="${csrfToken}">
									<button type="submit" class="govuk-link" style="background:none;border:0;padding:0;cursor:pointer;font:inherit;text-decoration:underline;"> Flag </button>
								</form>
							`;
							break;
						}
						case 'read': {
							actions += `
								 | <form method="POST" action="${baseUrl}/unread/${doc.guid}" class="govuk-!-display-inline">
									<input type="hidden" name="_csrf" value="${csrfToken}">
									<button type="submit" class="govuk-link" style="background:none;border:0;padding:0;cursor:pointer;font:inherit;text-decoration:underline;"> Unread </button>
								</form>
								 | <form method="POST" action="${baseUrl}/flag/${doc.guid}" class="govuk-!-display-inline">
									<input type="hidden" name="_csrf" value="${csrfToken}">
									<button type="submit" class="govuk-link" style="background:none;border:0;padding:0;cursor:pointer;font:inherit;text-decoration:underline;"> Flag </button>
								</form>
							`;
							break;
						}
						case 'flag': {
							actions += `
								 | <form method="POST" action="${baseUrl}/unread/${doc.guid}" class="govuk-!-display-inline">
									<input type="hidden" name="_csrf" value="${csrfToken}">
									<button type="submit" class="govuk-link" style="background:none;border:0;padding:0;cursor:pointer;font:inherit;text-decoration:underline;"> Unread </button>
								</form>
								 | <form method="POST" action="${baseUrl}/unflag/${doc.guid}" class="govuk-!-display-inline">
									<input type="hidden" name="_csrf" value="${csrfToken}">
									<button type="submit" class="govuk-link" style="background:none;border:0;padding:0;cursor:pointer;font:inherit;text-decoration:underline;"> Unflag </button>
								</form>
							`;
							break;
						}
					}
				}

				return [{ text: document.title }, { html: fileLinksHtml }, { html: statusTag }, { html: actions }];
			})
		}));
	}

	formatAnswerForSummary(sectionSegment: string, journey: any, answer: unknown) {
		const groups = Array.isArray(answer) ? answer : [];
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
