import { BasePage } from '../../../page-objects/base-page.ts';

export class PortalPlanBasePage extends BasePage {
	get statusTag() {
		return cy.get('.govuk-tag');
	}

	pathFor(planReference: string): string {
		throw new Error(`${this.constructor.name} does not define pathFor for ${planReference}`);
	}

	visit(planReference: string) {
		cy.visit(this.pathFor(planReference));
	}

	verifyPathForPlan(planReference: string) {
		this.verifyPath(this.pathFor(planReference));
	}

	clickAddLink(addCy: string) {
		cy.getByData(addCy).should('be.visible').click();
	}

	verifyDocTableRows(table: Cypress.Chainable, rows: { document: string; status: string; addCy: string }[]) {
		table.within(() => {
			rows.forEach(({ document, status, addCy }) => {
				const row = cy.contains('tr', document);
				row.should('be.visible');
				row.should('contain.text', status);
				cy.getByData(addCy).should('be.visible');
			});
		});
	}

	verifyDocumentSection(table: Cypress.Chainable, heading: string, documents: { document: string; addCy: string }[]) {
		this.verifySubHeading(heading);
		this.verifyDocTableRows(
			table,
			documents.map((document) => ({ ...document, status: 'Not added' }))
		);
		this.verifyTableRowsInOrder(
			table,
			documents.map(({ document }) => document)
		);
	}

	verifyDocumentDownloadLink(table: Cypress.Chainable, document: string, fileName: string) {
		table.within(() => {
			const row = cy.contains('tr', document);
			row
				.contains('a', fileName)
				.should('be.visible')
				.invoke('attr', 'href')
				.then((href) => {
					cy.request(href as string).then((response) => {
						expect(response.status).to.equal(200);
						expect(response.headers['content-disposition']).to.include('attachment');
						expect(response.headers['content-disposition']).to.include(fileName);
					});
				});
		});
	}

	verifyDocumentRowContains(table: Cypress.Chainable, document: string, ...fileNames: string[]) {
		table.within(() => {
			const row = cy.contains('tr', document);
			fileNames.forEach((fileName) => {
				row.should('contain.text', fileName);
			});
			if (fileNames.length > 1) {
				row.find('ul.govuk-list--bullet li').should('have.length', fileNames.length);
			}
		});
	}

	verifyWebsiteLink(table: Cypress.Chainable, website: string) {
		table
			.contains('tr', 'Examination website')
			.contains('a', website)
			.should('be.visible')
			.and('have.attr', 'href', website);
	}

	verifyTableRowsInOrder(table: Cypress.Chainable, documents: string[]) {
		cy.log(`Expected documents: ${documents.length}`);
		console.log(`Expected documents: ${documents.length}`);

		console.log(`Documents: ${JSON.stringify(documents)}`);

		table.within(() => {
			cy.get('tbody tr').then(($rows) => {
				cy.log(`Actual table rows: ${$rows.length}`);

				console.log(
					'Actual table rows:',
					[...$rows].map((row) => row.innerText)
				);
			});

			cy.get('tbody tr').should('have.length', documents.length);

			documents.forEach((document, index) => {
				cy.get('tbody tr').eq(index).should('contain.text', document);
			});
		});
	}

	verifyStatusTag(status: string, colour?: string) {
		this.statusTag.should('be.visible').and('contain.text', status);
		if (colour) this.statusTag.should('have.class', `govuk-tag--${colour}`);
	}

	verifyHyperlink(hyperlink: string) {
		cy.get(`a[href="${hyperlink}"]`)
			.should('be.visible')
			.and('have.attr', 'href', `${hyperlink}`)
			.and('have.attr', 'target', '_blank');
	}
}
