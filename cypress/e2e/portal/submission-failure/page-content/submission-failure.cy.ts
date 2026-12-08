import type { PlanDetailsFixture } from '../../../../fixtures/portal/types.ts';
import { portalLogin } from '../../../../flows/portal/login-flow.ts';
import { planDetailsPage } from '../../../../page-objects/portal/plan-details/plan-details-page.ts';
import { submissionFailurePage } from '../../../../page-objects/portal/submission-failure-page.ts';

describe('Submission failure page', () => {
	beforeEach(() => {
		cy.task('clearDb');
		portalLogin();
	});

	after(() => cy.task('clearDb'));

	it('shows the recovery information and returns to the affected plan', { tags: ['regression'] }, () => {
		cy.fixture<PlanDetailsFixture>('portal/plan-details.json').then((plan) => {
			submissionFailurePage.visitForPlan(plan.urlReference);
			submissionFailurePage.verifyContent();
			submissionFailurePage.returnToPlan(plan.urlReference);
			planDetailsPage.verifyLoaded();
			planDetailsPage.verifyMetadataValue('Reference', plan.reference);
		});
	});
});
