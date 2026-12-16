import { portalLoginEmailPage } from '../../page-objects/portal/login/email-page.ts';
import { portalLoginOtpPage } from '../../page-objects/portal/login/otp-page.ts';
import { myPlansPage } from '../../page-objects/portal/my-plans-page.ts';
import {
	authenticatePortalIfRequired,
	authenticatePortalUserIfRequired,
	getRequiredCypressEnv,
	isEnvironmentSmoke
} from '../auth-flow.ts';

export const TEST_EMAIL = 'test@planninginspectorate.gov.uk';
export const SECOND_TEST_EMAIL = 'test2@planninginspectorate.gov.uk';
export const THIRD_TEST_EMAIL = 'test3@planninginspectorate.gov.uk';
export const FOURTH_TEST_EMAIL = 'test4@planninginspectorate.gov.uk';
export const FIFTH_TEST_EMAIL = 'test5@planninginspectorate.gov.uk';
export const FIXTURE_TEST_EMAIL = 'jane@lpa.gov.uk';
const LOCAL_TEST_OTP = '12345';

const getCsrfToken = (html: string) => {
	const token = new DOMParser()
		.parseFromString(html, 'text/html')
		.querySelector<HTMLInputElement>('input[name="_csrf"]')?.value;

	if (!token) {
		throw new Error('Could not find CSRF token');
	}

	return token as string;
};

export const startPortalOtpLogin = (email = getPortalLoginEmail(), { seedCase = true } = {}) => {
	if (isEnvironmentSmoke()) {
		if (seedCase) {
			cy.task('seedPortalSmokeCase').then((plan) => {
				const reference = (plan as { reference?: string }).reference;

				if (reference) {
					Cypress.env('portalSmokeCaseReference', reference);
				}
			});
		}
		authenticatePortalIfRequired();
	} else {
		cy.task('seedCase');
	}

	portalLoginEmailPage.visit();
	portalLoginEmailPage.submitEmail(email);
};

export const completePortalLogin = () => {
	if (isEnvironmentSmoke()) {
		portalLoginOtpPage.enterOtp(getPortalSmokeOtp());
		portalLoginOtpPage.saveAndContinue();
		return;
	}

	portalLoginOtpPage.enterOtp(LOCAL_TEST_OTP);
	portalLoginOtpPage.saveAndContinue();
};

export const portalLogin = (email?: string, { singleLpa = false } = {}) => {
	if (isEnvironmentSmoke()) {
		authenticatePortalUserIfRequired(completePortalLoginByRequest, validatePortalLogin);
		myPlansPage.visit();
		return;
	}

	const loginEmail = email ?? TEST_EMAIL;
	cy.task('seedCase', { singleLpa });
	completePortalLoginByRequest(loginEmail, LOCAL_TEST_OTP);
	myPlansPage.visit();
};

const getPortalLoginEmail = () => {
	if (isEnvironmentSmoke()) {
		return getRequiredCypressEnv('authUsername');
	}

	return TEST_EMAIL;
};

const getPortalSmokeOtp = () => getRequiredCypressEnv('portalSmokeOtp');

const validatePortalLogin = () => {
	cy.request({
		failOnStatusCode: false,
		followRedirect: false,
		url: '/manage-local-plans/your-plans'
	}).then((response) => {
		expect(response.status).to.eq(200);
	});
};

const completePortalLoginByRequest = (email = getRequiredCypressEnv('authUsername'), otp = getPortalSmokeOtp()) => {
	const baseUrl = String(Cypress.config('baseUrl'));
	const loginUrl = `${baseUrl}/login`;
	const otpUrl = `${baseUrl}/login/enter-code`;

	cy.setCookie('cookie_consent', 'accept');
	cy.request({ failOnStatusCode: false, url: '/login' }).then((response) => {
		expect(response.status).to.eq(200);
		const csrfToken = getCsrfToken(response.body);

		cy.request({
			body: { _csrf: csrfToken, email },
			failOnStatusCode: false,
			followRedirect: false,
			form: true,
			headers: {
				origin: baseUrl,
				referer: loginUrl
			},
			method: 'POST',
			url: '/login'
		}).then((response) => {
			expect(response.status).to.eq(302);
			expect(response.headers.location).to.contain('/login/enter-code');
		});
	});
	cy.request({ failOnStatusCode: false, url: '/login/enter-code' })
		.then((response) => {
			expect(response.status).to.eq(200);
			const csrfToken = getCsrfToken(response.body);

			cy.request({
				body: { _csrf: csrfToken, otp },
				failOnStatusCode: false,
				followRedirect: false,
				form: true,
				headers: {
					origin: baseUrl,
					referer: otpUrl
				},
				method: 'POST',
				url: '/login/enter-code'
			});
		})
		.then((response) => {
			expect(response.status).to.eq(302);
			expect(response.headers.location).to.contain('/manage-local-plans/your-plans');
		});
};

export const portalLoginForExistingCase = (email: string) => {
	portalLoginEmailPage.visit(`${Cypress.env('portalBaseUrl')}/login`);
	cy.setCookie('cookie_consent', 'accept');
	portalLoginEmailPage.submitEmail(email);
	completePortalLogin();
};

// Signs in once and reuses the session, so long journeys stay under Portal's sign-in rate limit on Test/Training
export const portalLoginWithSession = (email: string) => {
	if (isEnvironmentSmoke()) {
		authenticatePortalUserIfRequired(() => completePortalLoginByRequest(email), validatePortalLogin);
	} else {
		completePortalLoginByRequest(email, LOCAL_TEST_OTP);
	}
	myPlansPage.visit();
};

export const manageToPortalLogin = (email: string) => {
	cy.origin(Cypress.env('portalBaseUrl'), { args: { email, otp: LOCAL_TEST_OTP } }, ({ email, otp }) => {
		cy.visit('/login');
		cy.get('.govuk-heading-xl').should('contain.text', 'Sign-in');
		cy.setCookie('cookie_consent', 'accept');
		cy.get('[data-cy="email"]').clear().type(email);
		cy.get('[data-cy="email"]').should('have.value', email);
		cy.get('[data-cy="button-save-and-continue"]').should('be.visible').click();

		cy.location('pathname').should('eq', '/login/enter-code');
		cy.get('[data-cy="otp"]').clear().type(otp);
		cy.get('[data-cy="button-save-and-continue"]').click();
		cy.location('pathname').should('eq', '/manage-local-plans/your-plans');
		cy.contains('h1', 'My plans').should('be.visible');
	});
};
