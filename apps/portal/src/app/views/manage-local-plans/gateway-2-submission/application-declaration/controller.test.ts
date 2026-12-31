import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import { buildGetDeclarationPage, buildPostDeclarationPage } from './controller.ts';
import { gateway2FileUploadQuestionConfigs } from '../controller.ts';
import type { PortalService } from '#service';
import {
	SUBMISSION_FAILURE_VIEW_PATH,
	type SubmissionFailureViewData
} from '../../../static/error/submission-failure.ts';
import { configureNunjucks } from '../../../../nunjucks.ts';

const VIEW_PATH = 'views/manage-local-plans/gateway-2-submission/application-declaration/application-declaration.njk';
process.env.SESSION_SECRET = 'not-a-real-secret';
process.env.GOV_NOTIFY_AUTH_CODE_TEMPLATE_ID = 'abc';
process.env.GOV_NOTIFY_GW2_SUBMISSION_TEMPLATE_ID = '123';
process.env.GOV_NOTIFY_GW2_SUBMISSION_CO_TEMPLATE_ID = '456';
process.env.GOV_NOTIFY_API_KEY = 'xyz';
process.env.LOCAL_PLANS_TEAM_EMAIL = 'team@email.co.uk';
// portal does not set PORTAL_URL, so its emails are sent without a portal login link
delete process.env.PORTAL_URL;

const LPA_TEMPLATE_ID = '123';
const CO_TEMPLATE_ID = '456';
const SUBMITTER_EMAIL = 'submitter@example.com';
const CASE_OFFICER_ID = 'officer-entra-id';
const CASE_OFFICER_EMAIL = 'jane.officer@planninginspectorate.gov.uk';

function createReq(overrides: { params?: Record<string, string>; body?: Record<string, unknown> } = {}) {
	const req = {
		params: { planReference: 'PLAN-123456', ...overrides.params },
		body: overrides.body ?? {},
		session: { isAuthenticated: true, authenticatedEmail: SUBMITTER_EMAIL }
	} as unknown as Request;

	const renderCalls: Array<[string, unknown?]> = [];
	const redirectCalls: string[] = [];

	const res = {
		locals: {},
		render(view: string, model?: unknown) {
			renderCalls.push([view, model]);
			return this;
		},
		redirect(url: string) {
			redirectCalls.push(url);
			return this;
		},
		status(code: number) {
			return this;
		},
		send(body: unknown) {
			return this;
		}
	} as unknown as Response;

	return { req, res, renderCalls, redirectCalls };
}

function createMockService() {
	const infoCalls: string[] = [];
	const errorCalls: string[] = [];
	const sendCalls: Array<{ templateId: string; to: string; options?: unknown }> = [];

	return {
		logger: {
			info(msg: string) {
				infoCalls.push(msg);
			},
			error(msg: string) {
				errorCalls.push(msg);
			},
			warn: mock.fn()
		},
		db: {
			case: {
				findUnique: async () => {
					return {
						id: 'case-1',
						caseOfficer: CASE_OFFICER_ID,
						planType: 'local-plan',
						lpas: [{ lpaName: 'Test Planning Authority' }],
						contacts: [
							{
								email: 'lpa@example.com',
								lpa: { lpaCode: 'TEST', lpaName: 'Test Planning Authority' }
							}
						]
					};
				},
				update: mock.fn(async () => ({}))
			},
			gateway2Info: {
				update: mock.fn(async () => ({}))
			},
			documentSet: {
				findMany: mock.fn(async ({ where }: { where: { folderName: { in: string[] } } }) =>
					where.folderName.in.map((folderName) => ({ id: `ds-${folderName}`, folderName }))
				)
			},
			document: {
				updateMany: mock.fn(async () => ({ count: 0 }))
			},
			$transaction: mock.fn(async (queries: Promise<unknown>[]) => Promise.all(queries))
		},
		notifyClient: {
			sendEmail: async (templateId: string, to: string, options?: unknown) => {
				sendCalls.push({ templateId, to, options });
				return { id: 'mock-notify-id' };
			}
		},
		entraClient: {
			getUserEmail: async (userId: string) => (userId === CASE_OFFICER_ID ? CASE_OFFICER_EMAIL : undefined)
		},
		infoCalls,
		errorCalls,
		sendCalls
	} as unknown as PortalService & { infoCalls: string[]; errorCalls: string[]; sendCalls: any[] };
}

