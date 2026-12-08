import { BasePage } from '../base-page.ts';

export class ContactUsPage extends BasePage {
	constructor() {
		super('/contact');
	}

	get findOutAboutChargesLink() {
		return cy.get('main a.govuk-link');
	}

	verifyPageContent() {
		super.verifyLoaded();
		this.verifyHeading('Contact us');
		this.verifyMainContains(
			'Phone: 0303 444 5000',
			'Monday to Friday, 9am to 4pm (except public holidays)',
			'Find out about call charges'
		);
		this.findOutAboutChargesLink.should('be.visible').and('have.attr', 'href', 'https://www.gov.uk/call-charges');
	}
}

export const contactUsPage = new ContactUsPage();
