import { portalLogin } from '../../../../flows/portal/login-flow.ts';
import { SUBMISSION_1 } from '../../../../flows/portal/gateway-3-resubmission-flow.ts';
import { gateway3ResubmissionPage } from '../../../../page-objects/portal/gw3-application/gateway-3-resubmission-page.ts';
import type { PlanDetailsFixture } from '../../../../fixtures/portal/types.ts';

const loadPlanDetails = () => cy.fixture<PlanDetailsFixture>('portal/plan-details.json');

describe('Gateway 3 resubmission page content', () => {
	beforeEach(() => {
		portalLogin();
		cy.task('seedGateway3Resubmission');
	});

	after(() => cy.task('clearDb'));

	it('Shows the Gateway 3 resubmission data is displayed correctly', { tags: ['regression'] }, () => {
		loadPlanDetails().then((plan) => {
			gateway3ResubmissionPage.visit(plan.urlReference);
			gateway3ResubmissionPage.verifyLoaded();
			gateway3ResubmissionPage.verifyServiceNavigation('Guidance', 'Sign out');
			gateway3ResubmissionPage.verifyBackLink(`/manage-local-plans/${plan.urlReference}`);
			gateway3ResubmissionPage.verifyCaption(plan.title);
			gateway3ResubmissionPage.verifyResubmissionTag();
			// LPBO-467: single 'View report' link with the issued date, then each
			// previous submission as its own row
			gateway3ResubmissionPage.verifyReportLinkRow(1);
			gateway3ResubmissionPage.reportRow.should('contain.text', `(issued ${SUBMISSION_1.reportDate})`);
			gateway3ResubmissionPage.verifySubmissionRow(1, plan.urlReference, SUBMISSION_1.date);
			gateway3ResubmissionPage.verifySaveAndComeBackLink(`/manage-local-plans/${plan.urlReference}`);
			gateway3ResubmissionPage.verifySubHeading('New or updated documents');
			gateway3ResubmissionPage.verifyMainContains('Add any new or updated documents as indicated in your report.');
			gateway3ResubmissionPage.verifyDocTableRows(gateway3ResubmissionPage.newDocumentsTable, [
				{ document: 'Documents', status: 'Not added', addCy: 'add-documents' }
			]);
			gateway3ResubmissionPage.verifySubmitButton();
		});
	});
});
