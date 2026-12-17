import { BasePage } from '../../base-page.ts';

export class PortalRequestNewCodePage extends BasePage {
	constructor() {
		super('/login/request-new-code');
	}

	get requestNewCodeButton() {
		return cy.getByData('request-new-code-submit');
	}

	verifyContent() {
		this.verifyHeading('Request a new code');
		this.verifyMainContains(
			'Your code may take a few minutes to arrive by email. If you have not received it, you can request a new one.'
		);
		this.requestNewCodeButton.should('be.visible').and('contain.text', 'Request a new code');
	}
}

export const portalRequestNewCodePage = new PortalRequestNewCodePage();