function sendCallsFor(service: ReturnType<typeof createMockService>, templateId: string) {
	return service.sendCalls.filter((call) => call.templateId === templateId);
}

describe('buildGetDeclarationPage', () => {
	it('renders the declaration page with correct view data', async () => {
		const handler = buildGetDeclarationPage();
		const { req, res, renderCalls } = createReq();

		await handler(req, res);

		assert.equal(renderCalls.length, 1);
		assert.equal(renderCalls[0][0], VIEW_PATH);
		const model = renderCalls[0][1] as Record<string, unknown>;
		assert.equal(model.pageTitle, "Are you sure you're ready to submit?");
		assert.equal(model.pageHeading, "Are you sure you're ready to submit?");
		assert.equal(model.backLinkUrl, '/manage-local-plans/PLAN-123456/gateway-2-submission');
		assert.equal(model.goBackUrl, model.backLinkUrl);
	});

	it('renders the declaration confirmation content and return link', async () => {
		const { req, res, renderCalls } = createReq();
		await buildGetDeclarationPage()(req, res);

		const html = configureNunjucks().render(VIEW_PATH, {
			...(renderCalls[0][1] as Record<string, unknown>),
			_csrf: 'test-csrf-token',
			config: {
				styleFile: 'style.css',
				headerTitle: 'Submit your plan for examination',
				footerLinks: [],
				primaryNavigationLinks: []
			}
		});

		assert.ok(html.includes('Are you sure you&#39;re ready to submit?'));
		assert.ok(html.includes("This can't be undone."));
		assert.ok(html.includes('Yes, confirm submission'));
		assert.ok(html.includes('No, go back'));
		assert.ok(html.includes('href="/manage-local-plans/PLAN-123456/gateway-2-submission"'));
		assert.ok(html.includes('name="_csrf" value="test-csrf-token"'));
		assert.ok(!html.includes('type="checkbox"'));
	});
});

