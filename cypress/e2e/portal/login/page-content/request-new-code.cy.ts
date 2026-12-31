import { startPortalOtpLogin } from '../../../../flows/portal/login-flow.ts';
import { portalLoginOtpPage } from '../../../../page-objects/portal/login/otp-page.ts';
import { portalRequestNewCodePage } from '../../../../page-objects/portal/login/request-new-code-page.ts';

describe('Portal request a new code page', () => {
	beforeEach(() => {
		startPortalOtpLogin();
		portalLoginOtpPage.clickRequestNewCode();
	});

	after(() => cy.task('clearDb'));

	it('displays the request a new code page content', { tags: ['smoke'] }, () => {
		portalRequestNewCodePage.verifyPath();
		portalRequestNewCodePage.verifyContent();
	});
});
