import type { PlanDetailsFixture } from '../../../../fixtures/portal/types.ts';
import { portalLogin } from '../../../../flows/portal/login-flow.ts';
import { submissionFailurePage } from '../../../../page-objects/portal/submission-failure-page.ts';
import { contactUsPage } from '../../../../page-objects/portal/contact-us-page.ts';

describe('Submission failure page', () => {
	beforeEach(() => {
		cy.task('clearDb');
		portalLogin();
	});

	after(() => cy.task('clearDb'));

	it('shows the problem with the service page and contact us link', { tags: ['regression'] }, () => {
		cy.fixture<PlanDetailsFixture>('portal/plan-details.json').then((plan) => {
			submissionFailurePage.visitForPlan(plan.urlReference);
			submissionFailurePage.verifyContent();
			submissionFailurePage.contactUsLink.click();
			contactUsPage.verifyLoaded();
		});
	});
});
