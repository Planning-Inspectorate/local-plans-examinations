// @ts-nocheck

import { mockLogger } from '@planning-inspectorate/core/testing';
import assert from 'node:assert';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { sendCOEmail, sendLPAEmail } from './notify-helper.ts';

const reference = 'PLAN-123456';
// not one of the case contacts: anyone who can sign in to the case can submit it
const submitterEmail = 'submitter@example.com';
const caseOfficerId = 'a1b2c3d4-0000-4000-8000-0000000000c0';
const caseOfficerEmail = 'jane.officer@planninginspectorate.gov.uk';

// portal does not set PORTAL_URL, so it is unset by default here
const testEnv = {
	GOV_NOTIFY_DISABLED: 'false',
	GOV_NOTIFY_GW2_SUBMISSION_TEMPLATE_ID: 'gw2-submission-template',
	GOV_NOTIFY_GW2_SUBMISSION_CO_TEMPLATE_ID: 'gw2-submission-co-template',
	PORTAL_URL: undefined,
	LOCAL_PLANS_TEAM_EMAIL: 'team@example.com'
};

// Case.email is the case's primary LPA contact, and Case.caseOfficer is the officer's Entra object ID
const caseRecord = {
	email: 'jane.smith@norfolk.gov.uk',
	caseOfficer: caseOfficerId,
	planType: 'local-plan',
	lpas: [{ lpaName: 'Bristol' }, { lpaName: 'Bath' }],
	contacts: [{ email: 'lpa1@example.com' }, { email: ' lpa1@example.com ' }, { email: 'lpa2@example.com' }]
};