describe('buildPostDeclarationPage', () => {
	it('submits without checkbox input and redirects to confirmation', async () => {
		const service = createMockService();
		const handler = buildPostDeclarationPage(service);
		const { req, res, redirectCalls, renderCalls } = createReq();

		await handler(req, res);

		assert.equal(redirectCalls.length, 1);
		assert.equal(redirectCalls[0], '/manage-local-plans/PLAN-123456/gateway-2/confirmation');
		assert.equal(renderCalls.length, 0);
		assert.equal(res.locals.submissionCompleted, true);

		const lpaCalls = sendCallsFor(service, LPA_TEMPLATE_ID);
		assert.equal(lpaCalls.length, 1);
		assert.equal(lpaCalls[0].to, SUBMITTER_EMAIL);
		assert.deepEqual(lpaCalls[0].options.personalisation, {
			plan_ref: 'PLAN-123456',
			authority_name: 'Test Planning Authority',
			plan_type: 'Local Plan',
			team_email_address: 'team@email.co.uk',
			contact_info: 'If you need to contact us, call 0303 444 5000'
		});
		assert.equal(lpaCalls[0].options.reference, 'gateway-2-submission:PLAN-123456');
		assert.equal(service.errorCalls.length, 0);
	});

	it('sends the CO email only to the case officer with the gateway 2 submission CO template', async () => {
		const service = createMockService();
		const { req, res } = createReq();

		await buildPostDeclarationPage(service)(req, res);

		const coCalls = sendCallsFor(service, CO_TEMPLATE_ID);
		assert.equal(coCalls.length, 1);
		assert.equal(coCalls[0].to, CASE_OFFICER_EMAIL);
		assert.equal(coCalls[0].options.reference, 'gateway-2-submission:PLAN-123456');
		assert.equal(coCalls[0].options.personalisation.plan_ref, 'PLAN-123456');
		assert.equal(service.sendCalls.length, 2);
	});

	it('does not send the LPA email to the case contacts when the submitter is not one of them', async () => {
		const service = createMockService();
		const { req, res } = createReq();

		await buildPostDeclarationPage(service)(req, res);

		assert.deepEqual(
			sendCallsFor(service, LPA_TEMPLATE_ID).map((call) => call.to),
			[SUBMITTER_EMAIL]
		);
	});

	it('still completes the submission when the LPA email cannot be sent', async () => {
		const templateId = process.env.GOV_NOTIFY_GW2_SUBMISSION_TEMPLATE_ID;
		delete process.env.GOV_NOTIFY_GW2_SUBMISSION_TEMPLATE_ID;
		try {
			const service = createMockService();
			const { req, res, redirectCalls, renderCalls } = createReq();

			await buildPostDeclarationPage(service)(req, res);

			assert.equal(redirectCalls[0], '/manage-local-plans/PLAN-123456/gateway-2/confirmation');
			assert.equal(renderCalls.length, 0);
			assert.equal(res.locals.submissionCompleted, true);
			assert.equal(sendCallsFor(service, LPA_TEMPLATE_ID).length, 0);
			assert.equal(sendCallsFor(service, CO_TEMPLATE_ID).length, 1);
			assert.equal(service.errorCalls.length, 1);
		} finally {
			process.env.GOV_NOTIFY_GW2_SUBMISSION_TEMPLATE_ID = templateId;
		}
	});

	it('still sends the LPA email when the CO email cannot be sent', async () => {
		const templateId = process.env.GOV_NOTIFY_GW2_SUBMISSION_CO_TEMPLATE_ID;
		delete process.env.GOV_NOTIFY_GW2_SUBMISSION_CO_TEMPLATE_ID;
		try {
			const service = createMockService();
			const { req, res, redirectCalls } = createReq();

			await buildPostDeclarationPage(service)(req, res);

			assert.equal(redirectCalls[0], '/manage-local-plans/PLAN-123456/gateway-2/confirmation');
			assert.equal(sendCallsFor(service, LPA_TEMPLATE_ID).length, 1);
			assert.equal(sendCallsFor(service, CO_TEMPLATE_ID).length, 0);
			assert.equal(service.errorCalls.length, 1);
		} finally {
			process.env.GOV_NOTIFY_GW2_SUBMISSION_CO_TEMPLATE_ID = templateId;
		}
	});

	it('still completes the submission when a Notify send fails', async () => {
		const service = createMockService();
		service.notifyClient.sendEmail = async () => {
			throw new Error('Notify unavailable');
		};
		const { req, res, redirectCalls } = createReq();

		await buildPostDeclarationPage(service)(req, res);

		assert.equal(redirectCalls[0], '/manage-local-plans/PLAN-123456/gateway-2/confirmation');
		// one failure logged for the LPA email and one for the CO email
		assert.equal(service.errorCalls.length, 2);
	});

	it('commits the temporary Gateway 2 documents in the same transaction as the submission', async () => {
		const service = createMockService();
		const handler = buildPostDeclarationPage(service);
		const { req, res } = createReq();

		await handler(req, res);

		const db = service.db as any;
		const folderNames = gateway2FileUploadQuestionConfigs.map((questionConfig) => questionConfig.url);
		assert.deepEqual(db.documentSet.findMany.mock.calls[0].arguments[0].where.folderName.in, [...new Set(folderNames)]);
		assert.equal(db.$transaction.mock.callCount(), 1);
		assert.equal(db.$transaction.mock.calls[0].arguments[0].length, 3);
		const submissionDate = db.case.update.mock.calls[0].arguments[0].data.submissionDate;
		assert.ok(submissionDate instanceof Date);
		assert.deepEqual(db.gateway2Info.update.mock.calls[0].arguments[0], {
			where: { caseId: 'case-1' },
			data: { actualDate: submissionDate }
		});
		assert.deepEqual(db.document.updateMany.mock.calls[0].arguments[0], {
			where: {
				caseId: 'case-1',
				documentSetId: { in: [...new Set(folderNames)].map((folderName) => `ds-${folderName}`) },
				isTemp: true,
				isDeleted: false
			},
			data: { isTemp: false }
		});
	});

	it('renders the submission failure page without submitting or emailing when the document set lookup fails', async () => {
		const service = createMockService();
		const db = service.db as any;
		db.documentSet.findMany.mock.mockImplementation(async () => []);
		const handler = buildPostDeclarationPage(service);
		const { req, res, redirectCalls, renderCalls } = createReq();
		const statusCalls: number[] = [];
		const sendCalls: unknown[] = [];
		res.status = ((code: number) => {
			statusCalls.push(code);
			return res;
		}) as Response['status'];
		res.send = ((body: unknown) => {
			sendCalls.push(body);
			return res;
		}) as Response['send'];

		await handler(req, res);

		assert.deepEqual(statusCalls, [500]);
		assert.deepEqual(sendCalls, []);
		assert.equal(renderCalls.length, 1);
		assert.equal(renderCalls[0][0], SUBMISSION_FAILURE_VIEW_PATH);
		assert.equal((renderCalls[0][1] as Record<string, unknown>).planOverviewUrl, '/manage-local-plans/PLAN-123456');
		assert.equal(redirectCalls.length, 0);
		assert.equal(db.$transaction.mock.callCount(), 0);
		assert.equal(service.sendCalls.length, 0);
		assert.equal(service.errorCalls.length, 1);
	});
});

