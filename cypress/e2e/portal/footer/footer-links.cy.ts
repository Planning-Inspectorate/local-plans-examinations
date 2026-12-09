import { portalLoginEmailPage } from '../../../page-objects/portal/login/email-page.ts';
import { portalHeaderAndFooter } from '../../../page-objects/portal/base/header-and-footer.ts';

describe('Portal footer links', () => {
	beforeEach(() => {
		portalLoginEmailPage.visit();
	});

	after(() => cy.task('clearDb'));

	it('verify footer links', { tags: ['smoke'] }, () => {
		portalHeaderAndFooter.verifyServiceInformation([
			{ text: 'Contact', href: '/contact' },
			{
				text: 'Privacy',
				href: 'https://www.gov.uk/government/publications/planning-inspectorate-privacy-notices/customer-privacy-notice'
			},
			{ text: 'Cookies', href: '/cookies' },
			{ text: 'Accessibility statement', href: '/accessibility-statement' },
			{ text: 'Terms and conditions', href: '/terms-and-conditions' }
		]);
	});
});
