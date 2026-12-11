import { BasePage } from '../base-page.ts';

export class PortalPageNotFoundPage extends BasePage {
	get contactUsLink() {
		return cy.contains('main a', 'contact us');
	}

	visit(path: string) {
		cy.intercept('GET', path).as('pageNotFound');
		cy.visit(path, { failOnStatusCode: false });
		cy.wait('@pageNotFound').its('response.statusCode').should('eq', 404);
	}

	verifyPageContent(attemptedUrl: string) {
		this.verifyPageNotFound(attemptedUrl);
		this.verifyMainContains('If the web address is correct or you selected a link or button, contact us.');
		this.contactUsLink.should('be.visible').and('have.attr', 'href', '/contact');
	}
}

export const portalPageNotFoundPage = new PortalPageNotFoundPage();
