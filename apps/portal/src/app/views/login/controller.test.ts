import { mockLogger } from '@planning-inspectorate/core/testing';
import assert from 'node:assert';
import { describe, it, mock } from 'node:test';
import { configureNunjucks } from '../../nunjucks.ts';
import {
	buildEnterEmailPage,
	buildEnterOtpPage,
	buildRequestNewCodePage,
	buildRequestNewCode,
	buildSubmitEmailPage,
	buildSubmitOtpPage
} from './controller.ts';
import { NotifyError, NotifyErrorReason } from '@pins/local-plans-lib/govnotify/notify-error.ts';

const TEAM_ONLY_KEY_MESSAGE = "Can't send to this recipient using a team-only API key";
const TRIAL_MODE_MESSAGE =
	"Can't send to this recipient when service is in trial mode - see https://www.notifications.service.gov.uk/trial-mode";

/** What GovNotifyClient throws when Notify rejects or fails a request. */
function notifyError(status, error, message) {
	return new NotifyError(status, [{ error, message }]);
}

function notifyServerError() {
	return notifyError(500, 'Exception', 'Internal server error');
}

function createMockService(overrides = {}) {
	return {
		environment: 'local',
		nodeEnv: 'development',
		auth: {
			otpBypassCode: ''
		},
		logger: mockLogger(),
		db: {
			case: { findFirst: mock.fn(async () => ({ id: 1, reference: 'PLAN-123456' })) },
			oneTimePassword: {
				deleteMany: mock.fn(async () => ({ count: 1 })),
				findUnique: mock.fn(),
				create: mock.fn(),
				upsert: mock.fn(),
				update: mock.fn()
			}
		},
		notifyClient: {
			sendAuthCode: mock.fn(async () => {})
		},
		...overrides
	};
}

function createMockRes() {
	const res = {
		render: mock.fn(() => res),
		redirect: mock.fn(() => res),
		status: mock.fn(() => res)
	};
	return res;
}

function createMockReq(body = {}, session = {}, host = 'localhost:8080') {
	return {
		body,
		session,
		baseUrl: '/login',
		protocol: 'http',
		get: (header) => (header === 'host' ? host : undefined)
	};
}

function assertRender(res, view, check) {
	assert.strictEqual(res.render.mock.callCount(), 1);
	assert.strictEqual(res.redirect.mock.callCount(), 0);
	const [renderedView, data] = res.render.mock.calls[0].arguments;
	assert.strictEqual(renderedView, view);
	if (check) check(data);
	return data;
}

function assertRedirect(res, url) {
	assert.strictEqual(res.redirect.mock.callCount(), 1);
	assert.strictEqual(res.render.mock.callCount(), 0);
	assert.strictEqual(res.redirect.mock.calls[0].arguments[0], url);
}

describe('buildEnterEmailPage', () => {
	it('should clear a delivery failure left from an earlier attempt', async () => {
		const req = createMockReq({}, { email: 'test@example.com', otpDeliveryFailed: true });

		await buildEnterEmailPage()(req, createMockRes());

		assert.strictEqual(req.session.otpDeliveryFailed, undefined);
	});

	it('should clear session email when rendered', async () => {
		const handler = buildEnterEmailPage();
		const req = createMockReq({}, { email: 'test@example.com' });
		const res = createMockRes();

		await handler(req, res);

		assert.strictEqual(req.session.email, undefined);
		assertRender(res, 'views/login/enter-email-page.njk', (data) => {
			assert.strictEqual(data.pageHeading, 'Email address');
			assert.strictEqual(data.emailQuestionText, 'Email address');
		});
	});
});

