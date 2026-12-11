// @ts-nocheck

import { mockLogger } from '@planning-inspectorate/core/testing';
import assert from 'node:assert';
import { describe, it, mock } from 'node:test';
import { configureNunjucks } from '../../nunjucks.ts';
import { buildPlanPage } from './controller.ts';
import {
	StatusTag,
	buildPlans,
	buildPlan,
	buildTestPlans,
	STATUS,
	STAGE,
	StatusLabel,
	StageLabel
} from '../../types.ts';

function initialiseTest(params: { refNum: string }, plan?: unknown) {
	const nunjucks = configureNunjucks();
	const mockRes = {
		render: mock.fn(() => mockRes),
		status: mock.fn(function (code) {
			return mockRes;
		}),
		send: mock.fn(),
		redirect: mock.fn()
	};
	const mockReq = { session: { authenticatedEmail: 'user@example.com' }, params };
	const logger = mockLogger();
	const mockService = {
		logger,
		getPlans: mock.fn(async () =>
			(plan ? [buildPlan(plan)] : buildTestPlans()).map((item) => ({
				...item,
				lpaNames: item.lpaNames ?? ['Southampton City Council', 'Romsey Town Council']
			}))
		)
	};
	const planPage = buildPlanPage(mockService);
	return { planPage, mockRes, mockReq, nunjucks, logger, mockService };
}

async function renderPlan(params: { refNum: string }, plan?: unknown) {
	const ctx = initialiseTest(params, plan);
	await ctx.planPage(ctx.mockReq, ctx.mockRes);
	const [view, data] = ctx.mockRes.render.mock.calls[0].arguments;
	return {
		...ctx,
		view,
		data,
		html: ctx.nunjucks.render(view, data)
	};
}

function cleanHtml(html: string) {
	return html
		.replace(/\s+/g, ' ')
		.replace(/>\s+</g, '><')
		.replace(/>\s+([^<]+)\s+</g, '>$1<')
		.trim();
}

function statusTag(status: Status) {
	const s = StatusTag[status as keyof typeof StatusTag];
	return s ? (s.class ? `<strong class="${s.class}">${s.label}</strong>` : s.label) : '';
}

