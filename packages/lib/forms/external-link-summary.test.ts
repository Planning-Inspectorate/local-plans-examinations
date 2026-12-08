import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Question } from '@planning-inspectorate/dynamic-forms';
import { formatExternalLinkHtml, showAnswerAsExternalLink, toExternalHref } from './external-link-summary.ts';

type SummaryRow = { key: string; value: string; action: unknown };

function buildQuestion(overrides: Record<string, unknown> = {}) {
	const getActionCalls: Array<{ thisArg: unknown; args: unknown[] }> = [];
	const question = {
		title: 'Examination website',
		notStartedText: 'Not added',
		getAction(...args: unknown[]) {
			getActionCalls.push({ thisArg: this, args });
			return { href: '/change', text: 'Change' };
		},
		...overrides
	};

	return { question, getActionCalls };
}

function formatSummary(question: object, answer: unknown): SummaryRow[] {
	const linked = showAnswerAsExternalLink(question as unknown as Question) as unknown as {
		formatAnswerForSummary: (sectionSegment: string, journey: unknown, answer: unknown) => SummaryRow[];
	};
	return linked.formatAnswerForSummary('section', { id: 'journey' }, answer);
}

describe('toExternalHref', () => {
	for (const url of ['https://example.com', 'http://example.com', 'HTTPS://EXAMPLE.COM/Path']) {
		it(`keeps the scheme on ${url}`, () => {
			assert.equal(toExternalHref(url), url);
		});
	}

	it('prepends https:// to www addresses', () => {
		assert.equal(toExternalHref('www.example.com/LocalPlan'), 'https://www.example.com/LocalPlan');
		assert.equal(toExternalHref('WWW.EXAMPLE.COM'), 'https://WWW.EXAMPLE.COM');
	});

	for (const url of [
		'httpp://example.com',
		'example.com',
		'javascript:example.com',
		'javascript:alert(1)',
		'ftp://example.com',
		'//example.com',
		'mailto:someone@example.com'
	]) {
		it(`does not build a link for ${url}`, () => {
			assert.equal(toExternalHref(url), undefined);
		});
	}
});

describe('formatExternalLinkHtml', () => {
	it('renders a GOV.UK link that opens in a new tab', () => {
		assert.equal(
			formatExternalLinkHtml('https://example.com'),
			'<a href="https://example.com" class="govuk-link" rel="noreferrer noopener" target="_blank">https://example.com</a>'
		);
	});

	it('links to https:// but shows the answer as entered when it has no scheme', () => {
		assert.equal(
			formatExternalLinkHtml('www.example.com/LocalPlan'),
			'<a href="https://www.example.com/LocalPlan" class="govuk-link" rel="noreferrer noopener" target="_blank">www.example.com/LocalPlan</a>'
		);
	});

	it('escapes the answer in both the href and the link text', () => {
		const html = formatExternalLinkHtml('https://example.com/?a=1&b="x"<script>');

		assert.equal(
			html,
			'<a href="https://example.com/?a=1&amp;b=&quot;x&quot;&lt;script&gt;" class="govuk-link" rel="noreferrer noopener" target="_blank">https://example.com/?a=1&amp;b=&quot;x&quot;&lt;script&gt;</a>'
		);
		assert.equal(html.includes('<script>'), false);
	});

	for (const url of ['javascript:example.com', 'httpp://aasdad.com', 'example.com']) {
		it(`leaves ${url} unlinked`, () => {
			assert.equal(formatExternalLinkHtml(url), url);
		});
	}

	it('escapes an unlinked answer', () => {
		assert.equal(
			formatExternalLinkHtml('javascript:"><script>alert(1)</script>'),
			'javascript:&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;'
		);
	});
});

describe('showAnswerAsExternalLink', () => {
	it('returns the same question instance', () => {
		const { question } = buildQuestion();

		assert.equal(showAnswerAsExternalLink(question as unknown as Question), question);
	});

	it('shows a saved website as a link with the question title and action', () => {
		const { question } = buildQuestion();

		assert.deepEqual(formatSummary(question, 'www.example.com'), [
			{
				key: 'Examination website',
				value:
					'<a href="https://www.example.com" class="govuk-link" rel="noreferrer noopener" target="_blank">www.example.com</a>',
				action: { href: '/change', text: 'Change' }
			}
		]);
	});

	it('trims whitespace around the saved website', () => {
		const { question } = buildQuestion();
		const [row] = formatSummary(question, '  https://example.com  ');

		assert.equal(
			row.value,
			'<a href="https://example.com" class="govuk-link" rel="noreferrer noopener" target="_blank">https://example.com</a>'
		);
	});

	for (const answer of [undefined, null, '', '   ', 123]) {
		const label = typeof answer === 'string' ? JSON.stringify(answer) : String(answer);
		it(`shows the not started text when the answer is ${label}`, () => {
			const { question } = buildQuestion();
			const [row] = formatSummary(question, answer);

			assert.equal(row.value, 'Not added');
		});
	}

	it('falls back to "Not added" when the question has no not started text', () => {
		const { question } = buildQuestion({ notStartedText: undefined });
		const [row] = formatSummary(question, undefined);

		assert.equal(row.value, 'Not added');
	});

	it('calls getAction on the question with the original summary arguments', () => {
		const { question, getActionCalls } = buildQuestion();
		formatSummary(question, '  www.example.com  ');

		assert.equal(getActionCalls.length, 1);
		assert.equal(getActionCalls[0].thisArg, question);
		assert.deepEqual(getActionCalls[0].args, ['section', { id: 'journey' }, '  www.example.com  ']);
	});
});
