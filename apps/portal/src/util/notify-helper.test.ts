// @ts-nocheck

import { mockLogger } from '@planning-inspectorate/core/testing';
import assert from 'node:assert';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import {
	sendCOEmail,
	sendGw3CaseOfficerEmail,
	sendGw3LPAEmail,
	sendGw3SubmissionEmails,
	sendLPAEmail
} from './notify-helper.ts';

const reference = 'PLAN-123456';
const caseOfficerId = 'a1b2c3d4-0000-4000-8000-0000000000c0';
const caseOfficerEmail = 'jane.officer@planninginspectorate.gov.uk';

// portal does not set PORTAL_URL, so it is unset by default here
const testEnv = {
	GOV_NOTIFY_DISABLED: 'false',
	GOV_NOTIFY_GW2_SUBMISSION_TEMPLATE_ID: 'gw2-submission-template',
	GOV_NOTIFY_GW2_SUBMISSION_CO_TEMPLATE_ID: 'gw2-submission-co-template',
	GOV_NOTIFY_GW3_SUBMISSION_TEMPLATE_ID: 'gw3-submission-template',
	GOV_NOTIFY_GW3_SUBMISSION_CO_TEMPLATE_ID: 'gw3-submission-co-template',
	GOV_NOTIFY_GW3_RESUBMISSION_TEMPLATE_ID: 'gw3-resubmission-template',
	GOV_NOTIFY_GW3_RESUBMISSION_CO_TEMPLATE_ID: 'gw3-resubmission-co-template',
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

	it('emails the case officer from Entra using the gateway 2 submission CO template', async () => {
		const service = createService();

		await sendCOEmail(service, reference);

		assert.deepStrictEqual(sentTo(service), [
			['gw2-submission-co-template', caseOfficerEmail, 'gateway-2-submission:PLAN-123456']
		]);
		assert.deepStrictEqual(service.entraClient.getUserEmail.mock.calls[0].arguments, [caseOfficerId]);
		assert.strictEqual(service.logger.info.mock.calls[0].arguments[1], 'gateway 2 submission CO email sent');
	});

	it('does not email the LPA contacts', async () => {
		const service = createService();

		await sendCOEmail(service, reference);

		const recipients = sentTo(service).map(([, email]) => email);
		assert.ok(!recipients.includes(caseRecord.email));
		assert.ok(!recipients.includes('lpa1@example.com'));
	});

	it('logs instead of throwing when the CO template ID is not set', async () => {
		delete process.env.GOV_NOTIFY_GW2_SUBMISSION_CO_TEMPLATE_ID;
		const service = createService();

		await assert.doesNotReject(sendCOEmail(service, reference));

		assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
		const [details, message] = service.logger.error.mock.calls[0].arguments;
		assert.strictEqual(message, 'failed to send gateway 2 submission CO email');
		assert.match(details.error.message, /GOV_NOTIFY_GW2_SUBMISSION_CO_TEMPLATE_ID/);
	});

	it('sends nothing when Notify is disabled', async () => {
		process.env.GOV_NOTIFY_DISABLED = 'true';
		const service = createService();

		await sendCOEmail(service, reference);

		assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
		assert.strictEqual(service.logger.error.mock.callCount(), 0);
	});
});

function sentTo(service) {
	return service.notifyClient.sendEmail.mock.calls.map(({ arguments: [templateId, email, options] }) => [
		templateId,
		email,
		options.reference
	]);
}