describe('plan page', () => {
	it('should render without error', async () => {
		const { mockRes, mockService } = await renderPlan({ refNum: 'PLAN-001' });

		assert.deepStrictEqual(mockService.getPlans.mock.calls[0].arguments, ['user@example.com']);
		assert.strictEqual(mockRes.render.mock.callCount(), 1);
		assert.strictEqual(mockRes.render.mock.calls[0].arguments.length, 2);
		assert.strictEqual(mockRes.render.mock.calls[0].arguments[0], 'views/plan-page/view.njk');
	});

	it('redirects to login without loading plans when the signed-in email is missing', async () => {
		const { planPage, mockReq, mockRes, mockService } = initialiseTest({ refNum: 'PLAN-001' });
		delete mockReq.session.authenticatedEmail;

		await planPage(mockReq, mockRes);

		assert.deepStrictEqual(mockRes.redirect.mock.calls[0].arguments, ['/login']);
		assert.strictEqual(mockService.getPlans.mock.callCount(), 0);
		assert.strictEqual(mockRes.render.mock.callCount(), 0);
	});

	it("returns 404 for another owner's plan even when its reference is known", async () => {
		const { planPage, mockReq, mockRes, mockService } = initialiseTest({ refNum: 'PLAN-001' });
		mockService.getPlans.mock.mockImplementation(async (email) =>
			email === 'user@example.com' ? [] : buildTestPlans()
		);

		await planPage(mockReq, mockRes);

		assert.deepStrictEqual(mockRes.status.mock.calls[0].arguments, [404]);
		assert.strictEqual(mockRes.render.mock.callCount(), 1);
		assert.strictEqual(mockRes.render.mock.calls[0].arguments[0], 'views/static/error/404-error');
	});

	it('should render notification banner if state = action needed', async () => {
		const plan = {
			refNum: 'PLAN-004',
			stage: STAGE.Gateway2,
			status: STATUS.ActionNeeded,
			dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '1 September 2026' }
		};
		const { data, html } = await renderPlan({ refNum: 'PLAN-004' }, plan);

		const expectedBanClass = 'class="govuk-notification-banner__heading"';
		const expectedBanHeading = 'Action required: Gateway 2 submission incomplete';

		assert.strictEqual(data.notificationBanner, true);
		assert.ok(html.includes(expectedBanClass), `expected html to contain ${expectedBanClass}`);
		assert.ok(html.includes(expectedBanHeading), `expected html to contain ${expectedBanHeading}`);
	});

	describe('should not render notification banner if not state = action needed', () => {
		const testCases = [
			{
				refNum: 'PLAN-001',
				plan: {
					refNum: 'PLAN-001',
					stage: STAGE.Gateway2,
					status: STATUS.ReadyToStart,
					dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '1 September 2026' }
				}
			},
			{
				refNum: 'PLAN-002',
				plan: {
					refNum: 'PLAN-002',
					stage: STAGE.Gateway2,
					status: STATUS.InProgress,
					dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '1 September 2026' }
				}
			},
			{
				refNum: 'PLAN-003',
				plan: {
					refNum: 'PLAN-003',
					stage: STAGE.Gateway3,
					status: STATUS.WithPINS,
					dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '1 September 2026' }
				}
			},
			{
				refNum: 'PLAN-005',
				plan: {
					refNum: 'PLAN-005',
					stage: STAGE.Examination,
					status: STATUS.Invalid,
					dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '1 September 2026' }
				}
			},
			{
				refNum: 'PLAN-006',
				plan: {
					refNum: 'PLAN-006',
					stage: STAGE.Examination,
					status: STATUS.Completed,
					dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '1 September 2026' }
				}
			}
		];

		for (const { refNum, plan } of testCases) {
			it(`status ${StatusLabel[plan.status]} at stage ${StageLabel[plan.stage]}`, async () => {
				const { data, html } = await renderPlan({ refNum }, plan);

				const expectedBanClass = 'class="govuk-notification-banner__heading"';
				const expectedBanHeading = 'Action required: Gateway 2 submission incomplete';

				assert.strictEqual(data.notificationBanner, false);
				assert.ok(!html.includes(expectedBanClass), `expected html not to contain ${expectedBanClass}`);
				assert.ok(!html.includes(expectedBanHeading), `expected html not to contain ${expectedBanHeading}`);
			});
		}
	});

	it('should render title and reference correctly', async () => {
		const { data, html } = await renderPlan({ refNum: 'PLAN-001' });

		const expectedTitle = 'East Borough Local Plan';
		const expectedRef = 'PLAN-001';

		assert.strictEqual(data.pageTitle, expectedTitle, `expected ${expectedTitle} but got ${data.pageTitle}`);
		assert.ok(html.includes(expectedTitle), `expected html to contain ${expectedTitle}`);
		assert.strictEqual(data.planRef, expectedRef, `expected ${expectedRef} but got ${data.planRef}`);
		assert.ok(html.includes(expectedRef), `expected html to contain ${expectedRef}`);
	});

	it('should render the reference and all authorities in a single summary row', async () => {
		const planLPAs = ['Alpha Council', 'Beta Council', 'Gamma Council'];
		const { data, html } = await renderPlan(
			{ refNum: 'PLAN-001' },
			{
				refNum: 'PLAN-001',
				lpaNames: planLPAs,
				dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '1 September 2026' }
			}
		);
		assert.deepStrictEqual(data.planLPAs, planLPAs);
		assert.strictEqual(data.lpaText, 'Joint local planning authorities');
		const summary = html.match(/<dl\b[\s\S]*?<\/dl>/)?.[0];
		assert.ok(summary, 'expected a summary list');
		assert.match(summary, />\s*Reference\s*<\/dt>/);
		assert.match(summary, />\s*PLAN-001\s*<\/dd>/);
		assert.deepStrictEqual(
			[...summary.matchAll(/<span class="govuk-!-display-block">([^<]+)<\/span>/g)].map((match) => match[1]),
			planLPAs
		);
		assert.ok(!summary.includes('Current stage'));
		assert.ok(!summary.includes('Linked local planning authorities'));
	});

	for (const { label, lpaNames, expectedText, expectedKeyHtml } of [
		{
			label: 'one authority',
			lpaNames: ['Alpha Council'],
			expectedText: 'Local planning authority',
			expectedKeyHtml: 'Local planning authority'
		},
		{
			label: 'two authorities',
			lpaNames: ['Alpha Council', 'Beta Council'],
			expectedText: 'Joint local planning authorities',
			expectedKeyHtml: 'Joint local planning<br>authorities'
		},
		{
			label: 'no authorities',
			lpaNames: [],
			expectedText: 'Local planning authority',
			expectedKeyHtml: 'Local planning authority'
		}
	]) {
		it(`renders the authority row label for ${label}`, async () => {
			const { data, html } = await renderPlan(
				{ refNum: 'PLAN-001' },
				{
					refNum: 'PLAN-001',
					lpaNames,
					dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '1 September 2026' }
				}
			);
			assert.deepStrictEqual(data.planLPAs, lpaNames);
			assert.strictEqual(data.lpaText, expectedText);
			const summary = html.match(/<dl\b[\s\S]*?<\/dl>/)?.[0];
			assert.ok(summary, 'expected a summary list');
			const keyPattern = /<dt class="govuk-summary-list__key">\s*([\s\S]*?)\s*<\/dt>/g;
			const keys = [...summary.matchAll(keyPattern)].map((match) => match[1]);
			assert.deepStrictEqual(keys, ['Reference', expectedKeyHtml]);
			assert.deepStrictEqual(
				[...summary.matchAll(/<span class="govuk-!-display-block">([^<]+)<\/span>/g)].map((match) => match[1]),
				lpaNames
			);
		});
	}

	it('escapes authority names rendered inside the HTML summary value', async () => {
		const { html } = await renderPlan(
			{ refNum: 'PLAN-001' },
			{
				refNum: 'PLAN-001',
				lpaNames: ['<script>alert(1)</script>', 'Alpha & Beta Council'],
				dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '1 September 2026' }
			}
		);
		assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
		assert.ok(html.includes('Alpha &amp; Beta Council'));
		assert.ok(!html.includes('<script>alert(1)</script>'));
	});

	const submissionExpected = 'Submission expected: ';

	for (const { stage, expected } of [
		{ stage: STAGE.Gateway2, expected: [submissionExpected, submissionExpected, submissionExpected] },
		{ stage: STAGE.Gateway3, expected: [submissionExpected, submissionExpected, submissionExpected] },
		{ stage: STAGE.Examination, expected: [submissionExpected, submissionExpected, submissionExpected] }
	]) {
		it(`renders expected submission dates at stage ${stage}`, async () => {
			const { data, html } = await renderPlan(
				{ refNum: 'PLAN-001' },
				{
					refNum: 'PLAN-001',
					stage,
					status: STATUS.ReadyToStart,
					examinationStatus: 'ready-to-start',
					examinationStatusLabel: 'Ready to start',
					dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '1 September 2026' }
				}
			);
			assert.deepStrictEqual([data.dateTextG2, data.dateTextG3, data.dateTextE], expected);
			for (const [index, date] of [data.dateG2, data.dateG3, data.dateE].entries()) {
				assert.ok(html.includes(expected[index] + date));
			}
			assert.ok(!html.includes('Target date:'));
		});
	}

	it('renders submitted and completed dates for the relevant gateway rows', async () => {
		const submittedGateway2 = await renderPlan(
			{ refNum: 'PLAN-001' },
			{
				refNum: 'PLAN-001',
				stage: STAGE.Gateway2,
				status: STATUS.UnderReview,
				dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '1 September 2026' },
				submittedDates: { G2: '15 August 2026' }
			}
		);
		assert.ok(submittedGateway2.html.includes('Submitted: 15 August 2026'));

		const completedGateway3 = await renderPlan(
			{ refNum: 'PLAN-001' },
			{
				refNum: 'PLAN-001',
				stage: STAGE.Examination,
				status: STATUS.ReadyToStart,
				dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '1 September 2026' },
				completedDates: { G2: '2 September 2026', G3: '10 September 2026' }
			}
		);
		assert.strictEqual(completedGateway3.data.dateTextG2, 'Completed: ');
		assert.strictEqual(completedGateway3.data.dateG2, '2 September 2026');
		assert.ok(completedGateway3.html.includes('Completed: 2 September 2026'));
		assert.ok(completedGateway3.html.includes('Completed: 10 September 2026'));
	});

	it('should render Current status tag correctly', async () => {
		const { data, html } = await renderPlan({ refNum: 'PLAN-001' });

		const expectedTags = [
			'<strong class="govuk-tag govuk-tag--green">Ready to start</strong>',
			'<strong class="govuk-tag govuk-tag--blue">In progress</strong>',
			'<strong class="govuk-tag govuk-tag--yellow">With PINS</strong>',
			'<strong class="govuk-tag govuk-tag--red">Action required</strong>',
			'<strong class="govuk-tag govuk-tag--grey">Invalid</strong>',
			'Completed'
		];

		assert.ok(expectedTags.includes(data.planStatus), `Expected one of ${expectedTags} but got ${data.planStatus}`);
		assert.ok(html.includes(data.planStatus), `expected html to contain ${data.planStatus}`);
	});

	it('should expose Gateway 2 through the progress link when ready to start', async () => {
		const { data, html } = await renderPlan({ refNum: 'PLAN-001' });

		const expectedButton = 'Start Gateway 2 submission';

		assert.strictEqual(data.button, expectedButton, `expected ${expectedButton} but got ${data.button}`);
		assert.strictEqual(data.currentApplicationLink, '/manage-local-plans/PLAN-001/gateway-2/declaration');
		assert.ok(
			!html.includes('href="/manage-local-plans/PLAN-001/gateway-2/declaration"'),
			'expected the removed standalone declaration link not to be rendered'
		);
		assert.ok(!html.includes('data-cy="plan-details-action"'), 'expected the standalone action to be removed');
		assert.ok(
			html.includes('class="govuk-link govuk-task-list__link" href="/manage-local-plans/PLAN-001/gateway-2-submission"')
		);
	});

	it('should expose Gateway 3 through the progress link when ready to start', async () => {
		const plan = {
			refNum: 'PLAN-001',
			stage: STAGE.Gateway3,
			status: STATUS.ReadyToStart,
			dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '1 September 2026' }
		};
		const { data, html } = await renderPlan({ refNum: 'PLAN-001' }, plan);

		const expectedButton = 'Start Gateway 3 submission';

		assert.strictEqual(data.button, expectedButton, `expected ${expectedButton} but got ${data.button}`);
		assert.ok(
			html.includes('href="/manage-local-plans/PLAN-001/gateway-3-submission"'),
			'expected action link to point to Gateway 3 submission'
		);
	});

	describe('should not render button if status != ready to start', () => {
		const testCases = [
			{ refNum: 'PLAN-002', status: STATUS.InProgress },
			{ refNum: 'PLAN-003', status: STATUS.WithPINS },
			{ refNum: 'PLAN-004', status: STATUS.ActionNeeded },
			{ refNum: 'PLAN-005', status: STATUS.Invalid },
			{ refNum: 'PLAN-006', status: STATUS.Completed }
		];

		for (const { refNum, status } of testCases) {
			it(`status ${StatusLabel[status]}`, async () => {
				const { data, html } = await renderPlan({ refNum });

				const expectedHTML = `<a href="/manage-local-plans/${encodeURIComponent(refNum)}/gateway-2-submission" class="govuk-button">`;

				assert.strictEqual(data.button, null, `expected null but got ${data.button}`);
				assert.ok(!html.includes(expectedHTML), `expected html not to contain ${expectedHTML}`);
			});
		}
	});

	it('should render task table headings correctly (g1, g2, g3, e)', async () => {
		const { html } = await renderPlan({ refNum: 'PLAN-001' });

		const expectedHeadings = ['Gateway 2', 'Gateway 3', 'Examination'];

		assert.ok(!html.includes('Gateway 1 - self-assessment'));
		assert.ok(!html.includes('advisory check'));
		assert.ok(!html.includes('readiness check'));
		const titlePattern = /govuk-task-list__name-and-hint">\s*<(?:a|div)\b[^>]*>\s*([^<]+?)\s*<\/(?:a|div)>/g;
		const titles = [...html.matchAll(titlePattern)].map((match) => match[1]);
		assert.deepStrictEqual(titles, expectedHeadings);
	});

	it('should render task table links correctly for case 1 (G1 complete)', async () => {
		const { data, html } = await renderPlan({ refNum: 'PLAN-001' });

		const expectedLinks = ['/manage-local-plans/PLAN-001/gateway-2-submission', null, null];
		const links = [data.hrefG2, data.hrefG3, data.hrefE];
		const expectedHTML =
			'class="govuk-link govuk-task-list__link" href="/manage-local-plans/PLAN-001/gateway-2-submission"';

		for (let i = 0; i < expectedLinks.length; i++) {
			assert.strictEqual(expectedLinks[i], links[i], `expected ${expectedLinks[i]} but got ${links[i]}`);
		}

		assert.ok(html.includes(expectedHTML), `expected html to contain ${expectedHTML}`);
	});

	it('should render task tag correctly for case 1 (G1 complete)', async () => {
		const { data, html } = await renderPlan({ refNum: 'PLAN-001' });

		const expectedTags = [
			'<strong class="govuk-tag govuk-tag--green">Ready to start</strong>',
			'Cannot start yet',
			'Cannot start yet'
		];
		const tags = [data.tagG2, data.tagG3, data.tagE];
		const expectedHTML =
			'<div class="govuk-task-list__status" id="task-list-1-status"><strong class="govuk-tag govuk-tag--green">Ready to start</strong></div>';

		for (let i = 0; i < expectedTags.length; i++) {
			assert.deepStrictEqual(tags[i], expectedTags[i], `expected ${expectedTags[i]} but got ${tags[i]}`);
		}

		assert.ok(cleanHtml(html).includes(cleanHtml(expectedHTML)), `expected html to contain ${expectedHTML}`);
	});

	describe('should render task tag correctly for case 1 (G1 complete) if status != 0', () => {
		const testCases = [
			{ refNum: 'PLAN-002', status: STATUS.InProgress },
			{ refNum: 'PLAN-003', status: STATUS.WithPINS },
			{ refNum: 'PLAN-004', status: STATUS.ActionNeeded },
			{ refNum: 'PLAN-005', status: STATUS.Invalid },
			{ refNum: 'PLAN-006', status: STATUS.Completed }
		];

		for (const { refNum, status } of testCases) {
			it(`status ${StatusLabel[status]}`, async () => {
				const plan = {
					refNum,
					stage: STAGE.Gateway2,
					status,
					dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '1 September 2026' }
				};
				const { data } = await renderPlan({ refNum }, plan);

				const expectedTags = [statusTag(status), 'Cannot start yet', 'Cannot start yet'];
				const tags = [data.tagG2, data.tagG3, data.tagE];

				for (let j = 0; j < expectedTags.length; j++) {
					assert.deepStrictEqual(expectedTags[j], tags[j], `expected ${expectedTags[j]} but got ${tags[j]}`);
				}
			});
		}
	});

	it('should render Under review tag and the submitted date for GW2 when status is UnderReview', async () => {
		const plan = {
			refNum: 'PLAN-001',
			stage: STAGE.Gateway2,
			status: STATUS.UnderReview,
			dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '1 September 2026' },
			submittedDates: { G2: '15 August 2026' }
		};
		const { data, html } = await renderPlan({ refNum: 'PLAN-001' }, plan);

		const expectedTag = '<strong class="govuk-tag govuk-tag--yellow">Under review</strong>';
		assert.strictEqual(data.tagG2, expectedTag, `expected ${expectedTag} but got ${data.tagG2}`);
		assert.strictEqual(data.tagG3, 'Cannot start yet', `expected 'Cannot start yet' but got ${data.tagG3}`);
		assert.strictEqual(data.tagE, 'Cannot start yet', `expected 'Cannot start yet' but got ${data.tagE}`);

		assert.strictEqual(data.dateTextG2, 'Submitted: ');

		assert.ok(html.includes('Submitted: 15 August 2026'), 'expected the actual submission date');
		assert.ok(html.includes(expectedTag), 'expected html to contain yellow Under review tag');
	});

	it('should render task table links correctly for case 2 (G1, G2 complete)', async () => {
		const plan = {
			refNum: 'PLAN-001',
			stage: STAGE.Gateway3,
			status: STATUS.ReadyToStart,
			dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '1 September 2026' }
		};
		const { data, html } = await renderPlan({ refNum: 'PLAN-001' }, plan);

		const expectedLinks = [
			'/manage-local-plans/PLAN-001/gateway-2-submission',
			`/manage-local-plans/PLAN-001/gateway-3-submission`,
			null
		];
		const links = [data.hrefG2, data.hrefG3, data.hrefE];
		const expectedGateway2HTML =
			'class="govuk-link govuk-task-list__link" href="/manage-local-plans/PLAN-001/gateway-2-submission"';
		const expectedGateway3HTML =
			'class="govuk-link govuk-task-list__link" href="/manage-local-plans/PLAN-001/gateway-3-submission"';

		for (let i = 0; i < expectedLinks.length; i++) {
			assert.strictEqual(expectedLinks[i], links[i], `expected ${expectedLinks[i]} but got ${links[i]}`);
		}

		assert.ok(html.includes(expectedGateway2HTML), `expected html to contain ${expectedGateway2HTML}`);
		assert.ok(html.includes(expectedGateway3HTML), `expected html to contain ${expectedGateway3HTML}`);
	});

	it('should render task tag correctly for case 2 (G1, G2 complete)', async () => {
		const plan = {
			refNum: 'PLAN-001',
			stage: STAGE.Gateway3,
			status: STATUS.ReadyToStart,
			dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '1 September 2026' }
		};
		const { data, html } = await renderPlan({ refNum: 'PLAN-001' }, plan);

		const expectedTags = [
			'Completed',
			'<strong class="govuk-tag govuk-tag--green">Ready to start</strong>',
			'Cannot start yet'
		];
		const tags = [data.tagG2, data.tagG3, data.tagE];
		const expectedHTML = `<div class="govuk-task-list__status" id="task-list-2-status"><strong class="govuk-tag govuk-tag--green">Ready to start</strong></div>`;

		for (let i = 0; i < expectedTags.length; i++) {
			assert.deepStrictEqual(tags[i], expectedTags[i], `expected ${expectedTags[i]} but got ${tags[i]}`);
		}

		assert.ok(cleanHtml(html).includes(cleanHtml(expectedHTML)), `expected html to contain ${expectedHTML}`);
	});

	it('should render Gateway 2 with its completed date when the report is uploaded', async () => {
		const plan = {
			refNum: 'PLAN-001',
			stage: STAGE.Gateway3,
			status: STATUS.ReadyToStart,
			dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '1 September 2026' },
			completedDates: { G2: '2 September 2026' }
		};
		const { data, html } = await renderPlan({ refNum: 'PLAN-001' }, plan);

		assert.strictEqual(data.tagG2, 'Completed');
		assert.strictEqual(data.dateTextG2, 'Completed: ');
		assert.ok(cleanHtml(html).includes('Gateway 2'), 'expected Gateway 2 row to render');
		assert.ok(cleanHtml(html).includes('Completed: 2 September 2026'), 'expected Gateway 2 date hint');
	});

	it('should not render the Gateway 2 report on the plan page', async () => {
		const plan = {
			refNum: 'PLAN/123456',
			stage: STAGE.Gateway3,
			status: STATUS.ReadyToStart,
			dates: { G1: '7 May 2026', G2: '2 September 2026', G3: '1 August 2026', E: '1 September 2026' },
			gateway2ReportFiles: [
				{
					fileName: 'gateway-2-report.txt',
					documentGuid: 'document-guid-1',
					dateCreated: new Date('2026-09-16T12:39:02.272Z')
				}
			]
		};
		const { html, mockService } = await renderPlan({ refNum: 'PLAN/123456' }, plan);

		assert.ok(!html.includes('data-cy="gateway-2-report-section"'));
		assert.ok(!html.includes('gateway-2-report.txt'));
		assert.strictEqual(mockService.getPlans.mock.callCount(), 1);
	});

	it('should render Gateway 3 as ready to start with a link when the Gateway 2 report has been uploaded', async () => {
		const plan = {
			refNum: 'PLAN-001',
			stage: STAGE.Gateway3,
			status: STATUS.ReadyToStart,
			dates: { G1: '7 May 2026', G2: '2 September 2026', G3: '1 August 2026', E: '1 September 2026' }
		};
		const { data, html } = await renderPlan({ refNum: 'PLAN-001' }, plan);

		assert.strictEqual(data.tagG3, '<strong class="govuk-tag govuk-tag--green">Ready to start</strong>');
		assert.strictEqual(data.hrefG3, '/manage-local-plans/PLAN-001/gateway-3-submission');
		assert.ok(cleanHtml(html).includes('Gateway 3'), 'expected Gateway 3 row to render');
		assert.ok(
			html.includes('href="/manage-local-plans/PLAN-001/gateway-3-submission"'),
			'expected Gateway 3 row to be a hyperlink'
		);
		assert.ok(cleanHtml(html).includes('Ready to start'), 'expected Gateway 3 status to be Ready to start');
	});

	it('should render Under review and the submitted date for Gateway 3', async () => {
		const plan = {
			refNum: 'PLAN-001',
			stage: STAGE.Gateway3,
			status: STATUS.UnderReview,
			dates: { G1: '7 May 2026', G2: '2 September 2026', G3: '1 October 2026', E: '1 November 2026' },
			submittedDates: { G3: '25 September 2026' }
		};
		const { data, html } = await renderPlan({ refNum: 'PLAN-001' }, plan);
		const expectedTag = '<strong class="govuk-tag govuk-tag--yellow">Under review</strong>';

		assert.strictEqual(data.tagG3, expectedTag);
		assert.strictEqual(data.dateTextG3, 'Submitted: ');
		assert.ok(html.includes('Submitted: 25 September 2026'));
		assert.ok(html.includes(expectedTag));
	});

	describe('Gateway 3 link after a resubmission', () => {
		const gateway3Submission = '/manage-local-plans/PLAN-001/gateway-3-submission';
		const gateway3Resubmission = '/manage-local-plans/PLAN-001/gateway-3-resubmission';
		const dates = { G1: '7 May 2026', G2: '2 September 2026', G3: '1 October 2026', E: '1 November 2026' };

		it('links to the resubmission page while a resubmission is under review', async () => {
			const plan = {
				refNum: 'PLAN-001',
				stage: STAGE.Gateway3,
				status: STATUS.UnderReview,
				gateway3SubmissionCount: 2,
				dates
			};
			const { data, html } = await renderPlan({ refNum: 'PLAN-001' }, plan);

			assert.strictEqual(data.hrefG3, gateway3Resubmission);
			assert.strictEqual(data.currentApplicationLink, gateway3Resubmission);
			assert.ok(html.includes(`href="${gateway3Resubmission}"`), 'expected Gateway 3 row to link to resubmission');
		});

		it('keeps linking to the initial submission page when there is only one submission', async () => {
			const plan = {
				refNum: 'PLAN-001',
				stage: STAGE.Gateway3,
				status: STATUS.UnderReview,
				gateway3SubmissionCount: 1,
				dates
			};
			const { data } = await renderPlan({ refNum: 'PLAN-001' }, plan);

			assert.strictEqual(data.hrefG3, gateway3Submission);
			assert.strictEqual(data.currentApplicationLink, gateway3Submission);
		});

		it('links to the resubmission page when resubmission is required', async () => {
			const plan = {
				refNum: 'PLAN-001',
				stage: STAGE.Gateway3,
				status: STATUS.ResubmissionRequired,
				gateway3SubmissionCount: 2,
				dates
			};
			const { data } = await renderPlan({ refNum: 'PLAN-001' }, plan);

			assert.strictEqual(data.hrefG3, gateway3Resubmission);
			assert.strictEqual(data.currentApplicationLink, gateway3Resubmission);
		});

		it('links completed Gateway 3 to the resubmission page in examination when it was resubmitted', async () => {
			const plan = {
				refNum: 'PLAN-001',
				stage: STAGE.Examination,
				status: STATUS.ReadyToStart,
				examinationStatus: 'ready-to-start',
				examinationStatusLabel: 'Ready to start',
				gateway3SubmissionCount: 3,
				dates
			};
			const { data } = await renderPlan({ refNum: 'PLAN-001' }, plan);

			assert.strictEqual(data.tagG3, 'Completed');
			assert.strictEqual(data.hrefG3, gateway3Resubmission);
			assert.strictEqual(data.currentApplicationLink, '/manage-local-plans/PLAN-001/examination');
		});

		it('links completed Gateway 3 to the initial submission page in examination when it was not resubmitted', async () => {
			const plan = {
				refNum: 'PLAN-001',
				stage: STAGE.Examination,
				status: STATUS.ReadyToStart,
				examinationStatus: 'ready-to-start',
				examinationStatusLabel: 'Ready to start',
				gateway3SubmissionCount: 1,
				dates
			};
			const { data } = await renderPlan({ refNum: 'PLAN-001' }, plan);

			assert.strictEqual(data.hrefG3, gateway3Submission);
		});
	});

	describe('should render task tag correctly for case 2 (G1, G2 complete) if status != 0', () => {
		const testCases = [
			{ refNum: 'PLAN-002', status: STATUS.InProgress },
			{ refNum: 'PLAN-003', status: STATUS.WithPINS },
			{ refNum: 'PLAN-004', status: STATUS.ActionNeeded },
			{ refNum: 'PLAN-005', status: STATUS.Invalid },
			{ refNum: 'PLAN-006', status: STATUS.Completed }
		];

		for (const { refNum, status } of testCases) {
			it(`status ${StatusLabel[status]}`, async () => {
				const plan = {
					refNum,
					stage: STAGE.Gateway3,
					status,
					dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '1 September 2026' }
				};
				const { data } = await renderPlan({ refNum }, plan);

				const expectedTags = ['Completed', statusTag(status), 'Cannot start yet'];
				const tags = [data.tagG2, data.tagG3, data.tagE];

				for (let j = 0; j < expectedTags.length; j++) {
					assert.deepStrictEqual(expectedTags[j], tags[j], `expected ${expectedTags[j]} but got ${tags[j]}`);
				}
			});
		}
	});

	it('should render task table links correctly for case 3 (G1, G2, G3 complete)', async () => {
		const plan = {
			refNum: 'PLAN-001',
			stage: STAGE.Examination,
			status: STATUS.ReadyToStart,
			examinationStatus: 'ready-to-start',
			examinationStatusLabel: 'Ready to start',
			dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '1 September 2026' }
		};
		const { data, html } = await renderPlan({ refNum: 'PLAN-001' }, plan);

		const expectedLinks = [
			'/manage-local-plans/PLAN-001/gateway-2-submission',
			`/manage-local-plans/PLAN-001/gateway-3-submission`,
			`/manage-local-plans/PLAN-001/examination`
		];
		const links = [data.hrefG2, data.hrefG3, data.hrefE];
		const expectedHTML =
			'class="govuk-link govuk-task-list__link" href="/manage-local-plans/PLAN-001/gateway-2-submission"';

		for (let i = 0; i < expectedLinks.length; i++) {
			assert.strictEqual(expectedLinks[i], links[i], `expected ${expectedLinks[i]} but got ${links[i]}`);
		}

		assert.ok(html.includes(expectedHTML), `expected html to contain ${expectedHTML}`);
	});

	it('should render task tag correctly for case 3 (G1, G2, G3 complete)', async () => {
		const plan = {
			refNum: 'PLAN-001',
			stage: STAGE.Examination,
			status: STATUS.ReadyToStart,
			examinationStatus: 'ready-to-start',
			examinationStatusLabel: 'Ready to start',
			dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '1 September 2026' }
		};
		const { data, html } = await renderPlan({ refNum: 'PLAN-001' }, plan);

		const expectedTags = [
			'Completed',
			'Completed',
			'<strong class="govuk-tag govuk-tag--green">Ready to start</strong>'
		];
		const tags = [data.tagG2, data.tagG3, data.tagE];
		const expectedHTML = `<div class="govuk-task-list__status" id="task-list-3-status"><strong class="govuk-tag govuk-tag--green">Ready to start</strong></div>`;

		for (let i = 0; i < expectedTags.length; i++) {
			assert.deepStrictEqual(tags[i], expectedTags[i], `expected ${expectedTags[i]} but got ${tags[i]}`);
		}

		assert.ok(cleanHtml(html).includes(cleanHtml(expectedHTML)), `expected html to contain ${expectedHTML}`);
	});

	describe('should render task tag correctly for case 3 (G1, G2, G3 complete) if status != 0', () => {
		const testCases = [
			{ refNum: 'PLAN-002', status: STATUS.InProgress, examinationStatus: 'in-progress', label: 'In progress' },
			{ refNum: 'PLAN-003', status: STATUS.WithPINS, examinationStatus: 'submitted', label: 'Submitted' },
			{ refNum: 'PLAN-004', status: STATUS.ActionNeeded, examinationStatus: 'paused', label: 'Paused' },
			{ refNum: 'PLAN-005', status: STATUS.Invalid, examinationStatus: 'report-issued', label: 'Report issued' }
		];

		for (const { refNum, status, examinationStatus, label } of testCases) {
			it(`status ${StatusLabel[status]}`, async () => {
				const plan = {
					refNum,
					stage: STAGE.Examination,
					status,
					examinationStatus,
					examinationStatusLabel: label,
					dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '1 September 2026' }
				};
				const { data } = await renderPlan({ refNum }, plan);

				const expectedTags = [
					'Completed',
					'Completed',
					`<strong class="govuk-tag ${examinationStatus === 'submitted' ? 'govuk-tag--yellow' : examinationStatus === 'paused' ? 'govuk-tag--grey' : 'govuk-tag--blue'}">${label}</strong>`
				];
				const tags = [data.tagG2, data.tagG3, data.tagE];

				for (let j = 0; j < expectedTags.length; j++) {
					assert.deepStrictEqual(expectedTags[j], tags[j], `expected ${expectedTags[j]} but got ${tags[j]}`);
				}
			});
		}
	});

	it('shows a yellow Submitted examination tag and the actual examination submission date', async () => {
		const plan = {
			refNum: 'PLAN-003',
			stage: STAGE.Examination,
			status: STATUS.WithPINS,
			examinationStatus: 'submitted',
			examinationStatusLabel: 'Submitted',
			dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '21 October 2026' },
			submittedDates: { E: '24 October 2026' }
		};

		const { data, html } = await renderPlan({ refNum: 'PLAN-003' }, plan);

		assert.equal(data.dateTextE, 'Submitted: ');
		assert.equal(data.tagE, '<strong class="govuk-tag govuk-tag--yellow">Submitted</strong>');
		assert.ok(html.includes('Submitted: 24 October 2026'));
		assert.ok(cleanHtml(html).includes('<strong class="govuk-tag govuk-tag--yellow">Submitted</strong>'));
	});

	it('shows a yellow In examination tag and the actual examination submission date', async () => {
		const plan = {
			refNum: 'PLAN-004',
			stage: STAGE.Examination,
			status: STATUS.WithPINS,
			examinationStatus: 'in-examination',
			examinationStatusLabel: 'In examination',
			dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '21 October 2026' },
			submittedDates: { E: '24 October 2026' }
		};

		const { data, html } = await renderPlan({ refNum: 'PLAN-004' }, plan);

		assert.equal(data.dateTextE, 'Submitted: ');
		assert.equal(data.tagE, '<strong class="govuk-tag govuk-tag--yellow">In examination</strong>');
		assert.ok(html.includes('Submitted: 24 October 2026'));
		assert.ok(cleanHtml(html).includes('<strong class="govuk-tag govuk-tag--yellow">In examination</strong>'));
	});

	it('shows the grey Paused tag and pause date while retaining read-only access to submitted information', async () => {
		const plan = {
			refNum: 'PLAN-004',
			stage: STAGE.Examination,
			status: STATUS.WithPINS,
			examinationStatus: 'paused',
			examinationStatusLabel: 'Paused',
			pause: { startDate: '15 November 2026', restartDate: null },
			dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '21 October 2026' }
		};

		const { data, html } = await renderPlan({ refNum: 'PLAN-004' }, plan);

		assert.equal(data.tagE, '<strong class="govuk-tag govuk-tag--grey">Paused</strong>');
		assert.equal(data.button, null);
		assert.equal(data.hrefE, '/manage-local-plans/PLAN-004/examination');
		assert.ok(cleanHtml(html).includes('Paused: 15 November 2026'));
		assert.ok(!cleanHtml(html).includes('Due to restart'));
	});

	it('does not show a restart date in the pause caption', async () => {
		const plan = {
			refNum: 'PLAN-004',
			stage: STAGE.Examination,
			status: STATUS.WithPINS,
			examinationStatus: 'paused',
			examinationStatusLabel: 'Paused',
			pause: { startDate: '15 November 2026', restartDate: '20 November 2026' },
			dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '21 October 2026' }
		};

		const { html } = await renderPlan({ refNum: 'PLAN-004' }, plan);

		assert.ok(cleanHtml(html).includes('Paused: 15 November 2026'));
		assert.ok(!cleanHtml(html).includes('Due to restart'));
		assert.ok(!cleanHtml(html).includes('20 November 2026'));
	});

	it('shows a blue Report issued tag and the BO report issue date', async () => {
		const plan = {
			refNum: 'PLAN-005',
			stage: STAGE.Examination,
			status: STATUS.WithPINS,
			examinationStatus: 'report-issued',
			examinationStatusLabel: 'Report issued',
			dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '20 October 2026' },
			submittedDates: { E: '18 September 2026' }
		};

		const { data, html } = await renderPlan({ refNum: 'PLAN-005' }, plan);

		assert.equal(data.dateTextE, 'Report issued: ');
		assert.equal(data.tagE, '<strong class="govuk-tag govuk-tag--blue">Report issued</strong>');
		assert.ok(html.includes('Report issued: 20 October 2026'));
		assert.ok(!html.includes('Submitted: 18 September 2026'));
		assert.ok(cleanHtml(html).includes('<strong class="govuk-tag govuk-tag--blue">Report issued</strong>'));
	});

	it('should render task table links correctly for case 3 p2 (G1, G2, G3, E complete)', async () => {
		const plan = {
			refNum: 'PLAN-001',
			stage: STAGE.Examination,
			status: STATUS.Completed,
			examinationStatus: 'plan-adopted',
			examinationStatusLabel: 'Plan adopted',
			dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '1 September 2026' }
		};
		const { data, html } = await renderPlan({ refNum: 'PLAN-001' }, plan);
		assert.strictEqual(data.planStatus, '<strong class="govuk-tag govuk-tag--purple">Plan adopted</strong>');

		const expectedLinks = [
			'/manage-local-plans/PLAN-001/gateway-2-submission',
			'/manage-local-plans/PLAN-001/gateway-3-submission',
			'/manage-local-plans/PLAN-001/examination'
		];
		const links = [data.hrefG2, data.hrefG3, data.hrefE];
		const expectedHTML =
			'class="govuk-link govuk-task-list__link" href="/manage-local-plans/PLAN-001/gateway-2-submission"';

		for (let i = 0; i < expectedLinks.length; i++) {
			assert.strictEqual(expectedLinks[i], links[i], `expected ${expectedLinks[i]} but got ${links[i]}`);
		}

		assert.ok(html.includes(expectedHTML), `expected html to contain ${expectedHTML}`);
	});

	it('should render task tag correctly for case 3 p2 (G1, G2, G3, E complete)', async () => {
		const plan = {
			refNum: 'PLAN-001',
			stage: STAGE.Examination,
			status: STATUS.Completed,
			examinationStatus: 'plan-adopted',
			examinationStatusLabel: 'Plan adopted',
			dates: { G1: '7 May 2026', G2: '21 July 2026', G3: '1 August 2026', E: '20 October 2026' },
			submittedDates: { E: '18 September 2026' }
		};
		const { data, html } = await renderPlan({ refNum: 'PLAN-001' }, plan);

		assert.strictEqual(data.dateTextE, 'Adopted: ');
		assert.strictEqual(data.dateE, '20 October 2026');
		assert.ok(html.includes('Adopted: 20 October 2026'));
		assert.ok(!html.includes('Submitted: 18 September 2026'));

		const expectedTags = [
			'Completed',
			'Completed',
			'<strong class="govuk-tag govuk-tag--purple">Plan adopted</strong>'
		];
		const tags = [data.tagG2, data.tagG3, data.tagE];

		for (let i = 0; i < expectedTags.length; i++) {
			assert.deepStrictEqual(tags[i], expectedTags[i], `expected ${expectedTags[i]} but got ${tags[i]}`);
		}
	});

	it('should not render the removed assessment tabs', async () => {
		const { html } = await renderPlan({ refNum: 'PLAN-001' });
		assert.ok(!html.includes('Assessment information'));
		assert.ok(!html.includes('govuk-tabs__tab'));
	});

	it('should return 404 when plan is not found', async () => {
		const { planPage, mockRes, mockReq, logger } = initialiseTest({ refNum: 'PLAN-999' });
		await planPage(mockReq, mockRes);

		assert.strictEqual(logger.warn.mock.callCount(), 1);
		assert.deepStrictEqual(logger.warn.mock.calls[0].arguments, [{ planRef: 'PLAN-999' }, 'Plan not found']);
		assert.strictEqual(mockRes.status.mock.calls[0].arguments[0], 404);
		assert.strictEqual(mockRes.render.mock.callCount(), 1);
		assert.strictEqual(mockRes.render.mock.calls[0].arguments[0], 'views/static/error/404-error');
	});

	it('should return 404 when plan exists but is invalid', async () => {
		const plan = {
			refNum: 'PLAN-001',
			title: 'Error Plan',
			stage: 999,
			status: 999
		};

		const { planPage, mockRes, mockReq } = initialiseTest({ refNum: 'PLAN-001' }, plan);
		await planPage(mockReq, mockRes);

		assert.strictEqual(mockRes.status.mock.calls[0].arguments[0], 404);
		assert.strictEqual(mockRes.render.mock.callCount(), 1);
		assert.strictEqual(mockRes.render.mock.calls[0].arguments[0], 'views/static/error/404-error');
	});
});
