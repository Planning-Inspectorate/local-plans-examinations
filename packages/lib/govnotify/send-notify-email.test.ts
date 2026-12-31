// @ts-nocheck

import { mockLogger } from '@planning-inspectorate/core/testing';
import assert from 'node:assert';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { DEFAULT_CONTACT_INFO, formatPlanType, sendNotifyEmail, templateEnvVarName } from './send-notify-email.ts';

const reference = 'PLAN-123';

const testEnv = {
	GOV_NOTIFY_DISABLED: 'false',
	GOV_NOTIFY_GW3_PASS_TEMPLATE_ID: 'template-1',
	PORTAL_URL: 'https://portal.example.com',
	LOCAL_PLANS_TEAM_EMAIL: 'env-team@example.com'
};

const caseRecord = {
	planType: 'local-plan',
	lpas: [{ lpaName: 'Bristol' }, { lpaName: 'Bath' }],
	contacts: [{ email: 'a@example.com' }, { email: ' a@example.com ' }, { email: 'b@example.com' }]
};

function createService({ record = caseRecord, notifyClient = { sendEmail: mock.fn(async () => {}) }, ...rest } = {}) {
	return {
		db: { case: { findUnique: mock.fn(async () => record) } },
		logger: mockLogger(),
		notifyClient,
		...rest
	};
}

describe('sendNotifyEmail', () => {
	const previousEnv = new Map();
	beforeEach(() => {
		for (const [key, value] of Object.entries(testEnv)) {
			previousEnv.set(key, process.env[key]);
			process.env[key] = value;
		}
	});
	afterEach(() => {
		for (const [key, value] of previousEnv) {
			if (value === undefined) delete process.env[key];
			else process.env[key] = value;
		}
	});

	it('emails each unique case contact with the case personalisation', async () => {
		const service = createService({ localPlansTeamEmail: 'team@example.com' });

		await sendNotifyEmail(service, reference, 'gw3Pass');

		const calls = service.notifyClient.sendEmail.mock.calls.map((c) => c.arguments);
		assert.deepStrictEqual(
			calls.map(([templateId, email]) => [templateId, email]),
			[
				['template-1', 'a@example.com'],
				['template-1', 'b@example.com']
			]
		);
		assert.deepStrictEqual(calls[0][2], {
			reference: `gw3Pass:${reference}`,
			personalisation: {
				portalLoginURL: 'https://portal.example.com/login',
				plan_ref: reference,
				authority_name: 'Bristol, Bath',
				plan_type: 'Local Plan',
				team_email_address: 'team@example.com',
				contact_info: DEFAULT_CONTACT_INFO
			}
		});
		assert.strictEqual(service.logger.info.mock.calls[0].arguments[1], 'Notify email sent');
	});

	it('uses the given recipients, Notify reference, log messages and personalisation overrides', async () => {
		const service = createService();

		await sendNotifyEmail(service, reference, 'gw3Pass', {
			recipients: ['inspector@example.com'],
			notifyReference: 'create-case:PLAN-123',
			logMessages: { emailSent: 'sent', failedToSend: 'failed' },
			personalisation: { contact_info: 'call us', extra: 'x' }
		});

		assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 1);
		const [, email, options] = service.notifyClient.sendEmail.mock.calls[0].arguments;
		assert.strictEqual(email, 'inspector@example.com');
		assert.strictEqual(options.reference, 'create-case:PLAN-123');
		assert.strictEqual(options.personalisation.contact_info, 'call us');
		assert.strictEqual(options.personalisation.extra, 'x');
		assert.strictEqual(service.logger.info.mock.calls[0].arguments[1], 'sent');
	});

	it('falls back to the LOCAL_PLANS_TEAM_EMAIL env var for the team email', async () => {
		const service = createService();

		await sendNotifyEmail(service, reference, 'gw3Pass');

		const { personalisation } = service.notifyClient.sendEmail.mock.calls[0].arguments[2];
		assert.strictEqual(personalisation.team_email_address, 'env-team@example.com');
	});

	it('does nothing when there is no notify client', async () => {
		const service = createService({ notifyClient: null });

		await sendNotifyEmail(service, reference, 'gw3Pass');

		assert.strictEqual(service.logger.warn.mock.callCount(), 1);
		assert.strictEqual(service.db.case.findUnique.mock.callCount(), 0);
	});

	it('does nothing when Notify is disabled', async () => {
		process.env.GOV_NOTIFY_DISABLED = 'true';
		const service = createService();

		await sendNotifyEmail(service, reference, 'gw3Pass');

		assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
	});

	it('sends without portalLoginURL when PORTAL_URL is not set', async () => {
		delete process.env.PORTAL_URL;
		const service = createService();

		await sendNotifyEmail(service, reference, 'gw3Pass');

		assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 2);
		const { personalisation } = service.notifyClient.sendEmail.mock.calls[0].arguments[2];
		assert.strictEqual('portalLoginURL' in personalisation, false);
		assert.strictEqual(personalisation.plan_ref, reference);
	});

	it('throws when the template ID or the case is missing', async () => {
		delete process.env.GOV_NOTIFY_GW3_PASS_TEMPLATE_ID;
		await assert.rejects(sendNotifyEmail(createService(), reference, 'gw3Pass'), {
			message: 'GOV_NOTIFY_GW3_PASS_TEMPLATE_ID environment variable is not set'
		});

		process.env.GOV_NOTIFY_GW3_PASS_TEMPLATE_ID = testEnv.GOV_NOTIFY_GW3_PASS_TEMPLATE_ID;
		await assert.rejects(sendNotifyEmail(createService({ record: null }), reference, 'gw3Pass'), {
			message: `Case not found for reference '${reference}'`
		});
	});

	it('logs a failed recipient without the request headers and still emails the others', async () => {
		const sendEmail = mock.fn(async (_id, email) => {
			if (email === 'a@example.com') {
				throw Object.assign(new Error('bad'), {
					config: { headers: { Authorization: 'Bearer secret' } },
					response: { status: 400, data: { errors: [{ error: 'BadRequestError' }] } }
				});
			}
		});
		const service = createService({ notifyClient: { sendEmail } });

		await sendNotifyEmail(service, reference, 'gw3Pass');

		assert.strictEqual(sendEmail.mock.callCount(), 2);
		assert.strictEqual(service.logger.error.mock.callCount(), 1);
		const [details, message] = service.logger.error.mock.calls[0].arguments;
		assert.strictEqual(message, 'Failed to send notify email');
		assert.deepStrictEqual(details, {
			email: 'a@example.com',
			templateKey: 'gw3Pass',
			message: 'bad',
			status: 400,
			errors: [{ error: 'BadRequestError' }]
		});
	});
});