function createService({
	record = caseRecord,
	sendEmail = mock.fn(async () => {}),
	notifyClient,
	getUserEmail = mock.fn(async () => caseOfficerEmail),
	entraClient
} = {}) {
	return {
		logger: mockLogger(),
		notifyClient: notifyClient === undefined ? { sendEmail } : notifyClient,
		entraClient: entraClient === undefined ? { getUserEmail } : entraClient,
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

	it('emails only the submitter, not the case contacts, using the gateway 2 submission template', async () => {
		const service = createService();

		await sendLPAEmail(service, reference, ` ${submitterEmail} `);

		const calls = service.notifyClient.sendEmail.mock.calls.map((call) => call.arguments);
		assert.deepStrictEqual(
			calls.map(([templateId, email]) => [templateId, email]),
			[['gw2-submission-template', submitterEmail]]
		);
		assert.deepStrictEqual(service.db.case.findUnique.mock.calls[0].arguments[0].where, { reference });
	});

	for (const unknownEmail of [undefined, '', '   ']) {
		it(`does not email the case contacts when the submitter email is ${JSON.stringify(unknownEmail)}`, async () => {
			const service = createService();

			await sendLPAEmail(service, reference, unknownEmail);

			assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
			assert.strictEqual(
				service.logger.warn.mock.calls[0].arguments[1],
				'submitter email not known, gateway 2 submission LPA email not sent'
			);
		});
	}

	it('sends the case personalisation and the gateway 2 submission reference', async () => {
		const service = createService();

		await sendLPAEmail(service, reference, submitterEmail);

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

	it('logs the email sent', async () => {
		const service = createService();

		await sendLPAEmail(service, reference, submitterEmail);

		const messages = service.logger.info.mock.calls.map((call) => call.arguments[1]);
		assert.deepStrictEqual(messages, ['gateway 2 submission - LPA email sent']);
	});

	it('logs a failed send instead of throwing', async () => {
		const sendEmail = mock.fn(async () => {
			throw new Error('Notify unavailable');
		});
		const service = createService({ sendEmail });

		await assert.doesNotReject(sendLPAEmail(service, reference, submitterEmail));

		assert.strictEqual(sendEmail.mock.callCount(), 1);
		assert.strictEqual(service.logger.error.mock.callCount(), 1);
		const [details, message] = service.logger.error.mock.calls[0].arguments;
		assert.strictEqual(message, 'failed to send gateway 2 submission LPA email');
		assert.strictEqual(details.email, submitterEmail);
		assert.strictEqual(service.logger.info.mock.callCount(), 0);
	});

	it('logs instead of throwing when the template ID is not set', async () => {
		delete process.env.GOV_NOTIFY_GW2_SUBMISSION_TEMPLATE_ID;
		const service = createService();

		await assert.doesNotReject(sendLPAEmail(service, reference, submitterEmail));

		assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
		const [details, message] = service.logger.error.mock.calls[0].arguments;
		assert.strictEqual(message, 'failed to send gateway 2 submission LPA email');
		assert.strictEqual(details.reference, reference);
		assert.match(details.error.message, /GOV_NOTIFY_GW2_SUBMISSION_TEMPLATE_ID/);
	});

	it('sends without a portal login link when PORTAL_URL is not set', async () => {
		const service = createService();

		await sendLPAEmail(service, reference, submitterEmail);

		assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 1);
		const [, , options] = service.notifyClient.sendEmail.mock.calls[0].arguments;
		assert.strictEqual('portalLoginURL' in options.personalisation, false);
		assert.strictEqual(service.logger.error.mock.callCount(), 0);
	});

	it('adds the portal login link when PORTAL_URL is set', async () => {
		process.env.PORTAL_URL = 'https://portal.example.com';
		const service = createService();

		await sendLPAEmail(service, reference, submitterEmail);

		const [, , options] = service.notifyClient.sendEmail.mock.calls[0].arguments;
		assert.strictEqual(options.personalisation.portalLoginURL, 'https://portal.example.com/login');
	});

	it('logs instead of throwing when the case does not exist', async () => {
		const service = createService({ record: null });

		await assert.doesNotReject(sendLPAEmail(service, reference, submitterEmail));

		assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
		assert.match(service.logger.error.mock.calls[0].arguments[0].error.message, /Case not found/);
	});

	it('sends nothing when Notify is disabled', async () => {
		process.env.GOV_NOTIFY_DISABLED = 'true';
		const service = createService();

		await sendLPAEmail(service, reference, submitterEmail);

		assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
		assert.strictEqual(service.logger.error.mock.callCount(), 0);
	});

	it('sends nothing when there is no Notify client', async () => {
		const service = createService({ notifyClient: null });

		await sendLPAEmail(service, reference, submitterEmail);

		assert.strictEqual(service.db.case.findUnique.mock.callCount(), 0);
		assert.strictEqual(service.logger.warn.mock.callCount(), 1);
		assert.strictEqual(service.logger.error.mock.callCount(), 0);
	});
});

describe('sendCOEmail', () => {
	useTestEnv();

	it('emails only the case officer, looked up in Entra, using the gateway 2 submission CO template', async () => {
		const service = createService();

		await sendCOEmail(service, reference);

		// exactly one send: not the LPA contacts, and not Case.email
		const calls = service.notifyClient.sendEmail.mock.calls.map((call) => call.arguments);
		assert.deepStrictEqual(
			calls.map(([templateId, email]) => [templateId, email]),
			[['gw2-submission-co-template', caseOfficerEmail]]
		);
		assert.strictEqual(calls[0][2].reference, 'gateway-2-submission:PLAN-123456');
		assert.strictEqual(calls[0][2].personalisation.plan_ref, reference);
		assert.deepStrictEqual(service.entraClient.getUserEmail.mock.calls[0].arguments, [caseOfficerId]);
		assert.strictEqual(service.logger.info.mock.calls[0].arguments[1], 'gateway 2 submission CO email sent');
	});

	for (const caseOfficer of ['', '   ', null]) {
		it(`does not send when the case officer is ${JSON.stringify(caseOfficer)}`, async () => {
			const service = createService({ record: { ...caseRecord, caseOfficer } });

			await sendCOEmail(service, reference);

			assert.strictEqual(service.entraClient.getUserEmail.mock.callCount(), 0);
			assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
			assert.strictEqual(
				service.logger.warn.mock.calls[0].arguments[1],
				'case has no case officer, gateway 2 submission CO email not sent'
			);
		});
	}

	it('does not send when the Entra client is not configured', async () => {
		const service = createService({ entraClient: null });

		await sendCOEmail(service, reference);

		assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
		assert.strictEqual(
			service.logger.warn.mock.calls[0].arguments[1],
			'Entra client not configured, gateway 2 submission CO email not sent'
		);
	});

	for (const email of [undefined, '', 'not-an-email']) {
		it(`does not send when Entra returns ${JSON.stringify(email)} for the case officer`, async () => {
			const service = createService({ getUserEmail: mock.fn(async () => email) });

			await sendCOEmail(service, reference);

			assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
			assert.strictEqual(
				service.logger.warn.mock.calls[0].arguments[1],
				'case officer has no email address in Entra, gateway 2 submission CO email not sent'
			);
		});
	}

	it('logs instead of throwing when the Entra lookup fails', async () => {
		const getUserEmail = mock.fn(async () => {
			throw new Error('Microsoft Graph user lookup failed with status 403');
		});
		const service = createService({ getUserEmail });

		await assert.doesNotReject(sendCOEmail(service, reference));

		assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
		const [details, message] = service.logger.error.mock.calls[0].arguments;
		assert.strictEqual(message, 'failed to send gateway 2 submission CO email');
		assert.match(details.error.message, /status 403/);
	});

	it('logs a failed send instead of throwing', async () => {
		const sendEmail = mock.fn(async () => {
			throw new Error('Notify unavailable');
		});
		const service = createService({ sendEmail });

		await assert.doesNotReject(sendCOEmail(service, reference));

		assert.strictEqual(sendEmail.mock.callCount(), 1);
		const [details, message] = service.logger.error.mock.calls[0].arguments;
		assert.strictEqual(message, 'failed to send gateway 2 submission CO email');
		assert.strictEqual(details.email, caseOfficerEmail);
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

	it('does not look up the case or Entra when Notify is disabled', async () => {
		process.env.GOV_NOTIFY_DISABLED = 'true';
		const service = createService();

		await sendCOEmail(service, reference);

		assert.strictEqual(service.db.case.findUnique.mock.callCount(), 0);
		assert.strictEqual(service.entraClient.getUserEmail.mock.callCount(), 0);
		assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
		assert.strictEqual(service.logger.error.mock.callCount(), 0);
	});

	it('sends nothing when there is no Notify client', async () => {
		const service = createService({ notifyClient: null });

		await sendCOEmail(service, reference);

		assert.strictEqual(service.db.case.findUnique.mock.callCount(), 0);
		assert.strictEqual(service.logger.warn.mock.callCount(), 1);
	});
});