describe('buildSubmitEmailPage', () => {
	it('should render error when email is not provided', async () => {
		const service = createMockService();
		const handler = buildSubmitEmailPage(service);
		const req = createMockReq({ email: '' });
		const res = createMockRes();

		await handler(req, res);

		const data = assertRender(res, 'views/login/enter-email-page.njk');
		assert.strictEqual(data.pageHeading, 'Email address');
		assert.strictEqual(data.emailQuestionText, 'Email address');
		assert.strictEqual(data.errors.email.msg, 'Enter an email address in the correct format, like name@example.com');
		assert.strictEqual(data.errorSummaryTitle, 'There is a problem');
		assert.deepStrictEqual(data.errorSummary, [
			{ text: 'Enter an email address in the correct format, like name@example.com', href: '#email' }
		]);
		assert.strictEqual(service.db.case.findFirst.mock.callCount(), 0);
		assert.strictEqual(service.notifyClient.sendAuthCode.mock.callCount(), 0);
	});

	it('should render error when email is only whitespace', async () => {
		const service = createMockService();
		const handler = buildSubmitEmailPage(service);
		const req = createMockReq({ email: '   ' });
		const res = createMockRes();

		await handler(req, res);

		const data = assertRender(res, 'views/login/enter-email-page.njk');
		assert.strictEqual(data.pageHeading, 'Email address');
		assert.strictEqual(data.emailQuestionText, 'Email address');
		assert.strictEqual(data.errors.email.msg, 'Enter an email address in the correct format, like name@example.com');
		assert.strictEqual(data.errorSummaryTitle, 'There is a problem');
		assert.strictEqual(service.db.case.findFirst.mock.callCount(), 0);
	});

	it('should continue to the OTP page without sending a code when email is not associated with a case', async () => {
		const service = createMockService();
		service.db.case.findFirst.mock.mockImplementation(async () => null);
		service.db.oneTimePassword.findUnique.mock.mockImplementation(async () => null);
		service.db.oneTimePassword.upsert.mock.mockImplementation(async () => ({}));

		const handler = buildSubmitEmailPage(service);
		const req = createMockReq({ email: 'unknown@example.com' }, { email: 'previous@example.com' });
		const res = createMockRes();

		await handler(req, res);

		assertRedirect(res, '/login/enter-code');
		assert.strictEqual(req.session.email, 'unknown@example.com');
		assert.strictEqual(service.db.oneTimePassword.findUnique.mock.callCount(), 0);
		assert.strictEqual(service.db.oneTimePassword.upsert.mock.callCount(), 0);
		assert.strictEqual(service.notifyClient.sendAuthCode.mock.callCount(), 0);
	});

	it('should redirect to the OTP page when user is locked out', async () => {
		const service = createMockService({ nodeEnv: 'production' });
		service.db.case.findFirst.mock.mockImplementation(async () => ({ id: 1, reference: 'PLAN-123456' }));
		service.db.oneTimePassword.findUnique.mock.mockImplementation(async () => ({
			email: 'test@example.com',
			lockedOutUntil: new Date(Date.now() + 60 * 60 * 1000),
			attempts: 3
		}));

		const handler = buildSubmitEmailPage(service);
		const req = createMockReq({ email: 'test@example.com' });
		const res = createMockRes();

		await handler(req, res);

		assertRedirect(res, '/login/enter-code');
		assert.strictEqual(req.session.email, 'test@example.com');
		assert.strictEqual(service.notifyClient.sendAuthCode.mock.callCount(), 0);
		assert.strictEqual(service.db.oneTimePassword.upsert.mock.callCount(), 0);
	});

	it('should reset lockout when lock time has expired', async () => {
		const service = createMockService();
		service.db.case.findFirst.mock.mockImplementation(async () => ({ id: 1, reference: 'PLAN-123456' }));
		service.db.oneTimePassword.findUnique.mock.mockImplementation(async () => ({
			email: 'test@example.com',
			lockedOutUntil: new Date(Date.now() - 1000),
			attempts: 1
		}));
		service.db.oneTimePassword.update.mock.mockImplementation(async () => ({}));
		service.db.oneTimePassword.upsert.mock.mockImplementation(async () => ({}));

		const handler = buildSubmitEmailPage(service);
		const req = createMockReq({ email: 'test@example.com' });
		const res = createMockRes();

		await handler(req, res);

		assert.strictEqual(service.db.oneTimePassword.update.mock.callCount(), 1);
		const updateArgs = service.db.oneTimePassword.update.mock.calls[0].arguments[0];
		assert.strictEqual(updateArgs.data.attempts, 0);
		assert.strictEqual(updateArgs.data.lockedOutUntil, null);
	});

	it('should create OTP, set session email, send notification, and redirect on success', async () => {
		const service = createMockService();
		service.db.case.findFirst.mock.mockImplementation(async () => ({ id: 1, reference: 'PLAN-123456' }));
		service.db.oneTimePassword.findUnique.mock.mockImplementation(async () => null);
		service.db.oneTimePassword.upsert.mock.mockImplementation(async () => ({}));

		const handler = buildSubmitEmailPage(service);
		const req = createMockReq({ email: '  Test@Example.COM  ' });
		const res = createMockRes();

		await handler(req, res);

		// email should be sanitised (trimmed + lowercased)
		assert.strictEqual(req.session.email, 'test@example.com');
		assert.strictEqual(service.db.case.findFirst.mock.callCount(), 1);
		assert.deepStrictEqual(service.db.case.findFirst.mock.calls[0].arguments[0], {
			where: {
				deletedDate: null,
				OR: [{ email: 'test@example.com' }, { contacts: { some: { email: 'test@example.com' } } }]
			},
			orderBy: { createdAt: 'desc' }
		});
		assert.strictEqual(service.db.oneTimePassword.upsert.mock.callCount(), 1);
		assert.strictEqual(service.notifyClient.sendAuthCode.mock.callCount(), 1);
		assert.strictEqual(service.notifyClient.sendAuthCode.mock.calls[0].arguments[2], 'portal-login:PLAN-123456');
		assertRedirect(res, '/login/enter-code');
	});

	it('should render generic error when database throws', async () => {
		const service = createMockService();
		service.db.case.findFirst.mock.mockImplementation(async () => {
			throw new Error('DB connection failed');
		});

		const handler = buildSubmitEmailPage(service);
		const req = createMockReq({ email: 'test@example.com' });
		const res = createMockRes();

		await handler(req, res);

		const data = assertRender(res, 'views/login/enter-email-page.njk');
		assert.strictEqual(data.pageHeading, 'Email address');
		assert.strictEqual(data.emailQuestionText, 'Email address');
		assert.match(data.errors.email.msg, /something went wrong/i);
		assert.strictEqual(data.errorSummaryTitle, 'We could not sign you in');
		assert.strictEqual(service.logger.error.mock.callCount(), 1);
		assert.strictEqual(service.notifyClient.sendAuthCode.mock.callCount(), 0);
	});

	it('should redirect to the OTP page and flag the delivery failure when notify fails', async () => {
		const service = createMockService();
		service.db.case.findFirst.mock.mockImplementation(async () => ({ id: 1, reference: 'PLAN-123456' }));
		service.db.oneTimePassword.findUnique.mock.mockImplementation(async () => null);
		service.db.oneTimePassword.upsert.mock.mockImplementation(async () => ({}));
		service.notifyClient.sendAuthCode.mock.mockImplementation(async () => {
			throw notifyServerError();
		});

		const handler = buildSubmitEmailPage(service);
		const req = createMockReq({ email: 'test@example.com' });
		const res = createMockRes();

		await handler(req, res);

		assertRedirect(res, '/login/enter-code');
		assert.strictEqual(req.session.email, 'test@example.com');
		assert.strictEqual(req.session.otpDeliveryFailed, true);
	});

	it('should clear a delivery failure left from an earlier attempt when the code is sent', async () => {
		const service = createMockService();
		service.db.oneTimePassword.findUnique.mock.mockImplementation(async () => null);
		service.db.oneTimePassword.upsert.mock.mockImplementation(async () => ({}));
		const req = createMockReq({ email: 'test@example.com' }, { otpDeliveryFailed: true });
		const res = createMockRes();

		await buildSubmitEmailPage(service)(req, res);

		assertRedirect(res, '/login/enter-code');
		assert.strictEqual(service.notifyClient.sendAuthCode.mock.callCount(), 1);
		assert.strictEqual(req.session.otpDeliveryFailed, undefined);
	});

	it('should clear a delivery failure left from an earlier attempt when locked out', async () => {
		const service = createMockService({ nodeEnv: 'production' });
		service.db.oneTimePassword.findUnique.mock.mockImplementation(async () => ({
			attempts: 3,
			lockedOutUntil: new Date(Date.now() + 60 * 60 * 1000)
		}));
		const req = createMockReq({ email: 'test@example.com' }, { otpDeliveryFailed: true });
		const res = createMockRes();

		await buildSubmitEmailPage(service)(req, res);

		assertRedirect(res, '/login/enter-code');
		assert.strictEqual(req.session.otpDeliveryFailed, undefined);
	});

	it('should not flag a delivery failure when Notify is switched off in settings', async () => {
		const service = createMockService({ notifyClient: null });
		service.db.oneTimePassword.findUnique.mock.mockImplementation(async () => null);
		service.db.oneTimePassword.upsert.mock.mockImplementation(async () => ({}));
		const req = createMockReq({ email: 'test@example.com' });
		const res = createMockRes();

		await buildSubmitEmailPage(service)(req, res);

		assertRedirect(res, '/login/enter-code');
		assert.strictEqual(req.session.otpDeliveryFailed, undefined);
		assert.strictEqual(service.logger.error.mock.callCount(), 0);
		assert.ok(
			service.logger.warn.mock.calls.some((call) => /skipping auth code email/.test(call.arguments[0])),
			'logs that the email was skipped'
		);
	});

	describe('when Notify rejects the code email', () => {
		function createFailingService(error) {
			const service = createMockService();
			service.db.oneTimePassword.findUnique.mock.mockImplementation(async () => null);
			service.db.oneTimePassword.upsert.mock.mockImplementation(async () => ({}));
			service.notifyClient.sendAuthCode.mock.mockImplementation(async () => {
				throw error;
			});
			return service;
		}

		function errorLogMessages(service) {
			return service.logger.error.mock.calls.map((call) => call.arguments[1]);
		}

		const deliveryFailures = [
			['a Notify server error', () => notifyServerError(), NotifyErrorReason.SERVER_ERROR],
			['a gateway timeout', () => notifyError(504, 'Exception', 'Gateway timeout'), NotifyErrorReason.TIMEOUT],
			[
				'a rate limit',
				() => notifyError(429, 'RateLimitError', 'Exceeded rate limit for key type LIVE'),
				NotifyErrorReason.RATE_LIMIT
			],
			[
				'the daily send limit',
				() => notifyError(429, 'TooManyRequestsError', 'Exceeded send limits (250) for today'),
				NotifyErrorReason.DAILY_LIMIT
			],
			['a network error', () => notifyError(0, 'NetworkError', 'ECONNRESET'), NotifyErrorReason.NETWORK],
			[
				'a rejected API key',
				() => notifyError(403, 'AuthError', 'Invalid token: API key not found'),
				NotifyErrorReason.KEY_NOT_FOUND
			],
			[
				'an invalid recipient',
				() => notifyError(400, 'ValidationError', 'email_address Not a valid email address'),
				NotifyErrorReason.INVALID_RECIPIENT
			],
			[
				'missing personalisation',
				() => notifyError(400, 'BadRequestError', 'Missing personalisation: authCode'),
				NotifyErrorReason.MISSING_PERSONALISATION
			],
			[
				'a missing template',
				() => notifyError(400, 'BadRequestError', 'Template not found'),
				NotifyErrorReason.TEMPLATE_NOT_FOUND
			]
		];
		for (const [name, makeError, reason] of deliveryFailures) {
			it(`flags the delivery failure and logs the reason for ${name}`, async () => {
				const error = makeError();
				const service = createFailingService(error);
				const req = createMockReq({ email: 'test@example.com' });
				const res = createMockRes();

				await buildSubmitEmailPage(service)(req, res);

				assertRedirect(res, '/login/enter-code');
				assert.strictEqual(req.session.email, 'test@example.com');
				assert.strictEqual(req.session.otpDeliveryFailed, true);
				const otpLog = service.logger.error.mock.calls.find((call) =>
					/^Failed to send OTP email/.test(call.arguments[1])
				);
				assert.ok(otpLog, 'logs the OTP delivery failure');
				assert.strictEqual(otpLog.arguments[1], `Failed to send OTP email due to ${reason} error`);
				assert.strictEqual(otpLog.arguments[0].error, error);
				assert.ok(!service.logger.info.mock.calls.some((call) => call.arguments[0] === 'OTP generated for user'));
			});
		}

		for (const [reason, message] of [
			[NotifyErrorReason.TEAM_ONLY_KEY, TEAM_ONLY_KEY_MESSAGE],
			[NotifyErrorReason.TRIAL_MODE, TRIAL_MODE_MESSAGE]
		]) {
			it(`redirects to the OTP page and logs a ${reason} rejection`, async () => {
				const service = createFailingService(notifyError(400, 'BadRequestError', message));
				const req = createMockReq({ email: 'test@example.com' });
				const res = createMockRes();

				await buildSubmitEmailPage(service)(req, res);

				assertRedirect(res, '/login/enter-code');
				assert.strictEqual(req.session.email, 'test@example.com');
				assert.ok(errorLogMessages(service).includes(`Failed to send OTP email due to ${reason} error`));
			});

			it(`does not flag a delivery failure for a ${reason} rejection`, async () => {
				const service = createFailingService(notifyError(400, 'BadRequestError', message));
				const req = createMockReq({ email: 'test@example.com' });
				const res = createMockRes();

				await buildSubmitEmailPage(service)(req, res);

				assertRedirect(res, '/login/enter-code');
				assert.strictEqual(req.session.otpDeliveryFailed, undefined);
			});
		}

		it('flags the delivery failure when sending fails with an error that is not from Notify', async () => {
			const service = createFailingService(new Error('Auth code template ID is not configured'));
			const req = createMockReq({ email: 'test@example.com' });
			const res = createMockRes();

			await buildSubmitEmailPage(service)(req, res);

			assertRedirect(res, '/login/enter-code');
			assert.strictEqual(req.session.otpDeliveryFailed, true);
			assert.ok(errorLogMessages(service).includes('Failed to send OTP email due to unexpected error'));
			assert.ok(!service.logger.info.mock.calls.some((call) => call.arguments[0] === 'OTP generated for user'));
		});
	});
});

