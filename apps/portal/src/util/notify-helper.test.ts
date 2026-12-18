// @ts-nocheck

import { mockLogger } from '@planning-inspectorate/core/testing';
import assert from 'node:assert';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { sendCOEmail, sendLPAEmail } from './notify-helper.ts';

const reference = 'PLAN-123456';

// portal does not set PORTAL_URL, so it is unset by default here
const testEnv = {
	GOV_NOTIFY_DISABLED: 'false',
	GOV_NOTIFY_GW2_SUBMISSION_TEMPLATE_ID: 'gw2-submission-template',
	GOV_NOTIFY_GW2_SUBMISSION_CO_TEMPLATE_ID: 'gw2-submission-co-template',
	PORTAL_URL: undefined,
	LOCAL_PLANS_TEAM_EMAIL: 'team@example.com'
};

const caseRecord = {
	planType: 'local-plan',
	lpas: [{ lpaName: 'Bristol' }, { lpaName: 'Bath' }],
	contacts: [{ email: 'lpa1@example.com' }, { email: ' lpa1@example.com ' }, { email: 'lpa2@example.com' }]
};

function createService({ record = caseRecord, sendEmail = mock.fn(async () => {}), notifyClient } = {}) {
	return {
		logger: mockLogger(),
		notifyClient: notifyClient === undefined ? { sendEmail } : notifyClient,
		db: { case: { findUnique: mock.fn(async () => record) } }
	};
}

function useTestEnv() {
	const previousEnv = new Map();
	beforeEach(() => {
		for (const [key, value] of Object.entries(testEnv)) {
			previousEnv.set(key, process.env[key]);
			if (value === undefined) delete process.env[key];
			else process.env[key] = value;
		}
	});
	afterEach(() => {
		for (const [key, value] of previousEnv) {
			if (value === undefined) delete process.env[key];
			else process.env[key] = value;
		}
	});
}

describe('sendLPAEmail', () => {
	useTestEnv();

	it('emails each unique LPA contact on the case using the gateway 2 submission template', async () => {
		const service = createService();

		await sendLPAEmail(service, reference);

		const calls = service.notifyClient.sendEmail.mock.calls.map((call) => call.arguments);
		assert.deepStrictEqual(
			calls.map(([templateId, email]) => [templateId, email]),
			[
				['gw2-submission-template', 'lpa1@example.com'],
				['gw2-submission-template', 'lpa2@example.com']
			]
		);
		assert.deepStrictEqual(service.db.case.findUnique.mock.calls[0].arguments[0].where, { reference });
	});

	it('sends the case personalisation and the gateway 2 submission reference', async () => {
		const service = createService();

		await sendLPAEmail(service, reference);

		const [, , options] = service.notifyClient.sendEmail.mock.calls[0].arguments;
		assert.deepStrictEqual(options, {
			reference: 'gateway-2-submission:PLAN-123456',
			personalisation: {
				plan_ref: reference,
				authority_name: 'Bristol, Bath',
				plan_type: 'Local Plan',
				team_email_address: 'team@example.com',
				contact_info: 'If you need to contact us, call 0303 444 5000'
			}
		});
	});

	it('logs each email sent', async () => {
		const service = createService();

		await sendLPAEmail(service, reference);

		const messages = service.logger.info.mock.calls.map((call) => call.arguments[1]);
		assert.deepStrictEqual(messages, [
			'gateway 2 submission - LPA email sent',
			'gateway 2 submission - LPA email sent'
		]);
	});

	it('logs a failed send and still emails the other contacts', async () => {
		const sendEmail = mock.fn(async (_templateId, email) => {
			if (email === 'lpa1@example.com') throw new Error('Notify unavailable');
		});
		const service = createService({ sendEmail });

		await assert.doesNotReject(sendLPAEmail(service, reference));

		assert.strictEqual(sendEmail.mock.callCount(), 2);
		assert.strictEqual(service.logger.error.mock.callCount(), 1);
		const [details, message] = service.logger.error.mock.calls[0].arguments;
		assert.strictEqual(message, 'failed to send gateway 2 submission LPA email');
		assert.strictEqual(details.email, 'lpa1@example.com');
		assert.strictEqual(service.logger.info.mock.callCount(), 1);
	});

	it('logs instead of throwing when the template ID is not set', async () => {
		delete process.env.GOV_NOTIFY_GW2_SUBMISSION_TEMPLATE_ID;
		const service = createService();

		await assert.doesNotReject(sendLPAEmail(service, reference));

		assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
		const [details, message] = service.logger.error.mock.calls[0].arguments;
		assert.strictEqual(message, 'failed to send gateway 2 submission LPA email');
		assert.strictEqual(details.reference, reference);
		assert.match(details.error.message, /GOV_NOTIFY_GW2_SUBMISSION_TEMPLATE_ID/);
	});

	it('sends without a portal login link when PORTAL_URL is not set', async () => {
		const service = createService();

		await sendLPAEmail(service, reference);

		assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 2);
		const [, , options] = service.notifyClient.sendEmail.mock.calls[0].arguments;
		assert.strictEqual('portalLoginURL' in options.personalisation, false);
		assert.strictEqual(service.logger.error.mock.callCount(), 0);
	});

	it('adds the portal login link when PORTAL_URL is set', async () => {
		process.env.PORTAL_URL = 'https://portal.example.com';
		const service = createService();

		await sendLPAEmail(service, reference);

		const [, , options] = service.notifyClient.sendEmail.mock.calls[0].arguments;
		assert.strictEqual(options.personalisation.portalLoginURL, 'https://portal.example.com/login');
	});

	it('logs instead of throwing when the case does not exist', async () => {
		const service = createService({ record: null });

		await assert.doesNotReject(sendLPAEmail(service, reference));

		assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
		assert.match(service.logger.error.mock.calls[0].arguments[0].error.message, /Case not found/);
	});

	it('sends nothing when Notify is disabled', async () => {
		process.env.GOV_NOTIFY_DISABLED = 'true';
		const service = createService();

		await sendLPAEmail(service, reference);

		assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
		assert.strictEqual(service.logger.error.mock.callCount(), 0);
	});

	it('sends nothing when there is no Notify client', async () => {
		const service = createService({ notifyClient: null });

		await sendLPAEmail(service, reference);

		assert.strictEqual(service.db.case.findUnique.mock.callCount(), 0);
		assert.strictEqual(service.logger.warn.mock.callCount(), 1);
		assert.strictEqual(service.logger.error.mock.callCount(), 0);
	});
});

