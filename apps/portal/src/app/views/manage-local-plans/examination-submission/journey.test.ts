import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Request } from 'express';
import { JourneyResponse } from '@planning-inspectorate/dynamic-forms';
import { createJourney, JOURNEY_ID } from './journey.ts';
import { createExaminationQuestions } from './questions.ts';

describe('createJourney (examination submission)', () => {
	it('builds a case-scoped journey with all examination items in acceptance-criteria order', () => {
		const response = new JourneyResponse(JOURNEY_ID, 'case-id', {});
		const req = {
			baseUrl: '/manage-local-plans',
			params: { planReference: 'PLAN-61797' }
		} as unknown as Request;

		const journey = createJourney(req, response, createExaminationQuestions('PLAN-61797'));

		assert.equal(journey.baseUrl, '/manage-local-plans/PLAN-61797/examination');
		assert.equal(journey.taskListUrl, '/manage-local-plans/PLAN-61797/examination');
		assert.equal(journey.sections.length, 1);
		assert.equal(journey.sections[0].name, 'Examination details');
		assert.deepEqual(
			journey.sections[0].questions.map((question) => question.title),
			[
				'Examination website',
				'Local plan submission for examination',
				'Map of proposed local plan policies',
				'Gateway 3 completion statement',
				'Summary of consultation and engagement activities in preparing the proposed local plan',
				'Summary of consultation on proposed local plan',
				'Representations on conformity with an operative spatial development strategy',
				'Statement of compliance',
				'Statement of soundness',
				'Environmental report',
				'Statement demonstrating that the proposed local plan is unlikely to have significant environmental effects',
				'Additional evidence documents',
				'Statement explaining changes made since Gateway 3 assessment and details of any additional consultations',
				'Representations required in the Gateway 3 report'
			]
		);
	});

	it('returns directly to the examination submission page from item pages', () => {
		const response = new JourneyResponse(JOURNEY_ID, 'case-id', {});
		const req = {
			baseUrl: '/manage-local-plans',
			params: { planReference: 'PLAN-61797' }
		} as unknown as Request;
		const journey = createJourney(req, response, createExaminationQuestions('PLAN-61797'));

		assert.equal(journey.getBackLink({ params: {} as never }), '/manage-local-plans/PLAN-61797/examination');
	});

	it('does not show a caption or hint on the examination website question', () => {
		const response = new JourneyResponse(JOURNEY_ID, 'case-id', {});
		const req = {
			baseUrl: '/manage-local-plans',
			params: { planReference: 'PLAN-61797' }
		} as unknown as Request;
		const questions = createExaminationQuestions('PLAN-61797');
		const journey = createJourney(req, response, questions);
		const section = journey.sections[0];
		const viewModel = questions.examinationWebsite.prepQuestionForRendering(section, journey);

		assert.equal(viewModel.pageCaption, undefined);
		assert.equal(viewModel.question.hint, undefined);
	});

	it('uses the standard journey backlink for manage-list steps', () => {
		const response = new JourneyResponse(JOURNEY_ID, 'case-id', {});
		const req = {
			baseUrl: '/manage-local-plans',
			params: { planReference: 'PLAN-61797' }
		} as unknown as Request;
		const journey = createJourney(req, response, createExaminationQuestions('PLAN-61797'));

		assert.equal(
			journey.getBackLink({ params: { manageListAction: 'add' } as never }),
			'/manage-local-plans/PLAN-61797/examination'
		);
	});

	describe('examination website summary', () => {
		function getExaminationWebsiteQuestion(answers: Record<string, unknown>) {
			const response = new JourneyResponse(JOURNEY_ID, 'case-id', answers);
			const req = {
				baseUrl: '/manage-local-plans',
				params: { planReference: 'PLAN-61797' }
			} as unknown as Request;
			const journey = createJourney(req, response, createExaminationQuestions('PLAN-61797'));
			const question = journey.getQuestionByParams({
				section: 'examination-details',
				question: 'examination-website'
			});
			assert.ok(question);
			return { journey, question };
		}

		for (const [url, href] of [
			['https://example.com', 'https://example.com'],
			['www.example.gov.uk/Examination', 'https://www.example.gov.uk/Examination']
		]) {
			it(`shows ${url} as a link`, () => {
				const { journey, question } = getExaminationWebsiteQuestion({ examinationWebsiteUrl: url });
				const [row] = question.formatAnswerForSummary('examination-details', journey, url);

				assert.equal(row.key, 'Examination website');
				assert.equal(row.value, `<a href="${href}" class="govuk-link">${url}</a>`);
			});
		}

		it('escapes the examination website in the summary', () => {
			const url = 'https://example.com/"><script>alert(1)</script>';
			const { journey, question } = getExaminationWebsiteQuestion({ examinationWebsiteUrl: url });
			const [row] = question.formatAnswerForSummary('examination-details', journey, url);

			assert.equal(String(row.value).includes('<script>'), false);
			assert.ok(String(row.value).includes('&lt;script&gt;'));
		});

		it('shows "Not added" when no examination website has been saved', () => {
			const { journey, question } = getExaminationWebsiteQuestion({});
			const [row] = question.formatAnswerForSummary('examination-details', journey, '');

			assert.equal(row.value, 'Not added');
		});
	});
});