describe('sign-in journey: enter email then enter-code page', () => {
	function createRenderingRes() {
		const nunjucks = configureNunjucks();
		const res = {
			html: '',
			render: mock.fn((view, data) => {
				res.html = nunjucks.render(view, data);
				return res;
			}),
			redirect: mock.fn(() => res),
			status: mock.fn(() => res)
		};
		return res;
	}

	async function submitEmailThenLoadCodePage(service, session) {
		await buildSubmitEmailPage(service)(createMockReq({ email: 'test@example.com' }, session), createMockRes());
		const res = createRenderingRes();
		await buildEnterOtpPage()(createMockReq({}, session), res);
		return res;
	}

	function createService(overrides = {}) {
		const service = createMockService(overrides);
		service.db.oneTimePassword.findUnique.mock.mockImplementation(async () => null);
		service.db.oneTimePassword.upsert.mock.mockImplementation(async () => ({}));
		return service;
	}

	it('shows the delivery error when the code email fails to send', async () => {
		const service = createService();
		service.notifyClient.sendAuthCode.mock.mockImplementation(async () => {
			throw notifyServerError();
		});

		const res = await submitEmailThenLoadCodePage(service, {});

		assert.match(res.html, /We could not send a code\. Please request a new code\./);
		assert.match(
			res.html,
			/If we recognise your email address, we(?:&#39;|')ll send you a code\. It may take a few minutes to arrive\./
		);
	});

	it('shows no error when the code email is sent', async () => {
		const res = await submitEmailThenLoadCodePage(createService(), {});

		assert.doesNotMatch(res.html, /could not send a code/i);
		assert.doesNotMatch(res.html, /There is a problem/);
		assert.match(
			res.html,
			/If we recognise your email address, we(?:&#39;|')ll send you a code\. It may take a few minutes to arrive\./
		);
	});

	it('shows no error when Notify is switched off in settings', async () => {
		const res = await submitEmailThenLoadCodePage(createService({ notifyClient: null }), {});

		assert.doesNotMatch(res.html, /could not send a code/i);
		assert.match(
			res.html,
			/If we recognise your email address, we(?:&#39;|')ll send you a code\. It may take a few minutes to arrive\./
		);
	});

	it('shows no error on a successful attempt after an earlier failed one', async () => {
		const service = createService();
		service.notifyClient.sendAuthCode.mock.mockImplementationOnce(async () => {
			throw notifyServerError();
		});
		const session = {};

		// first attempt fails, and the user never loads the enter-code page
		await buildSubmitEmailPage(service)(createMockReq({ email: 'test@example.com' }, session), createMockRes());
		assert.strictEqual(session.otpDeliveryFailed, true);

		// they go back to the sign-in page and try again, and this time it sends
		await buildEnterEmailPage()(createMockReq({}, session), createMockRes());
		const res = await submitEmailThenLoadCodePage(service, session);

		assert.strictEqual(service.notifyClient.sendAuthCode.mock.callCount(), 2);
		assert.doesNotMatch(res.html, /could not send a code/i);
		assert.match(
			res.html,
			/If we recognise your email address, we(?:&#39;|')ll send you a code\. It may take a few minutes to arrive\./
		);
	});

	it('shows no error on a successful resubmit even without visiting the sign-in page', async () => {
		const service = createService();
		service.notifyClient.sendAuthCode.mock.mockImplementationOnce(async () => {
			throw notifyServerError();
		});
		const session = {};

		await buildSubmitEmailPage(service)(createMockReq({ email: 'test@example.com' }, session), createMockRes());
		const res = await submitEmailThenLoadCodePage(service, session);

		assert.doesNotMatch(res.html, /could not send a code/i);
	});

	for (const [name, makeError] of [
		['a rate limit', () => notifyError(429, 'RateLimitError', 'Exceeded rate limit')],
		['a network error', () => notifyError(0, 'NetworkError', 'ECONNRESET')]
	]) {
		it(`shows the delivery error when Notify fails with ${name}`, async () => {
			const service = createService();
			service.notifyClient.sendAuthCode.mock.mockImplementation(async () => {
				throw makeError();
			});

			const res = await submitEmailThenLoadCodePage(service, {});

			assert.match(res.html, /We could not send a code\. Please request a new code\./);
		});
	}

	for (const [reason, message] of [
		['TEAM_ONLY_KEY', TEAM_ONLY_KEY_MESSAGE],
		['TRIAL_MODE', TRIAL_MODE_MESSAGE]
	]) {
		it(`shows no delivery error for a ${reason} rejection`, async () => {
			const service = createService();
			service.notifyClient.sendAuthCode.mock.mockImplementation(async () => {
				throw notifyError(400, 'BadRequestError', message);
			});

			const res = await submitEmailThenLoadCodePage(service, {});

			assert.doesNotMatch(res.html, /could not send a code/i);
		});
	}
});

describe('buildSubmitOtpPage', () => {
	it('should render page not found when no email in session', async () => {
		const service = createMockService();
		const handler = buildSubmitOtpPage(service);
		const req = createMockReq({}, {});
		const res = createMockRes();

		await handler(req, res);

		assert.strictEqual(res.status.mock.callCount(), 1);
		assert.strictEqual(res.status.mock.calls[0].arguments[0], 404);
		assert.strictEqual(res.render.mock.callCount(), 1);
		const [view, data] = res.render.mock.calls[0].arguments;
		assert.strictEqual(view, 'views/static/error/404-error');
		assert.strictEqual(service.db.oneTimePassword.findUnique.mock.callCount(), 0);
	});

	it('should render error when OTP is not provided', async () => {
		const service = createMockService();
		const handler = buildSubmitOtpPage(service);
		const req = createMockReq({ otp: '' }, { email: 'test@example.com' });
		const res = createMockRes();

		await handler(req, res);

		const data = assertRender(res, 'views/login/enter-otp.njk');
		assert.strictEqual(data.pageHeading, 'Enter your security code');
		assert.match(data.errors.otp.msg, /enter the code/i);
		assert.strictEqual(data.errorSummaryTitle, 'There is a problem');
		assert.strictEqual(service.db.oneTimePassword.findUnique.mock.callCount(), 0);
	});

	it('should allow the configured OTP bypass outside prod', async () => {
		const service = createMockService({
			environment: 'test',
			auth: { otpBypassCode: '12345' }
		});
		const handler = buildSubmitOtpPage(service);
		const req = createMockReq({ otp: '12345' }, { email: 'test@example.com' }, 'local-plans-portal-test.example.com');
		const res = createMockRes();

		await handler(req, res);

		assertRedirect(res, '/manage-local-plans/your-plans');
		assert.strictEqual(req.session.isAuthenticated, true);
		assert.strictEqual(req.session.authenticatedEmail, 'test@example.com');
		assert.strictEqual(req.session.email, undefined);
		assert.strictEqual(service.db.oneTimePassword.findUnique.mock.callCount(), 0);
	});

	it('should show a generic code error when the email is not associated with an active case', async () => {
		const service = createMockService({
			environment: 'test',
			auth: { otpBypassCode: '12345' }
		});
		service.db.case.findFirst.mock.mockImplementation(async () => null);
		const handler = buildSubmitOtpPage(service);
		const req = createMockReq(
			{ otp: '12345' },
			{ email: 'unknown@example.com' },
			'local-plans-portal-test.example.com'
		);
		const res = createMockRes();

		await handler(req, res);

		const data = assertRender(res, 'views/login/enter-otp.njk');
		assert.strictEqual(data.pageHeading, 'Enter your security code');
		assert.strictEqual(data.errors.otp.msg, 'Enter the code we sent to you');
		assert.strictEqual(data.errorSummaryTitle, 'There is a problem');
		assert.strictEqual(req.session.isAuthenticated, undefined);
		assert.strictEqual(req.session.authenticatedEmail, undefined);
		assert.strictEqual(req.session.email, 'unknown@example.com');
		assert.deepStrictEqual(service.db.case.findFirst.mock.calls[0].arguments[0], {
			where: {
				deletedDate: null,
				OR: [{ email: 'unknown@example.com' }, { contacts: { some: { email: 'unknown@example.com' } } }]
			}
		});
		assert.strictEqual(service.db.oneTimePassword.findUnique.mock.callCount(), 0);
	});

	it('should show a generic code error when the email is no longer associated with an active case', async () => {
		const service = createMockService();
		service.db.case.findFirst.mock.mockImplementation(async () => null);
		service.db.oneTimePassword.findUnique.mock.mockImplementation(async () => ({
			email: 'unknown@example.com',
			hashedOtp: 'unused',
			expiresAt: new Date(Date.now() + 60000),
			attempts: 0,
			lockedOutUntil: null
		}));
		const handler = buildSubmitOtpPage(service);
		const req = createMockReq(
			{ otp: 'ABCDEFGH' },
			{ email: 'unknown@example.com' },
			'local-plans-portal-prod.example.com'
		);
		const res = createMockRes();

		await handler(req, res);

		const data = assertRender(res, 'views/login/enter-otp.njk');
		assert.strictEqual(data.pageHeading, 'Enter your security code');
		assert.strictEqual(data.errors.otp.msg, 'Enter the code we sent to you');
		assert.strictEqual(data.errorSummaryTitle, 'There is a problem');
		assert.strictEqual(req.session.isAuthenticated, undefined);
		assert.strictEqual(req.session.authenticatedEmail, undefined);
		assert.strictEqual(req.session.email, 'unknown@example.com');
		assert.strictEqual(service.db.oneTimePassword.findUnique.mock.callCount(), 0);
	});

	it('should allow the configured OTP bypass when NODE_ENV is production in non-prod Azure', async () => {
		const service = createMockService({
			nodeEnv: 'production',
			environment: 'training',
			auth: { otpBypassCode: '12345' }
		});
		const handler = buildSubmitOtpPage(service);
		const req = createMockReq(
			{ otp: '12345' },
			{ email: 'test@example.com' },
			'local-plans-portal-training.example.com'
		);
		const res = createMockRes();

		await handler(req, res);

		assertRedirect(res, '/manage-local-plans/your-plans');
		assert.strictEqual(req.session.isAuthenticated, true);
		assert.strictEqual(req.session.authenticatedEmail, 'test@example.com');
		assert.strictEqual(req.session.email, undefined);
		assert.strictEqual(service.db.oneTimePassword.findUnique.mock.callCount(), 0);
	});

	it('should allow the local OTP fallback when running on localhost outside production', async () => {
		const service = createMockService();
		const handler = buildSubmitOtpPage(service);
		const req = createMockReq({ otp: '12345' }, { email: 'test@example.com' });
		const res = createMockRes();

		await handler(req, res);

		assertRedirect(res, '/manage-local-plans/your-plans');
		assert.strictEqual(req.session.isAuthenticated, true);
		assert.strictEqual(req.session.authenticatedEmail, 'test@example.com');
		assert.strictEqual(req.session.email, undefined);
		assert.strictEqual(service.db.oneTimePassword.findUnique.mock.callCount(), 0);
	});

	it('should not allow the configured OTP bypass in prod', async () => {
		const service = createMockService({
			environment: 'prod',
			auth: { otpBypassCode: '12345' }
		});
		service.db.oneTimePassword.findUnique.mock.mockImplementation(async () => null);
		const handler = buildSubmitOtpPage(service);
		const req = createMockReq({ otp: '12345' }, { email: 'test@example.com' }, 'local-plans-portal-prod.example.com');
		const res = createMockRes();

		await handler(req, res);

		const data = assertRender(res, 'views/login/enter-otp.njk');
		assert.strictEqual(data.errorSummaryTitle, 'There is a problem');
		assert.strictEqual(req.session.isAuthenticated, undefined);
		assert.strictEqual(service.db.oneTimePassword.findUnique.mock.callCount(), 1);
	});

	it('should not allow the OTP bypass when no bypass code is configured for a non-localhost host', async () => {
		const service = createMockService({
			environment: 'test',
			auth: { otpBypassCode: '' }
		});
		service.db.oneTimePassword.findUnique.mock.mockImplementation(async () => null);
		const handler = buildSubmitOtpPage(service);
		const req = createMockReq({ otp: '12345' }, { email: 'test@example.com' }, 'local-plans-portal-test.example.com');
		const res = createMockRes();

		await handler(req, res);

		const data = assertRender(res, 'views/login/enter-otp.njk');
		assert.strictEqual(data.errorSummaryTitle, 'There is a problem');
		assert.strictEqual(req.session.isAuthenticated, undefined);
		assert.strictEqual(service.db.oneTimePassword.findUnique.mock.callCount(), 1);
	});

	it('should not allow the local OTP fallback in production', async () => {
		const service = createMockService({ nodeEnv: 'production' });
		service.db.oneTimePassword.findUnique.mock.mockImplementation(async () => null);
		const handler = buildSubmitOtpPage(service);
		const req = createMockReq({ otp: '12345' }, { email: 'test@example.com' });
		const res = createMockRes();

		await handler(req, res);

		const data = assertRender(res, 'views/login/enter-otp.njk');
		assert.strictEqual(data.errorSummaryTitle, 'There is a problem');
		assert.strictEqual(req.session.isAuthenticated, undefined);
		assert.strictEqual(service.db.oneTimePassword.findUnique.mock.callCount(), 1);
	});

	it('should not allow the local OTP for non-localhost hosts outside production', async () => {
		const service = createMockService();
		service.db.oneTimePassword.findUnique.mock.mockImplementation(async () => null);
		const handler = buildSubmitOtpPage(service);
		const req = createMockReq({ otp: '12345' }, { email: 'test@example.com' }, 'example.com');
		const res = createMockRes();

		await handler(req, res);

		const data = assertRender(res, 'views/login/enter-otp.njk');
		assert.strictEqual(data.errorSummaryTitle, 'There is a problem');
		assert.strictEqual(req.session.isAuthenticated, undefined);
		assert.strictEqual(service.db.oneTimePassword.findUnique.mock.callCount(), 1);
	});

	it('should render error when no OTP record found in DB', async () => {
		const service = createMockService();
		service.db.oneTimePassword.findUnique.mock.mockImplementation(async () => null);

		const handler = buildSubmitOtpPage(service);
		const req = createMockReq({ otp: 'ABCDEFGH' }, { email: 'test@example.com' });
		const res = createMockRes();

		await handler(req, res);

		const data = assertRender(res, 'views/login/enter-otp.njk');
		assert.strictEqual(data.pageHeading, 'Enter your security code');
		assert.strictEqual(data.errors.otp.msg, 'Enter the code we sent to you');
		assert.strictEqual(data.errorSummaryTitle, 'There is a problem');
		assert.deepStrictEqual(data.errorSummary, [{ text: 'Enter the code we sent to you', href: '#otp' }]);
		assert.strictEqual(service.db.oneTimePassword.update.mock.callCount(), 0);
	});

	it('should not send a new code when requesting one for an unregistered address', async () => {
		const service = createMockService();
		service.db.case.findFirst.mock.mockImplementation(async () => null);
		service.notifyClient.sendAuthCode.mock.mockImplementation(async () => {});
		const handler = buildRequestNewCode(service);
		const req = createMockReq({}, { email: 'unknown@example.com' });
		const res = createMockRes();

		await handler(req, res);

		assertRedirect(res, '/login/enter-code');
		assert.strictEqual(service.db.oneTimePassword.deleteMany.mock.callCount(), 0);
		assert.strictEqual(service.db.oneTimePassword.create.mock.callCount(), 0);
		assert.strictEqual(service.notifyClient.sendAuthCode.mock.callCount(), 0);
		assert.strictEqual(req.session.email, 'unknown@example.com');
	});

	it('should send a new code and show the new code message when resend succeeds', async () => {
		const service = createMockService();
		service.db.case.findFirst.mock.mockImplementation(async () => ({ id: 1, reference: 'PLAN-123456' }));
		service.notifyClient.sendAuthCode.mock.mockImplementation(async () => {});
		const handler = buildRequestNewCode(service);
		const req = createMockReq({}, { email: 'test@example.com' });
		const res = createMockRes();

		await handler(req, res);

		assertRedirect(res, '/login/enter-code');
		assert.strictEqual(service.db.oneTimePassword.deleteMany.mock.callCount(), 1);
		assert.strictEqual(service.db.oneTimePassword.create.mock.callCount(), 1);
		assert.strictEqual(service.notifyClient.sendAuthCode.mock.callCount(), 1);
		assert.strictEqual(req.session.showNewCodeMessage, true);
	});

	it('should render the request a new code page for an email in session', async () => {
		const handler = buildRequestNewCodePage();
		const req = createMockReq({}, { email: 'test@example.com' });
		const res = createMockRes();

		await handler(req, res);

		assertRender(res, 'views/login/request-new-code.njk', (data) => {
			assert.strictEqual(data.pageTitle, 'Request a new code');
			assert.strictEqual(data.pageHeading, 'Request a new code');
			assert.strictEqual(data.userEmail, 'test@example.com');
			assert.strictEqual(data.backLinkUrl, '/login/enter-code');
		});
	});

	it('should render the delivery error and no new code message when resend fails', async () => {
		const service = createMockService();
		service.db.case.findFirst.mock.mockImplementation(async () => ({ id: 1, reference: 'PLAN-123456' }));
		service.notifyClient.sendAuthCode.mock.mockImplementation(async () => {
			throw new Error('Notify unavailable');
		});
		const handler = buildRequestNewCode(service);
		const req = createMockReq({}, { email: 'test@example.com' });
		const res = createMockRes();

		await handler(req, res);

		assertRender(res, 'views/login/enter-otp.njk', (data) => {
			assert.strictEqual(data.errorSummaryTitle, 'We could not send a new code');
			assert.strictEqual(data.otpDeliveryFailed, true);
		});
		assert.strictEqual(service.notifyClient.sendAuthCode.mock.callCount(), 1);
		assert.strictEqual(req.session.showNewCodeMessage, undefined);
	});

	it('should render lockout error when user is locked out', async () => {
		const service = createMockService({ nodeEnv: 'production' });
		service.db.oneTimePassword.findUnique.mock.mockImplementation(async () => ({
			email: 'test@example.com',
			hashedOtp: 'hashed',
			expiresAt: new Date(Date.now() + 60000),
			attempts: 3,
			lockedOutUntil: new Date(Date.now() + 60 * 60 * 1000)
		}));

		const handler = buildSubmitOtpPage(service);
		const req = createMockReq({ otp: 'ABCDEFGH' }, { email: 'test@example.com' });
		const res = createMockRes();

		await handler(req, res);

		const data = assertRender(res, 'views/login/enter-otp.njk');
		assert.strictEqual(data.pageHeading, 'Enter your security code');
		assert.match(data.errors.otp.msg, /locked out/i);
		assert.strictEqual(data.errorSummaryTitle, 'Your account is temporarily locked');
		assert.strictEqual(service.db.oneTimePassword.update.mock.callCount(), 0);
	});

	it('should render expiry error when OTP has expired', async () => {
		const service = createMockService();
		service.db.oneTimePassword.findUnique.mock.mockImplementation(async () => ({
			email: 'test@example.com',
			hashedOtp: 'hashed',
			expiresAt: new Date(Date.now() - 1000),
			attempts: 0,
			lockedOutUntil: null
		}));

		const handler = buildSubmitOtpPage(service);
		const req = createMockReq({ otp: 'ABCDEFGH' }, { email: 'test@example.com' });
		const res = createMockRes();

		await handler(req, res);

		const data = assertRender(res, 'views/login/enter-otp.njk');
		assert.strictEqual(data.pageHeading, 'Enter your security code');
		assert.match(data.errors.otp.msg, /expired/i);
		assert.strictEqual(data.errorSummaryTitle, 'Your code has expired');
		assert.strictEqual(service.db.oneTimePassword.update.mock.callCount(), 0);
	});

	it('should render incorrect code error and increment attempts on wrong OTP', async () => {
		const bcrypt = await import('bcrypt');
		const hashedOtp = await bcrypt.hash('ABCDEFGH', 10);

		const service = createMockService();
		service.db.oneTimePassword.findUnique.mock.mockImplementation(async () => ({
			email: 'test@example.com',
			hashedOtp,
			expiresAt: new Date(Date.now() + 60000),
			attempts: 0,
			lockedOutUntil: null
		}));
		service.db.oneTimePassword.update.mock.mockImplementation(async () => ({ attempts: 1 }));

		const handler = buildSubmitOtpPage(service);
		const req = createMockReq({ otp: 'WRONGCODE' }, { email: 'test@example.com' });
		const res = createMockRes();

		await handler(req, res);

		assert.strictEqual(service.db.oneTimePassword.update.mock.callCount(), 1);
		assert.strictEqual(res.render.mock.callCount(), 1);
		const [, data] = res.render.mock.calls[0].arguments;
		assert.strictEqual(data.pageHeading, 'Enter your security code');
		assert.match(data.errors.otp.msg, /Enter the code we sent to you/i);
		assert.strictEqual(data.errorSummaryTitle, 'There is a problem');
	});

	it('should lock out user after max failed attempts', async () => {
		const bcrypt = await import('bcrypt');
		const hashedOtp = await bcrypt.hash('ABCDEFGH', 10);

		const service = createMockService();
		service.db.oneTimePassword.findUnique.mock.mockImplementation(async () => ({
			email: 'test@example.com',
			hashedOtp,
			expiresAt: new Date(Date.now() + 60000),
			attempts: 2,
			lockedOutUntil: null
		}));
		let updateCallCount = 0;
		service.db.oneTimePassword.update.mock.mockImplementation(async () => {
			updateCallCount++;
			if (updateCallCount === 1) return { attempts: 3 };
			return {};
		});

		const handler = buildSubmitOtpPage(service);
		const req = createMockReq({ otp: 'WRONGCODE' }, { email: 'test@example.com' });
		const res = createMockRes();

		await handler(req, res);

		assert.strictEqual(service.db.oneTimePassword.update.mock.callCount(), 2);
		const [, data] = res.render.mock.calls[0].arguments;
		assert.strictEqual(data.pageHeading, 'Enter your security code');
		assert.match(data.errors.otp.msg, /locked out/i);
		assert.strictEqual(data.errorSummaryTitle, 'Your account is temporarily locked');
	});

	it('should redirect to home on successful OTP verification and clear session email', async () => {
		const bcrypt = await import('bcrypt');
		const hashedOtp = await bcrypt.hash('ABCDEFGH', 10);

		const service = createMockService();
		service.db.oneTimePassword.findUnique.mock.mockImplementation(async () => ({
			email: 'test@example.com',
			hashedOtp,
			expiresAt: new Date(Date.now() + 60000),
			attempts: 0,
			lockedOutUntil: null
		}));
		service.db.oneTimePassword.update.mock.mockImplementation(async () => ({}));

		const handler = buildSubmitOtpPage(service);
		const req = createMockReq({ otp: 'ABCDEFGH' }, { email: 'test@example.com' });
		const res = createMockRes();

		await handler(req, res);

		assertRedirect(res, '/manage-local-plans/your-plans');
		assert.strictEqual(req.session.isAuthenticated, true);
		assert.strictEqual(req.session.authenticatedEmail, 'test@example.com');
		assert.strictEqual(req.session.email, undefined);
		assert.strictEqual(service.db.oneTimePassword.update.mock.callCount(), 1);
		const updateArgs = service.db.oneTimePassword.update.mock.calls[0].arguments[0];
		assert.strictEqual(updateArgs.data.attempts, 0);
		assert.strictEqual(updateArgs.data.lockedOutUntil, null);
		assert.strictEqual(service.logger.info.mock.callCount(), 1);
	});

	it('should render generic error when database throws during OTP verification', async () => {
		const service = createMockService();
		service.db.oneTimePassword.findUnique.mock.mockImplementation(async () => {
			throw new Error('DB error');
		});

		const handler = buildSubmitOtpPage(service);
		const req = createMockReq({ otp: 'ABCDEFGH' }, { email: 'test@example.com' });
		const res = createMockRes();

		await handler(req, res);

		const data = assertRender(res, 'views/login/enter-otp.njk');
		assert.strictEqual(data.pageHeading, 'Enter your security code');
		assert.match(data.errors.otp.msg, /something went wrong/i);
		assert.strictEqual(data.errorSummaryTitle, 'We could not verify your code');
		assert.strictEqual(service.logger.error.mock.callCount(), 1);
		const logArgs = service.logger.error.mock.calls[0].arguments;
		assert.strictEqual(logArgs[0], 'Error during OTP verification');
		assert.strictEqual(logArgs.length, 1);
	});
});

describe('buildEnterOtpPage', () => {
	it('should render page not found when no email in session', async () => {
		const handler = buildEnterOtpPage();
		const req = createMockReq({}, {});
		const res = createMockRes();

		await handler(req, res);

		assert.strictEqual(res.status.mock.callCount(), 1);
		assert.strictEqual(res.status.mock.calls[0].arguments[0], 404);
		assert.strictEqual(res.render.mock.callCount(), 1);
		const [view, data] = res.render.mock.calls[0].arguments;
		assert.strictEqual(view, 'views/static/error/404-error');
	});

	it('should render enter-otp page when email is in session', async () => {
		const handler = buildEnterOtpPage();
		const req = createMockReq({}, { email: 'test@example.com' });
		const res = createMockRes();

		await handler(req, res);

		assertRender(res, 'views/login/enter-otp.njk', (data) => {
			assert.strictEqual(data.pageHeading, 'Enter your security code');
			assert.strictEqual(data.userEmail, 'test@example.com');
			assert.strictEqual(data.errors, undefined);
			assert.strictEqual(data.otpDeliveryFailed, false);
		});
	});

	it('should show a delivery error once when the code email could not be sent', async () => {
		const handler = buildEnterOtpPage();
		const req = createMockReq({}, { email: 'test@example.com', otpDeliveryFailed: true });
		const nunjucks = configureNunjucks();
		let renderedHtml = '';
		const res = {
			render: mock.fn((view, data) => {
				renderedHtml = nunjucks.render(view, data);
				return res;
			})
		};

		await handler(req, res);

		assert.strictEqual(res.render.mock.callCount(), 1);
		const [view, data] = res.render.mock.calls[0].arguments;
		assert.strictEqual(view, 'views/login/enter-otp.njk');
		assert.strictEqual(data.otpDeliveryFailed, true);
		assert.match(data.errors.otp.msg, /could not send a code/i);
		assert.strictEqual(data.errorSummaryTitle, 'There is a problem');
		assert.deepStrictEqual(data.errorSummary, [{ text: data.errors.otp.msg, href: '#otp' }]);
		assert.match(
			renderedHtml,
			/If we recognise your email address, we(?:&#39;|')ll send you a code\. It may take a few minutes to arrive\./
		);
		assert.match(renderedHtml, /data-cy="request-new-code"/);
		assert.strictEqual(req.session.otpDeliveryFailed, undefined);
	});
});
