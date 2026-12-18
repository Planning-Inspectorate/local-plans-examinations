import { BasePage } from '../base-page.ts';

class SubmissionFailurePage extends BasePage {
	constructor() {
		super('/error/submission-failure');
	}

	get contactUsLink() {
		return cy.getByData('submission-failure-phone');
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
	}

	verifyContent() {
		this.verifyMainContains(
			'Try again later.',
			'We could not complete your submission but we have saved your documents.',
			'If you have any questions, contact us.'
		);
		this.contactUsLink.should('be.visible').and('have.attr', 'href', '/contact');
	}
}

export const submissionFailurePage = new SubmissionFailurePage();
