import { Router as createRouter } from 'express';
import { cacheNoCacheMiddleware } from '@planning-inspectorate/core/middleware';
import { createErrorRoutes } from './views/static/error/index.ts';
import { buildSubmissionFailureHandler } from './views/static/error/submission-failure.ts';
import { createCookiesRoutes } from './views/static/cookies/index.ts';
import { createContactRoutes } from './views/static/contact/index.ts';
import { createHomeRoutes } from './views/home/index.ts';
import { createLandingPageRoutes } from './views/landing-page/index.ts';
import { createPlanPageRoutes } from './views/plan-page/index.ts';
import { gateway2SubmissionRoutes } from './views/manage-local-plans/gateway-2-submission/index.ts';
import { gateway3SubmissionRoutes } from './views/manage-local-plans/gateway-3-submission/index.ts';
import { gateway3ResubmissionRoutes } from './views/manage-local-plans/gateway-3-resubmission/index.ts';
import { examinationSubmissionRoutes } from './views/manage-local-plans/examination-submission/index.ts';
import { createMonitoringRoutes } from '@planning-inspectorate/core/controllers';
import type { PortalService } from '#service';
import type { IRouter } from 'express';
import { createLoginRoutes } from './views/login/index.ts';
import { createManageUsersRoutes } from './views/manage-users/index.ts';
import { checkCaseOwnership, checkIsAuthenticated, exposeAuthToViews } from './auth/guards.ts';

/**
 * Main app router
 */
export function buildRouter(service: PortalService): IRouter {
	const router = createRouter();
	const monitoringRoutes = createMonitoringRoutes(service);

	if (service.environment === 'training') {
		router.use((req, res, next) => {
			res.setHeader('X-Robots-Tag', 'noindex, nofollow');
			next();
		});
	}

	router.use('/', monitoringRoutes);

	// don't cache responses, note no-cache allows some caching, but with revalidation
	// see https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cache-Control#no-cache
	router.use(cacheNoCacheMiddleware);
	router.use(exposeAuthToViews);
	router.use('/login', createLoginRoutes(service));
	router.use('/logout', (req, res) => {
		req.session.destroy(() => {
			res.redirect('/login');
		});
	});
	router.use('/manage-users', checkIsAuthenticated, createManageUsersRoutes(service));
	router.use('/landingPage', createLandingPageRoutes(service));
	router.use('/manage-local-plans', checkIsAuthenticated);
	router.use('/manage-local-plans/your-plans', createLandingPageRoutes(service));
	router.use('/manage-local-plans', createPlanPageRoutes(service));
	router.use('/manage-local-plans/:planReference', checkCaseOwnership(service));
	router.use('/manage-local-plans', gateway2SubmissionRoutes(service));
	router.use('/manage-local-plans', gateway3SubmissionRoutes(service));
	router.use('/manage-local-plans', gateway3ResubmissionRoutes(service));
	router.use('/manage-local-plans', examinationSubmissionRoutes(service));
	// Keep this after the submission routes so ownership and case-loading errors
	// are covered too.
	router.use(
		[
			'/manage-local-plans/:planReference/gateway-2/declaration',
			'/manage-local-plans/:planReference/gateway-3-submission/declaration',
			'/manage-local-plans/:planReference/gateway-3-resubmission/declaration',
			'/manage-local-plans/:planReference/examination/declaration'
		],
		buildSubmissionFailureHandler(service)
	);
	router.use('/', createHomeRoutes());
	router.use('/', createCookiesRoutes());
	router.use('/', createContactRoutes());
	router.use('/error', createErrorRoutes(service));

	router.use((_req, res) => {
		res.status(404).render('views/static/error/404-error');
	});

	return router;
}