describe('buildPostDeclarationPage - submission failures', () => {
	function createFailureReq() {
		const req = {
			params: { planReference: 'PLAN-123456' },
			body: { declaration: ['informationTrue', 'privacyNotice'] }
		} as unknown as Request;

		const renderCalls: Array<[string, SubmissionFailureViewData]> = [];
		const redirectCalls: string[] = [];
		const statusCalls: number[] = [];

		const res = {
			locals: {},
			render(view: string, model: SubmissionFailureViewData) {
				renderCalls.push([view, model]);
				return this;
			},
			redirect(url: string) {
				redirectCalls.push(url);
				return this;
			},
			status(code: number) {
				statusCalls.push(code);
				return this;
			},
			send() {
				return this;
			}
		} as unknown as Response;

		return { req, res, renderCalls, redirectCalls, statusCalls };
	}

	function assertSubmissionFailurePage(renderCalls: Array<[string, SubmissionFailureViewData]>, statusCalls: number[]) {
		assert.deepEqual(statusCalls, [500]);
		assert.equal(renderCalls.length, 1);
		assert.equal(renderCalls[0][0], SUBMISSION_FAILURE_VIEW_PATH);
		assert.equal(renderCalls[0][1].pageHeading, 'Sorry, there is a problem with the service');
		assert.equal(renderCalls[0][1].planOverviewUrl, '/manage-local-plans/PLAN-123456');
	}

	it('renders the failed submission page when the case lookup fails', async () => {
		const service = createMockService();
		service.db.case.findUnique = async () => {
			throw new Error('database unavailable');
		};
		const { req, res, renderCalls, redirectCalls, statusCalls } = createFailureReq();

		await buildPostDeclarationPage(service)(req, res, () => {});

		assert.equal(redirectCalls.length, 0);
		assertSubmissionFailurePage(renderCalls, statusCalls);
	});

	it('renders the failed submission page when no case is found', async () => {
		const service = createMockService();
		service.db.case.findUnique = async () => null;
		const { req, res, renderCalls, redirectCalls, statusCalls } = createFailureReq();

		await buildPostDeclarationPage(service)(req, res, () => {});

		assert.equal(redirectCalls.length, 0);
		assertSubmissionFailurePage(renderCalls, statusCalls);
	});

	it('renders the failed submission page when recording the submission fails', async () => {
		const service = createMockService();
		service.db.$transaction = async () => {
			throw new Error('database unavailable');
		};
		const { req, res, renderCalls, redirectCalls, statusCalls } = createFailureReq();

		await buildPostDeclarationPage(service)(req, res, () => {});

		assert.equal(redirectCalls.length, 0);
		assertSubmissionFailurePage(renderCalls, statusCalls);
		assert.equal(res.locals.submissionCompleted, undefined);
	});
});
