import { BasePage } from '../../base-page.ts';

const expectedDate = new Date().toLocaleDateString('en-GB', {
	day: 'numeric',
	month: 'short',
	year: 'numeric',
	timeZone: 'Europe/London'
});

export class CaseHistoryPage extends BasePage {
	constructor() {
		super(/^\/case\/.+\/overview$/);
	}

	get table() {
		return cy.getByData('case-history-table');
	}

	verifyLoaded() {
		super.verifyLoaded();
		this.verifySearch('?section=case-history');
		cy.contains('h2', 'Case history').should('be.visible');
	}

	verifyTableHeadings() {
		this.table.find('thead th').should('have.length', 3);
		this.table.find('thead').within(() => {
			cy.contains('th', 'Timestamp').should('be.visible');
			cy.contains('th', 'Activity').should('be.visible');
			cy.contains('th', 'User').should('be.visible');
		});
	}

	verifyHistoryEvent(event: string, user = 'Unknown') {
		this.table
			.contains('[data-cy="case-history-event"]', event)
			.closest('tr')
			.within(() => {
				cy.getByData('case-history-date')
					.should('contain.text', expectedDate)
					.invoke('text')
					.should('match', /, ([01]\d|2[0-3]):[0-5]\d$/);
				cy.getByData('case-history-event').should('contain.text', event);
				cy.getByData('case-history-user').should('contain.text', user);
			});
	}

	verifyOnlyHistoryEvent(event: string) {
		this.verifyHistoryEvent(event);

		this.table.within(() => {
			cy.getByData('case-history-event').should('have.length', 2); //includes case creation event
		});
	}
}

export const caseHistoryPage = new CaseHistoryPage();
