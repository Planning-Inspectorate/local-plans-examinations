import { portalLoginEmailPage } from '../../../../page-objects/portal/login/email-page.ts';
import { portalLoginOtpPage } from '../../../../page-objects/portal/login/otp-page.ts';
import { ERROR_MESSAGES } from '../../../../constants/portal/error-messages.ts';

describe('Portal login email validation', () => {
	beforeEach(() => {
		portalLoginEmailPage.visit();
	});

	after(() => cy.task('clearDb'));

	it('shows an error when no email is entered', { tags: ['regression'] }, () => {
		portalLoginEmailPage.saveAndContinue();

		portalLoginEmailPage.verifyErrorSummary(ERROR_MESSAGES.NO_EMAIL_ENTERED_SUMMARY, ERROR_MESSAGES.NO_EMAIL_ENTERED);
		portalLoginEmailPage.verifyFieldErrorContains(ERROR_MESSAGES.NO_EMAIL_ENTERED);
	});

	it('shows an error for an invalid email format', { tags: ['regression'] }, () => {
		portalLoginEmailPage.enterEmail('invalid-email');
		portalLoginEmailPage.saveAndContinue();

		portalLoginEmailPage.verifyErrorSummary(
			ERROR_MESSAGES.INVALID_EMAIL_FORMAT_SUMMARY,
			ERROR_MESSAGES.INVALID_EMAIL_FORMAT
		);
		portalLoginEmailPage.verifyFieldErrorContains(ERROR_MESSAGES.INVALID_EMAIL_FORMAT);
	});

	it('continues to the code page for a valid but unrecognised email', { tags: ['regression'] }, () => {
		portalLoginEmailPage.enterEmail('unknown@example.com');
		portalLoginEmailPage.saveAndContinue();

		portalLoginOtpPage.verifyLoaded();
		portalLoginOtpPage.verifyHintText(
			`If we recognise your email address, we'll send you a code. It may take a few minutes to arrive.`
		);
	});
});
