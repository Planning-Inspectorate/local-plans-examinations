import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { configureNunjucks } from '../../nunjucks.ts';

describe('test forms-question-with-plan-reference.njk', () => {
	it('renders the plan reference as the page caption', () => {
		const html = configureNunjucks().render('views/layouts/forms-question-with-plan-reference.njk', {
			pageCaption: 'PLAN-TEST-001',
			title: 'Who is the QA inspector?'
		});

		assert.match(html, /govuk-caption-xl[^>]*>\s*PLAN-TEST-001/);
	});

	it('renders no caption when pageCaption is not provided', () => {
		const html = configureNunjucks().render('views/layouts/forms-question-with-plan-reference.njk', {
			title: 'Who is the QA inspector?'
		});

		assert.ok(!html.includes('govuk-caption-xl'));
	});
});
