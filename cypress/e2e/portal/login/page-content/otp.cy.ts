import { contactUsPage } from '../../../../page-objects/portal/contact-us-page.ts';
import { startPortalOtpLogin } from '../../../../flows/portal/login-flow.ts';
import { portalLoginOtpPage } from '../../../../page-objects/portal/login/otp-page.ts';

describe('Portal login OTP page', () => {
	beforeEach(() => {
		startPortalOtpLogin();
	});

	after(() => cy.task('clearDb'));

	it('displays the OTP page content', { tags: ['smoke'] }, () => {
		portalLoginOtpPage.verifyContent();
	});

	it('contact us link takes user to contact page', { tags: ['regression'] }, () => {
		portalLoginOtpPage.contactUsLink.click();
		contactUsPage.verifyLoaded();
	});
});
