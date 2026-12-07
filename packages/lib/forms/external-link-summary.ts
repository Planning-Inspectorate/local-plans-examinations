import escape from 'escape-html';
import type { Question } from '@planning-inspectorate/dynamic-forms';

const HAS_HTTP_SCHEME = /^https?:\/\//i;
const STARTS_WITH_WWW = /^www\./i;

// The subset of a dynamic-forms question that the summary override relies on.
type SummaryRowQuestion = {
	title: string;
	notStartedText?: string;
	getAction: (sectionSegment: string, journey: unknown, answer: unknown) => unknown;
	formatAnswerForSummary: (sectionSegment: string, journey: unknown, answer: unknown) => unknown;
};

/**
 * Builds the href for a website answer, matching the formats WebsiteUrlValidator accepts:
 * - http:// and https:// addresses are linked as entered
 * - www. addresses are linked over https://
 * Anything else (e.g. "javascript:...", "ftp://...", "httpp://...") returns undefined and is not linked.
 */
export function toExternalHref(url: string): string | undefined {
	if (HAS_HTTP_SCHEME.test(url)) {
		return url;
	}
	if (STARTS_WITH_WWW.test(url)) {
		return `https://${url}`;
	}
	return undefined;
}

export function formatExternalLinkHtml(url: string): string {
	const href = toExternalHref(url);
	if (!href) {
		return escape(url);
	}
	return `<a href="${escape(href)}" class="govuk-link" rel="noreferrer noopener" target="_blank">${escape(url)}</a>`;
}

/**
 * Makes a single-line-input question show its answer as an external link
 * in the check-your-answers summary instead of plain text.
 */
export function showAnswerAsExternalLink(question: Question): Question {
	const summaryQuestion = question as unknown as SummaryRowQuestion;

	summaryQuestion.formatAnswerForSummary = (sectionSegment, journey, answer) => {
		const url = typeof answer === 'string' ? answer.trim() : '';
		const value = url ? formatExternalLinkHtml(url) : (summaryQuestion.notStartedText ?? 'Not added');

		return [
			{
				key: summaryQuestion.title,
				value,
				action: summaryQuestion.getAction(sectionSegment, journey, answer)
			}
		];
	};

	return question;
}
