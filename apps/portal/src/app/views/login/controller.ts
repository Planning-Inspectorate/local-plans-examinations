import type { AsyncRequestHandler } from '@planning-inspectorate/core/util';
import type { PortalService } from '#service';
import type { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import { sendAuthCodeNotification } from '../auth/send-code.ts';
import { createOneTimePassword } from '../auth/one-time-password.ts';
import { canViewCase } from '../../auth/can-view-case.ts';
import { NotifyError, NotifyErrorReason } from '@pins/local-plans-lib/govnotify/notify-error.ts';

const MAX_ATTEMPTS = 3;
const LOCAL_ONE_TIME_PASSWORD = '12345';
const EMAIL_QUESTION_TEXT = 'Email address';
const SECURITY_CODE_PAGE_TITLE = 'Enter your security code';

export function buildEnterEmailPage(viewData = {}): AsyncRequestHandler {
	return async (req: Request, res: Response) => {
		delete req.session.email;
		delete req.session.otpDeliveryFailed;

		return res.render('views/login/enter-email-page.njk', {
			pageTitle: 'Sign-in',
			pageHeading: EMAIL_QUESTION_TEXT,
			emailQuestionText: EMAIL_QUESTION_TEXT,
			...viewData
		});
	};
}

export function buildSubmitEmailPage(service: PortalService): AsyncRequestHandler {
	const { logger, db } = service;
	return async (req: Request, res: Response) => {
		const { email } = req.body;
		// each submission starts clean: only a failed send below may set this again
		delete req.session.otpDeliveryFailed;

		if (!email || typeof email !== 'string' || email.trim().length === 0) {
			logger.info('Email address not provided');
			return res.render('views/login/enter-email-page.njk', {
				pageTitle: 'Sign-in',
				pageHeading: EMAIL_QUESTION_TEXT,
				emailQuestionText: EMAIL_QUESTION_TEXT,

				errors: { email: { msg: 'Enter an email address in the correct format, like name@example.com' } },
				errorSummaryTitle: 'There is a problem',
				errorSummary: [{ text: 'Enter an email address in the correct format, like name@example.com', href: '#email' }]
			});
		}

		const sanitisedEmail = email.trim().toLowerCase();

		// Basic email format validation - must contain @ and a dot after @
		const atIndex = sanitisedEmail.indexOf('@');
		const dotIndex = sanitisedEmail.lastIndexOf('.');
		if (atIndex < 1 || dotIndex <= atIndex + 1 || dotIndex === sanitisedEmail.length - 1) {
			logger.info('Invalid email format');
			return res.render('views/login/enter-email-page.njk', {
				pageTitle: 'Sign-in',
				pageHeading: EMAIL_QUESTION_TEXT,
				emailQuestionText: EMAIL_QUESTION_TEXT,

				errors: { email: { msg: 'Enter an email address in the correct format, like name@example.com' } },
				errorSummaryTitle: 'There is a problem',
				errorSummary: [{ text: 'Enter an email address in the correct format, like name@example.com', href: '#email' }]
			});
		}

		try {
			const emailIsAssociatedToACase = await db.case.findFirst({
				where: canViewCase(sanitisedEmail),
				orderBy: { createdAt: 'desc' }
			});

			if (!emailIsAssociatedToACase) {
				logger.info('Login attempt with unrecognised email');
				req.session.email = sanitisedEmail;
				return res.redirect(`${req.baseUrl}/enter-code`);
			}

			const otpRecord = await db.oneTimePassword.findUnique({
				where: { email: sanitisedEmail }
			});

			if (
				service.nodeEnv === 'production' &&
				otpRecord &&
				otpRecord.lockedOutUntil &&
				otpRecord.lockedOutUntil.getTime() > Date.now()
			) {
				logger.info('Login attempt while locked out');
				req.session.email = sanitisedEmail;
				return res.redirect(`${req.baseUrl}/enter-code`);
			} else if (otpRecord && otpRecord.lockedOutUntil && otpRecord.lockedOutUntil.getTime() < Date.now()) {
				await db.oneTimePassword.update({
					where: { email: sanitisedEmail },
					data: { attempts: 0, lockedOutUntil: null }
				});
			}

			const { otp, hashedOtp, expiresAt } = await createOneTimePassword();

			// create a new OTP record
			if (
				!otpRecord ||
				otpRecord.attempts < MAX_ATTEMPTS ||
				(otpRecord.lockedOutUntil && otpRecord.lockedOutUntil.getTime() < Date.now())
			) {
				await db.oneTimePassword.upsert({
					where: { email: sanitisedEmail },
					update: { hashedOtp, expiresAt, createdAt: new Date() },
					create: { email: sanitisedEmail, hashedOtp, attempts: 0, expiresAt }
				});
			}

			req.session.email = sanitisedEmail;

			try {
				await sendAuthCodeNotification(service, sanitisedEmail, {
					securityCode: otp,
					codeExpiry: '20',
					planRef: emailIsAssociatedToACase?.reference || '',
					contactInfo: '0303 444 5000'
				});
			} catch (error) {
				const reason = error instanceof NotifyError ? error.getReason() : undefined;
				if (reason === NotifyErrorReason.TEAM_ONLY_KEY || reason === NotifyErrorReason.TRIAL_MODE) {
					logger.error({ error }, `Failed to send OTP email due to ${reason} error`);
				} else {
					req.session.otpDeliveryFailed = true;
					logger.error({ error }, `Failed to send OTP email due to ${reason ?? 'unexpected'} error`);
				}
				// Redirect so the OTP form posts to /enter-code, not back to this handler
				return res.redirect(`${req.baseUrl}/enter-code`);
			}

			logger.info('OTP generated for user');

			return res.redirect(`${req.baseUrl}/enter-code`);
		} catch {
			logger.error('Error during login email submission');

			return res.render('views/login/enter-email-page.njk', {
				pageTitle: 'Sign-in',
				pageHeading: EMAIL_QUESTION_TEXT,
				emailQuestionText: EMAIL_QUESTION_TEXT,

				errors: { email: { msg: 'Something went wrong. Please try again later.' } },
				errorSummaryTitle: 'We could not sign you in',
				errorSummary: [{ text: 'Something went wrong. Please try again later.', href: '#email' }]
			});
		}
	};
}

export function buildEnterOtpPage(viewData = {}): AsyncRequestHandler {
	return async (req, res) => {
		if (!req.session.email) {
			return res.status(404).render('views/static/error/404-error');
		}

		const showNewCodeMessage = req.session.showNewCodeMessage || false;
		delete req.session.showNewCodeMessage;

		const otpDeliveryFailed = req.session.otpDeliveryFailed || false;
		delete req.session.otpDeliveryFailed;
		const deliveryError = 'We could not send a code. Please request a new code.';
		const deliveryErrorData = otpDeliveryFailed
			? {
					errors: { otp: { msg: deliveryError } },
					errorSummaryTitle: 'There is a problem',
					errorSummary: [{ text: deliveryError, href: '#otp' }]
				}
			: {};

		return res.render('views/login/enter-otp.njk', {
			pageTitle: SECURITY_CODE_PAGE_TITLE,
			pageHeading: SECURITY_CODE_PAGE_TITLE,
			backLinkUrl: `${req.baseUrl}`,
			userEmail: req.session.email,
			showNewCodeMessage,
			otpDeliveryFailed,
			...deliveryErrorData,
			...viewData
		});
	};
}

export function buildSubmitOtpPage(service: PortalService) {
	return async (req: Request, res: Response) => {
		const { db, logger } = service;
		const email = req.session.email;

		if (!email) {
			return res.status(404).render('views/static/error/404-error');
		}
		const errorTitle = 'There is a problem';
		const enterCorrectCodeMessage = 'Enter the code we sent to you';

		const { otp } = req.body;
		if (!otp || typeof otp !== 'string' || otp.trim().length === 0) {
			return res.render('views/login/enter-otp.njk', {
				pageTitle: SECURITY_CODE_PAGE_TITLE,
				pageHeading: SECURITY_CODE_PAGE_TITLE,
				errors: { otp: { msg: enterCorrectCodeMessage } },
				errorSummaryTitle: errorTitle,
				errorSummary: [{ text: enterCorrectCodeMessage, href: '#otp' }],
				backLinkUrl: `${req.baseUrl}`,
				userEmail: email
			});
		}

		try {
			const emailIsAssociatedToACase = await db.case.findFirst({
				where: canViewCase(email)
			});
			if (!emailIsAssociatedToACase) {
				logger.info('OTP verification attempted for an unrecognised email');
				return res.render('views/login/enter-otp.njk', {
					pageTitle: SECURITY_CODE_PAGE_TITLE,
					pageHeading: SECURITY_CODE_PAGE_TITLE,
					errors: { otp: { msg: enterCorrectCodeMessage } },
					errorSummaryTitle: errorTitle,
					errorSummary: [{ text: enterCorrectCodeMessage, href: '#otp' }],
					backLinkUrl: `${req.baseUrl}`,
					userEmail: email
				});
			}

			if (isOneTimePasswordBypass(service, req, otp)) {
				req.session.isAuthenticated = true;
				req.session.authenticatedEmail = email;
				delete req.session.email;

				logger.info('OTP bypass verification success');
				return res.redirect('/manage-local-plans/your-plans');
			}

			const otpRecord = await db.oneTimePassword.findUnique({
				where: { email }
			});
			// no OTP exists
			if (!otpRecord) {
				return res.render('views/login/enter-otp.njk', {
					pageTitle: SECURITY_CODE_PAGE_TITLE,
					pageHeading: SECURITY_CODE_PAGE_TITLE,
					errors: { otp: { msg: enterCorrectCodeMessage } },
					errorSummaryTitle: errorTitle,
					errorSummary: [{ text: enterCorrectCodeMessage, href: '#otp' }],
					backLinkUrl: `${req.baseUrl}`,
					userEmail: email
				});
			}

			// user is locked out
			if (
				service.nodeEnv === 'production' &&
				otpRecord.lockedOutUntil &&
				otpRecord.lockedOutUntil.getTime() > Date.now()
			) {
				logger.info('User is locked out - too many failed attempts');
				return res.render('views/login/enter-otp.njk', {
					pageTitle: SECURITY_CODE_PAGE_TITLE,
					pageHeading: SECURITY_CODE_PAGE_TITLE,
					errors: { otp: { msg: 'You have been locked out for 24 hours due to too many failed attempts' } },
					errorSummaryTitle: 'Your account is temporarily locked',
					errorSummary: [
						{ text: 'You have been locked out for 24 hours due to too many failed attempts', href: '#otp' }
					],
					backLinkUrl: `${req.baseUrl}`,
					userEmail: email
				});
			}

			// reset lockout when lock out time has expired
			if (otpRecord.lockedOutUntil) {
				await db.oneTimePassword.update({
					where: { email },
					data: { attempts: 0, lockedOutUntil: null }
				});
			}

			// OTP has expired
			if (otpRecord.expiresAt.getTime() < Date.now()) {
				return res.render('views/login/enter-otp.njk', {
					pageTitle: SECURITY_CODE_PAGE_TITLE,
					pageHeading: SECURITY_CODE_PAGE_TITLE,
					errors: { otp: { msg: 'Your code has expired. Go back to request a new one.' } },
					errorSummaryTitle: 'Your code has expired',
					errorSummary: [{ text: 'Your code has expired. Go back to request a new one.', href: '#otp' }],
					backLinkUrl: `${req.baseUrl}`,
					userEmail: email
				});
			}

			const otpCodesMatch = await bcrypt.compare(otp.trim().toUpperCase(), otpRecord.hashedOtp);
			if (!otpCodesMatch) {
				logger.info('OTP code does not match');
				// increment attempts
				const updateOtpAttempts = await db.oneTimePassword.update({
					where: { email },
					data: { attempts: { increment: 1 } }
				});
				if (updateOtpAttempts.attempts >= MAX_ATTEMPTS) {
					await db.oneTimePassword.update({
						where: { email },
						data: { lockedOutUntil: new Date(Date.now() + 24 * 60 * 60 * 1000) }
					});
					return res.render('views/login/enter-otp.njk', {
						pageTitle: SECURITY_CODE_PAGE_TITLE,
						pageHeading: SECURITY_CODE_PAGE_TITLE,
						errors: { otp: { msg: 'Too many failed attempts. You are locked out for 24 hours.' } },
						errorSummaryTitle: 'Your account is temporarily locked',
						errorSummary: [{ text: 'Too many failed attempts. You are locked out for 24 hours.', href: '#otp' }],
						backLinkUrl: `${req.baseUrl}`,
						userEmail: email
					});
				}
				return res.render('views/login/enter-otp.njk', {
					pageTitle: SECURITY_CODE_PAGE_TITLE,
					pageHeading: SECURITY_CODE_PAGE_TITLE,
					errors: { otp: { msg: enterCorrectCodeMessage } },
					errorSummaryTitle: errorTitle,
					errorSummary: [{ text: enterCorrectCodeMessage, href: '#otp' }],
					backLinkUrl: `${req.baseUrl}`,
					userEmail: email
				});
			}

			// reset locked out timestamp and attempts counter
			await db.oneTimePassword.update({
				where: { email },
				data: {
					attempts: 0,
					lockedOutUntil: null
				}
			});

			req.session.isAuthenticated = true;
			req.session.authenticatedEmail = email;
			delete req.session.email;

			logger.info('OTP verification success');
			return res.redirect('/manage-local-plans/your-plans');
		} catch {
			logger.error('Error during OTP verification');
			return res.render('views/login/enter-otp.njk', {
				pageTitle: SECURITY_CODE_PAGE_TITLE,
				pageHeading: SECURITY_CODE_PAGE_TITLE,
				errors: { otp: { msg: 'Something went wrong. Please try again later.' } },
				errorSummaryTitle: 'We could not verify your code',
				errorSummary: [{ text: 'Something went wrong. Please try again later.', href: '#otp' }],
				backLinkUrl: `${req.baseUrl}`,
				userEmail: email
			});
		}
	};
}

function isOneTimePasswordBypass(service: PortalService, req: Request, otp: string): boolean {
	const submittedOtp = otp.trim();
	const environment = service.environment.trim().toLowerCase();

	if (environment === 'prod') {
		return false;
	}

	const configuredBypassCode = service.auth.otpBypassCode.trim();
	if (configuredBypassCode) {
		return submittedOtp === configuredBypassCode;
	}

	const host = req.get('host') ?? '';
	const hostname = host.split(':')[0];
	const isLocalHost = ['localhost', '127.0.0.1', '::1'].includes(hostname);

	return service.nodeEnv !== 'production' && isLocalHost && submittedOtp === LOCAL_ONE_TIME_PASSWORD;
}

export function buildRequestNewCodePage(): AsyncRequestHandler {
	return async (req, res) => {
		const email = req.session.email;

		if (!email) {
			return res.redirect(`${req.baseUrl}`);
		}

		return res.render('views/login/request-new-code.njk', {
			pageTitle: 'Request a new code',
			pageHeading: 'Request a new code',
			backLinkUrl: `${req.baseUrl}/enter-code`,
			userEmail: email
		});
	};
}

export function buildRequestNewCode(service: PortalService): AsyncRequestHandler {
	const { logger, db } = service;
	return async (req: Request, res: Response) => {
		const email = req.session.email;

		if (!email) {
			return res.redirect(`${req.baseUrl}`);
		}

		try {
			const caseRecord = await db.case.findFirst({ where: canViewCase(email) });
			if (!caseRecord) {
				logger.info('New code requested for unrecognised email');
				// Keep the email in session so the user returns to the code page.
				// Do not create an OTP or send an email for an unrecognised address.
				return res.redirect(`${req.baseUrl}/enter-code`);
			}

			// Invalidate any existing OTP. deleteMany is intentional: a valid plan-linked
			// email may not have an OTP record if the previous delivery failed.
			await db.oneTimePassword.deleteMany({
				where: { email }
			});

			const { otp, hashedOtp, expiresAt } = await createOneTimePassword();

			// Create a new OTP record
			await db.oneTimePassword.create({
				data: {
					email,
					hashedOtp,
					attempts: 0,
					expiresAt
				}
			});

			await sendAuthCodeNotification(service, email, {
				securityCode: otp,
				codeExpiry: '20',
				planRef: caseRecord?.reference || '',
				contactInfo: '0303 444 5000'
			});

			logger.info('New OTP requested and sent');

			// Set session flag to show success message
			req.session.caseReference = email;
			req.session.showNewCodeMessage = true;

			return res.redirect(`${req.baseUrl}/enter-code`);
		} catch {
			logger.error('Error during new code request');
			return res.render('views/login/enter-otp.njk', {
				pageTitle: SECURITY_CODE_PAGE_TITLE,
				pageHeading: SECURITY_CODE_PAGE_TITLE,
				errors: { otp: { msg: 'Something went wrong. Please try again later.' } },
				errorSummaryTitle: 'We could not send a new code',
				errorSummary: [{ text: 'Something went wrong. Please try again later.', href: '#otp' }],
				otpDeliveryFailed: true,
				backLinkUrl: `${req.baseUrl}`,
				userEmail: email
			});
		}
	};
}

export function buildNoAccessPage(): AsyncRequestHandler {
	return async (req, res) => {
		return res.render('views/login/no-access.njk', {
			pageTitle: 'You do not have access to this service'
		});
	};
}
