import { JourneyResponse } from '@planning-inspectorate/dynamic-forms';
import type { Request } from 'express';
import assert from 'node:assert';
import { describe, it } from 'node:test';
import { createJourney, JOURNEY_ID } from './journey.ts';
import { createGateway2Questions } from './questions.ts';

describe('createJourney', () => {
	it('builds scoped Gateway 2 submission URLs from a plan reference', () => {
		const response = new JourneyResponse(JOURNEY_ID, 'case-id', {});
		const req = {
			baseUrl: '/manage-local-plans',
			params: {
				planReference: 'PLAN-123456'
			}
		} as unknown as Request;

		const journey = createJourney(req, response, createGateway2Questions('PLAN/123456'));

		assert.strictEqual(journey.baseUrl, '/manage-local-plans/PLAN-123456/gateway-2-submission');
		assert.strictEqual(journey.taskListUrl, '/manage-local-plans/PLAN-123456/gateway-2-submission');
		assert.strictEqual(
			journey.taskListTemplate,
			'views/manage-local-plans/gateway-2-submission/check-your-answers.njk'
		);
		assert.strictEqual(
			journey.getCurrentQuestionUrl('procedural', 'covering-letter'),
			'/manage-local-plans/PLAN-123456/gateway-2-submission/procedural/covering-letter'
		);
		assert.strictEqual(
			journey.getCurrentQuestionUrl('consultation', 'g1-self-assess'),
			'/manage-local-plans/PLAN-123456/gateway-2-submission/consultation/g1-self-assess'
		);
		assert.strictEqual(
			journey.getCurrentQuestionUrl('consultation', 'cons-of-proposed'),
			'/manage-local-plans/PLAN-123456/gateway-2-submission/consultation/cons-of-proposed'
		);
	});

	it('includes the plan content evidence and background section with correct URLs', () => {
		const response = new JourneyResponse(JOURNEY_ID, 'case-id', {});
		const req = {
			baseUrl: '/manage-local-plans',
			params: {
				planReference: 'PLAN-123456'
			}
		} as unknown as Request;

		const journey = createJourney(req, response, createGateway2Questions('PLAN/123456'));

		assert.strictEqual(
			journey.getCurrentQuestionUrl('plan-content-evidence', 'plan-content'),
			'/manage-local-plans/PLAN-123456/gateway-2-submission/plan-content-evidence/plan-content'
		);
		assert.strictEqual(
			journey.getCurrentQuestionUrl('plan-content-evidence', 'digital-supporting-material'),
			'/manage-local-plans/PLAN-123456/gateway-2-submission/plan-content-evidence/digital-supporting-material'
		);
		assert.strictEqual(
			journey.getCurrentQuestionUrl('plan-content-evidence', 'evidence-and-progress'),
			'/manage-local-plans/PLAN-123456/gateway-2-submission/plan-content-evidence/evidence-and-progress'
		);
		assert.strictEqual(
			journey.getCurrentQuestionUrl('plan-content-evidence', 'latest-policies-map'),
			'/manage-local-plans/PLAN-123456/gateway-2-submission/plan-content-evidence/latest-policies-map'
		);
	});

	it('shows the digital supporting material as a link that preserves URL casing', () => {
		for (const [url, href] of [
			['https://www.example.com/LocalPlan', 'https://www.example.com/LocalPlan'],
			['www.example.com/LocalPlan', 'https://www.example.com/LocalPlan']
		]) {
			const journey = createTestJourney({ digitalSupportingMaterialLink: url });
			const question = journey.getQuestionByParams({
				section: 'plan-content-evidence',
				question: 'digital-supporting-material'
			});
			assert.ok(question);
			const [row] = question.formatAnswerForSummary('plan-content-evidence', journey, url);

			assert.strictEqual(row.key, 'Digital supporting material');
			assert.strictEqual(row.value, `<a href="${href}" class="govuk-link">${url}</a>`);
		}
	});

	it('escapes the digital supporting material link in the summary', () => {
		const url = 'https://example.com/"><script>alert(1)</script>';
		const journey = createTestJourney({ digitalSupportingMaterialLink: url });
		const question = journey.getQuestionByParams({
			section: 'plan-content-evidence',
			question: 'digital-supporting-material'
		});
		assert.ok(question);
		const [row] = question.formatAnswerForSummary('plan-content-evidence', journey, url);

		assert.strictEqual(String(row.value).includes('<script>'), false);
		assert.ok(String(row.value).includes('&lt;script&gt;'));
	});

	it('shows "Not added" when no digital supporting material link has been saved', () => {
		const journey = createTestJourney({});
		const question = journey.getQuestionByParams({
			section: 'plan-content-evidence',
			question: 'digital-supporting-material'
		});
		assert.ok(question);
		const [row] = question.formatAnswerForSummary('plan-content-evidence', journey, '');

		assert.strictEqual(row.value, 'Not added');
	});

	it('keeps the digital supporting material link optional for the journey', () => {
		assert.strictEqual(createTestJourney({}).isComplete(), true);
	});

	it('builds session Gateway 2 submission URLs without a plan reference', () => {
		const response = new JourneyResponse(JOURNEY_ID, 'session', {});
		const req = {
			baseUrl: '/manage-local-plans',
			params: {}
		} as unknown as Request;

		const journey = createJourney(req, response, createGateway2Questions('PLAN/123456'));

		assert.strictEqual(journey.baseUrl, '/manage-local-plans/gateway-2-submission');
		assert.strictEqual(journey.taskListUrl, '/manage-local-plans/gateway-2-submission');
		assert.strictEqual(journey.initialBackLink, '/');
	});

	it('treats Gateway 2 documents as optional in the journey', () => {
		assert.strictEqual(createTestJourney({}).isComplete(), true);
		assert.strictEqual(createTestJourney({ gateway2CoverLetter: [] }).isComplete(), true);
		assert.strictEqual(createTestJourney({ draftStatementOfCompliance: [] }).isComplete(), true);
		assert.strictEqual(createTestJourney({ projectInitiationDocument: [] }).isComplete(), true);
		assert.strictEqual(createTestJourney({ localPlanTimetable: [] }).isComplete(), true);
		assert.strictEqual(createTestJourney({ noticeOfIntention: [] }).isComplete(), true);
		assert.strictEqual(createTestJourney({ gateway1SelfAssessment: [] }).isComplete(), true);
		assert.strictEqual(createTestJourney({ consultationOnProposedContent: [] }).isComplete(), true);
		assert.strictEqual(createTestJourney({ draftStatementOfSoundness: [] }).isComplete(), true);
		assert.strictEqual(createTestJourney({ scopingConsultationDocuments: [] }).isComplete(), true);
		assert.strictEqual(createTestJourney({ consultationSummaryFeedbackScoping: [] }).isComplete(), true);
		assert.strictEqual(createTestJourney(buildUploadedDocumentAnswers()).isComplete(), true);
	});
});

function buildUploadedDocumentAnswers() {
	const uploadedFile = {
		id: 'file-1',
		fileName: 'document.pdf',
		mimeType: 'application/pdf',
		size: 100,
		storageProvider: 'blob'
	};

	return Object.fromEntries(
		Object.values(createGateway2Questions('PLAN/123456')).map((questionConfig) => [
			questionConfig.fieldName,
			[uploadedFile]
		])
	);
}

function createTestJourney(answers: Record<string, unknown>) {
	const response = new JourneyResponse(JOURNEY_ID, 'session', answers);
	const req = {
		baseUrl: '/manage-local-plans',
		params: {}
	} as unknown as Request;

	return createJourney(req, response, createGateway2Questions('PLAN/123456'));
}
