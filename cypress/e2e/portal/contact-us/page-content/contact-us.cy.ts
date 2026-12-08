import { contactUsPage } from '../../../../page-objects/portal/contact-us-page.ts';

describe('Contact us page content', () => {
	it('displays the contact us page content', { tags: ['regression'] }, () => {
		contactUsPage.visit();
		contactUsPage.verifyPageContent();
	});
});
