import { portalLogin, TEST_EMAIL } from '../../../../flows/portal/login-flow.ts';
import { openSeededExaminationSubmission } from '../../../../flows/portal/examination-submission-flow.ts';
import type { PlanDetailsFixture } from '../../../../fixtures/portal/types.ts';
import { examinationPage } from '../../../../page-objects/portal/examination/examination-application-page.ts';
import { examinationSubmissionAppendix } from '../../../../fixtures/portal/examination-uploads.ts';
import { examinationSubmissionWebsite } from '../../../../fixtures/portal/examination-website.ts';

const loadPlanDetails = () => cy.fixture<PlanDetailsFixture>('portal/plan-details.json');
const today = new Date();
const todayDisplay = today.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

describe('Examination application page content after submission', () => {
	beforeEach(() => {
		cy.task('clearDb');
		portalLogin();
		cy.task('seedExaminationDeclarationDocuments', { documents: [examinationSubmissionAppendix] });
		loadPlanDetails().then((plan) => {
			openSeededExaminationSubmission(plan);
		});
	});

	after(() => cy.task('clearDb'));

	it('Shows the Examination submission data has been recorded correctly', { tags: ['regression'] }, () => {
		loadPlanDetails().then((plan) => {
			examinationPage.visit(plan.urlReference);
			examinationPage.verifySubmittedContent(plan.title);

			examinationPage.verifyStatusTag(plan.submitted, 'yellow');
			examinationPage.verifySubmissionData(todayDisplay, TEST_EMAIL);

			examinationPage.verifySubHeading('Documents');
			examinationPage.verifySubmittedDocuments();
			examinationPage.verifyNoAddOrChangeLinks();
			examinationPage.verifyHyperlink(examinationSubmissionWebsite.value);
			examinationPage.verifySubmitExaminationNotShown();
		});
	});
});
