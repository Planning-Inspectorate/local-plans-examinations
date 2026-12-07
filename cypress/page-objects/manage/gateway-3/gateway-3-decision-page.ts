import { BasePage } from '../../base-page.ts';

export type GW3Decision = 'Proceed' | 'Resubmit';

const decisionPath = /^\/case\/([^/]+)\/gateway-3-report\/gateway-3-submission-(\d+)\/gateway-3-decision-(\d+)$/;

export class Gateway3DecisionPage extends BasePage {
	constructor() {
		super(decisionPath);
	}

	private decisionMap: Record<GW3Decision, number> = {
		Proceed: 1,
		Resubmit: 2
	};

	decisionRadio(decision: GW3Decision) {
		return cy.getByData(`answer-${this.decisionMap[decision]}`);
	}

	verifyDecisionForm() {
		this.verifyHeading('What is the assessment outcome?');
		cy.location('pathname').then((pathname) => {
			const [, reference, submissionNumber] = pathname.match(decisionPath)!;
			this.verifyCaptionL(
				`${decodeURIComponent(reference).replace('-', '/')} - Gateway 3, submission ${submissionNumber}`
			);
		});
		this.decisionRadio('Proceed').parent().should('contain.text', 'Ready: proceed to examination');
		this.decisionRadio('Resubmit').parent().should('contain.text', 'Not ready: resubmission required');
		this.verifySaveAndContinueVisible();
	}

	verifyLoaded() {
		super.verifyLoaded();
		this.verifyDecisionForm();
	}

	verifyDecisionSelected(decision: GW3Decision) {
		this.decisionRadio(decision).should('have.attr', 'checked');
	}

	selectDecision(decision: GW3Decision) {
		this.decisionRadio(decision).should('exist').check();
		this.saveAndContinue();
	}
}
export const gateway3DecisionPage = new Gateway3DecisionPage();