describe('sendNotifyEmail throwOnError', () => {
	beforeEach(() => {
		process.env.GOV_NOTIFY_DISABLED = 'false';
		process.env.GOV_NOTIFY_GW3_PASS_TEMPLATE_ID = 'template-1';
		process.env.PORTAL_URL = 'https://portal.example.com';
	});

	it('rethrows the original error after trying every recipient', async () => {
		const notifyError = new Error('team-only API key');
		const sendEmail = mock.fn(async (_id, email) => {
			if (email === 'a@example.com') throw notifyError;
		});
		const service = createService({ notifyClient: { sendEmail } });

		await assert.rejects(sendNotifyEmail(service, reference, 'gw3Pass', { throwOnError: true }), (err) => {
			assert.strictEqual(err, notifyError);
			return true;
		});
		assert.strictEqual(sendEmail.mock.callCount(), 2);
		assert.strictEqual(service.logger.error.mock.callCount(), 1);
	});

	it('does not throw when every email is sent', async () => {
		const service = createService();

		await assert.doesNotReject(sendNotifyEmail(service, reference, 'gw3Pass', { throwOnError: true }));
	});
});

describe('formatPlanType', () => {
	it('title-cases a hyphenated plan type', () => {
		assert.strictEqual(formatPlanType('joint-LOCAL-plan'), 'Joint Local Plan');
	});
});

describe('templateEnvVarName', () => {
	it('builds the env var name from the template key', () => {
		assert.strictEqual(templateEnvVarName('gw2WorkshopLpa'), 'GOV_NOTIFY_GW2_WORKSHOP_LPA_TEMPLATE_ID');
		assert.strictEqual(templateEnvVarName('authCode'), 'GOV_NOTIFY_AUTH_CODE_TEMPLATE_ID');
	});
});
