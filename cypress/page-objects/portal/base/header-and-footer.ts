import { BasePage } from '../../../page-objects/base-page.ts';

export class PortalHeaderAndFooter extends BasePage {
	serviceInformationLink(item: string) {
		return cy.getByData(item);
	}

	verifyServiceInformation(links: { text: string; href: string }[]) {
		cy.contains('h3', 'Service information').should('be.visible');
		links.forEach(({ text, href }) => {
			this.serviceInformationLink(text).should('be.visible').and('have.attr', 'href', href);
		});
	}
}

export const portalHeaderAndFooter = new PortalHeaderAndFooter();