describe('sendCOEmail', () => {
	useTestEnv();

	it('emails each unique case contact using the gateway 2 submission CO template', async () => {
		const service = createService();

		await sendCOEmail(service, reference);

		const calls = service.notifyClient.sendEmail.mock.calls.map((call) => call.arguments);
		assert.deepStrictEqual(
			calls.map(([templateId, email]) => [templateId, email]),
			[
				['gw2-submission-co-template', 'lpa1@example.com'],
				['gw2-submission-co-template', 'lpa2@example.com']
			]
		);
		assert.strictEqual(calls[0][2].reference, 'gateway-2-submission:PLAN-123456');
		assert.strictEqual(calls[0][2].personalisation.plan_ref, reference);
	});

	it('logs each email sent', async () => {
		const service = createService();

		await sendCOEmail(service, reference);

		const messages = service.logger.info.mock.calls.map((call) => call.arguments[1]);
		assert.deepStrictEqual(messages, ['gateway 2 submission - CO email sent', 'gateway 2 submission - CO email sent']);
	});

	it('logs a failed send and still emails the other contacts', async () => {
		const sendEmail = mock.fn(async (_templateId, email) => {
			if (email === 'lpa1@example.com') throw new Error('Notify unavailable');
		});
		const service = createService({ sendEmail });

		await assert.doesNotReject(sendCOEmail(service, reference));

		assert.strictEqual(sendEmail.mock.callCount(), 2);
		const [details, message] = service.logger.error.mock.calls[0].arguments;
		assert.strictEqual(message, 'failed to send gateway 2 submission CO email');
		assert.strictEqual(details.email, 'lpa1@example.com');
	});

	it('logs instead of throwing when the CO template ID is not set', async () => {
		delete process.env.GOV_NOTIFY_GW2_SUBMISSION_CO_TEMPLATE_ID;
		const service = createService();

		await assert.doesNotReject(sendCOEmail(service, reference));

		assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
		const [details, message] = service.logger.error.mock.calls[0].arguments;
		assert.strictEqual(message, 'failed to send gateway 2 submission CO email');
		assert.strictEqual(details.reference, reference);
		assert.match(details.error.message, /GOV_NOTIFY_GW2_SUBMISSION_CO_TEMPLATE_ID/);
	});

	it('logs instead of throwing when the case does not exist', async () => {
		const service = createService({ record: null });

		await assert.doesNotReject(sendCOEmail(service, reference));

		assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
		assert.match(service.logger.error.mock.calls[0].arguments[0].error.message, /Case not found/);
	});

	it('sends nothing when Notify is disabled', async () => {
		process.env.GOV_NOTIFY_DISABLED = 'true';
		const service = createService();

		await sendCOEmail(service, reference);

		assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
		assert.strictEqual(service.logger.error.mock.callCount(), 0);
	});
});
