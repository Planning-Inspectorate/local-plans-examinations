import { BasePage } from '../base-page.ts';

class SubmissionFailurePage extends BasePage {
	constructor() {
		super('/error/submission-failure');
	}

	get returnToPlanLink() {
		return cy.getByData('submission-failure-return-link');
	}

	visitForPlan(planReference: string) {
		cy.intercept('GET', '/error/submission-failure*').as('submissionFailure');
		cy.visit('/error/submission-failure', { qs: { planReference }, failOnStatusCode: false });
		cy.wait('@submissionFailure').its('response.statusCode').should('eq', 500);
		this.verifyLoaded();
	}

	verifyLoaded() {
		super.verifyLoaded();
		this.verifyHeading('Sorry, there is a problem with the service');
		this.returnToPlanLink.should('be.visible');
	}

	verifyContent() {
		this.verifyMainContains(
			"Something went wrong and your submission wasn't completed. Your answers have been saved.",
			'You can return to your plan and try again.',
			'Contact the Planning Inspectorate Customer Support if you have any questions:',
			'Phone:'
		);
		cy.getByData('submission-failure-phone')
			.should('be.visible')
			.and('have.text', '0303 444 5000')
			.and('have.attr', 'href', 'tel:03034445000');
	}

	returnToPlan(planReference: string) {
		this.returnToPlanLink.should('have.attr', 'href', `/manage-local-plans/${planReference}`).click();
	}
}

export const submissionFailurePage = new SubmissionFailurePage();
