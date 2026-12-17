import { portalLoginEmailPage } from '../../../../page-objects/portal/login/email-page.ts';

describe('Portal login email page', () => {
	beforeEach(() => {
		portalLoginEmailPage.visit();
	});

	after(() => cy.task('clearDb'));

	it('displays the sign-in page content', { tags: ['smoke'] }, () => {
		portalLoginEmailPage.verifyHeading('Email address');
		portalLoginEmailPage.mainContent.should('not.contain.text', 'What is your email address');
		portalLoginEmailPage.verifySaveAndContinueVisible();
	});

	it('displays PINS header', { tags: ['smoke'] }, () => {
		portalLoginEmailPage.verifyHeader(
			'Planning Inspectorate',
			'https://www.gov.uk/government/organisations/planning-inspectorate'
		);
	});
});
