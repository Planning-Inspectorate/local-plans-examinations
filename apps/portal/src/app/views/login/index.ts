import { type IRouter, Router as createRouter } from 'express';
import rateLimit from 'express-rate-limit';
import {
	buildEnterEmailPage,
	buildEnterOtpPage,
	buildNoAccessPage,
	buildRequestNewCodePage,
	buildRequestNewCode,
	buildSubmitEmailPage,
	buildSubmitOtpPage
} from './controller.ts';
import { asyncHandler } from '@planning-inspectorate/core/util';
import type { PortalService } from '#service';

export function createLoginRoutes(service: PortalService): IRouter {
	const router = createRouter({ mergeParams: true });
	const emailPage = buildEnterEmailPage();
	const submitEmailPage = buildSubmitEmailPage(service);
	const otpPage = buildEnterOtpPage();
	const noAccessPage = buildNoAccessPage();
	const submitOTP = buildSubmitOtpPage(service);
	const requestNewCodePage = buildRequestNewCodePage();
	const requestNewCode = buildRequestNewCode(service);

	const authRateLimiter = rateLimit({
		windowMs: 15 * 60 * 1000, // 15 minutes
		max: service.auth.rateLimitMax,
		message: 'Too many requests, please try again later',
		standardHeaders: true,
		legacyHeaders: false
	});

	router.get('/', asyncHandler(emailPage));
	router.post('/', authRateLimiter, asyncHandler(submitEmailPage));
	router.get('/enter-code', asyncHandler(otpPage));
	router.post('/enter-code', authRateLimiter, asyncHandler(submitOTP));
	router.get('/request-new-code', asyncHandler(requestNewCodePage));
	router.post('/request-new-code', authRateLimiter, asyncHandler(requestNewCode));
	router.get('/no-access', asyncHandler(noAccessPage));

	return router;
}