describe('sendGw3LPAEmail', () => {
	useTestEnv();

	const journeys = [
		['submission', 'gw3-submission-template', 'gateway-3-submission:PLAN-123456', 'gateway 3 submission LPA email'],
		[
			'resubmission',
			'gw3-resubmission-template',
			'gateway-3-resubmission:PLAN-123456',
			'gateway 3 resubmission LPA email'
		]
	];

	for (const [journey, templateId, notifyReference, label] of journeys) {
		it(`emails only the submitting LPA user for a gateway 3 ${journey}`, async () => {
			const service = createService();

			await sendGw3LPAEmail(service, reference, journey, ' submitter@lpa.gov.uk ');

			assert.deepStrictEqual(sentTo(service), [[templateId, 'submitter@lpa.gov.uk', notifyReference]]);
			assert.strictEqual(service.logger.info.mock.calls[0].arguments[1], `${label} sent`);
		});

		it(`logs instead of throwing when the gateway 3 ${journey} LPA send fails`, async () => {
			const sendEmail = mock.fn(async () => {
				throw new Error('Notify unavailable');
			});
			const service = createService({ sendEmail });

			await assert.doesNotReject(sendGw3LPAEmail(service, reference, journey, 'submitter@lpa.gov.uk'));

			assert.strictEqual(service.logger.error.mock.calls[0].arguments[1], `failed to send ${label}`);
		});
	}

	it('sends the case personalisation', async () => {
		const service = createService();

		await sendGw3LPAEmail(service, reference, 'submission', 'submitter@lpa.gov.uk');

		const [, , options] = service.notifyClient.sendEmail.mock.calls[0].arguments;
		assert.deepStrictEqual(options.personalisation, {
			plan_ref: reference,
			authority_name: 'Bristol, Bath',
			plan_type: 'Local Plan',
			team_email_address: 'team@example.com',
			contact_info: 'If you need to contact us, call 0303 444 5000'
		});
	});

	for (const submitterEmail of [undefined, '', '   ']) {
		it(`does not email the case contacts when the submitter email is ${JSON.stringify(submitterEmail)}`, async () => {
			const service = createService();

			await sendGw3LPAEmail(service, reference, 'submission', submitterEmail);

			assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
			assert.strictEqual(
				service.logger.warn.mock.calls[0].arguments[1],
				'submitter email not known, gateway 3 submission LPA email not sent'
			);
		});
	}

	it('logs instead of throwing when the template ID is not set', async () => {
		delete process.env.GOV_NOTIFY_GW3_RESUBMISSION_TEMPLATE_ID;
		const service = createService();

		await assert.doesNotReject(sendGw3LPAEmail(service, reference, 'resubmission', 'submitter@lpa.gov.uk'));

		assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
		const [details, message] = service.logger.error.mock.calls[0].arguments;
		assert.strictEqual(message, 'failed to send gateway 3 resubmission LPA email');
		assert.match(details.error.message, /GOV_NOTIFY_GW3_RESUBMISSION_TEMPLATE_ID/);
	});
});

