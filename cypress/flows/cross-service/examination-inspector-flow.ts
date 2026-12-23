export const assignExaminationInspectorInManage = (reference: string, inspector: string) => {
	cy.origin(Cypress.env('manageBaseUrl'), { args: { reference, inspector } }, ({ reference }) => {
		cy.visit(`/case/${encodeURIComponent(reference)}/examination`);
		cy.get('[data-cy="add-inspector"]').click();

		cy.get('input#examiningInspector1').should('be.visible').click().type('Inspector 1');
		cy.get('[data-cy="button-save-and-continue"]').click();
		cy.get('[data-cy="issue-document-notification"]').click();
		cy.get('.govuk-summary-list__value').contains('Inspector 1').should('be.visible');
	});
};