describe('sendGw3CaseOfficerEmail', () => {
	useTestEnv();

	const journeys = [
		['submission', 'gw3-submission-co-template', 'gateway-3-submission:PLAN-123456', 'gateway 3 submission CO email'],
		[
			'resubmission',
			'gw3-resubmission-co-template',
			'gateway-3-resubmission:PLAN-123456',
			'gateway 3 resubmission CO email'
		]
	];

	for (const [journey, templateId, notifyReference, label] of journeys) {
		it(`emails the case officer, looked up in Entra, for a gateway 3 ${journey}`, async () => {
			const service = createService();

			await sendGw3CaseOfficerEmail(service, reference, journey);

			assert.deepStrictEqual(sentTo(service), [[templateId, caseOfficerEmail, notifyReference]]);
			assert.deepStrictEqual(service.db.case.findUnique.mock.calls[0].arguments[0], {
				where: { reference },
				select: { caseOfficer: true }
			});
			assert.deepStrictEqual(service.entraClient.getUserEmail.mock.calls[0].arguments, [caseOfficerId]);
			assert.strictEqual(service.logger.info.mock.calls[0].arguments[1], `${label} sent`);
		});
	}

	it("does not email the case's primary LPA email (Case.email)", async () => {
		const service = createService();

		await sendGw3CaseOfficerEmail(service, reference, 'submission');

		const recipients = sentTo(service).map(([, email]) => email);
		assert.ok(!recipients.includes(caseRecord.email));
	});

	for (const caseOfficer of ['', '   ', null]) {
		it(`does not send when the case officer is ${JSON.stringify(caseOfficer)}`, async () => {
			const service = createService({ record: { ...caseRecord, caseOfficer } });

			await sendGw3CaseOfficerEmail(service, reference, 'submission');

			assert.strictEqual(service.entraClient.getUserEmail.mock.callCount(), 0);
			assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
			assert.strictEqual(
				service.logger.warn.mock.calls[0].arguments[1],
				'case has no case officer, gateway 3 submission CO email not sent'
			);
		});
	}

	it('does not send when the case cannot be found', async () => {
		const service = createService({ record: null });

		await sendGw3CaseOfficerEmail(service, reference, 'submission');

		assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
		assert.strictEqual(service.logger.warn.mock.callCount(), 1);
	});

	it('does not send when the Entra client is not configured', async () => {
		const service = createService({ entraClient: null });

		await sendGw3CaseOfficerEmail(service, reference, 'resubmission');

		assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
		assert.strictEqual(
			service.logger.warn.mock.calls[0].arguments[1],
			'Entra client not configured, gateway 3 resubmission CO email not sent'
		);
	});

	for (const email of [undefined, '', 'not-an-email']) {
		it(`does not send when Entra returns ${JSON.stringify(email)} for the case officer`, async () => {
			const service = createService({ getUserEmail: mock.fn(async () => email) });

			await sendGw3CaseOfficerEmail(service, reference, 'submission');

			assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
			assert.strictEqual(
				service.logger.warn.mock.calls[0].arguments[1],
				'case officer has no email address in Entra, gateway 3 submission CO email not sent'
			);
		});
	}

	it('logs instead of throwing when the Entra lookup fails', async () => {
		const getUserEmail = mock.fn(async () => {
			throw new Error('Microsoft Graph user lookup failed with status 403');
		});
		const service = createService({ getUserEmail });

		await assert.doesNotReject(sendGw3CaseOfficerEmail(service, reference, 'submission'));

		assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
		const [details, message] = service.logger.error.mock.calls[0].arguments;
		assert.strictEqual(message, 'failed to send gateway 3 submission CO email');
		assert.match(details.error.message, /status 403/);
	});

	it('does not look up the case or Entra when Notify is disabled', async () => {
		process.env.GOV_NOTIFY_DISABLED = 'true';
		const service = createService();

		await sendGw3CaseOfficerEmail(service, reference, 'submission');

		assert.strictEqual(service.db.case.findUnique.mock.callCount(), 0);
		assert.strictEqual(service.entraClient.getUserEmail.mock.callCount(), 0);
		assert.strictEqual(service.notifyClient.sendEmail.mock.callCount(), 0);
	});

	it('warns when the Notify client is not configured', async () => {
		const service = createService({ notifyClient: null });

		await sendGw3CaseOfficerEmail(service, reference, 'resubmission');

		assert.strictEqual(service.db.case.findUnique.mock.callCount(), 0);
		assert.strictEqual(service.logger.warn.mock.calls[0].arguments[0], 'Notify client not configured');
	});

	it('logs instead of throwing when the case lookup fails', async () => {
		const service = createService();
		service.db.case.findUnique.mock.mockImplementation(async () => {
			throw new Error('database unavailable');
		});

		await assert.doesNotReject(sendGw3CaseOfficerEmail(service, reference, 'resubmission'));

		const [details, message] = service.logger.error.mock.calls[0].arguments;
		assert.strictEqual(message, 'failed to send gateway 3 resubmission CO email');
		assert.strictEqual(details.reference, reference);
	});
});

describe('sendGw3SubmissionEmails', () => {
	useTestEnv();

	it('emails the submitting LPA user and the case officer for a gateway 3 submission', async () => {
		const service = createService();

		await sendGw3SubmissionEmails(service, reference, 'submission', 'submitter@lpa.gov.uk');

		assert.deepStrictEqual(sentTo(service), [
			['gw3-submission-template', 'submitter@lpa.gov.uk', 'gateway-3-submission:PLAN-123456'],
			['gw3-submission-co-template', caseOfficerEmail, 'gateway-3-submission:PLAN-123456']
		]);
	});

	it('emails the submitting LPA user and the case officer for a gateway 3 resubmission', async () => {
		const service = createService();

		await sendGw3SubmissionEmails(service, reference, 'resubmission', 'submitter@lpa.gov.uk');

		assert.deepStrictEqual(sentTo(service), [
			['gw3-resubmission-template', 'submitter@lpa.gov.uk', 'gateway-3-resubmission:PLAN-123456'],
			['gw3-resubmission-co-template', caseOfficerEmail, 'gateway-3-resubmission:PLAN-123456']
		]);
	});

	it('still emails the case officer when the LPA email fails', async () => {
		const sendEmail = mock.fn(async (templateId) => {
			if (templateId === 'gw3-submission-template') throw new Error('Notify unavailable');
		});
		const service = createService({ sendEmail });

		await assert.doesNotReject(sendGw3SubmissionEmails(service, reference, 'submission', 'submitter@lpa.gov.uk'));

		assert.deepStrictEqual(
			sendEmail.mock.calls.map((call) => call.arguments[1]),
			['submitter@lpa.gov.uk', caseOfficerEmail]
		);
	});
});
