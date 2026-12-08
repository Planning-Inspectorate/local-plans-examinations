import { portalLoginWithSession, SECOND_TEST_EMAIL } from '../../../../flows/portal/login-flow.ts';
import type { PlanDetailsFixture } from '../../../../fixtures/portal/types.ts';
import { examinationDeclarationPage } from '../../../../page-objects/portal/examination/declaration-page.ts';
import { examinationSubmissionCompletePage } from '../../../../page-objects/portal/examination/examination-submission-complete-page.ts';
import { examinationPage } from '../../../../page-objects/portal/examination/examination-application-page.ts';
import { openSeededExaminationDeclarationPage } from '../../../../flows/portal/examination-submission-flow.ts';

const loadPlanDetails = () => cy.fixture<PlanDetailsFixture>('portal/plan-details.json');

describe('Examination Declaration page journeys', () => {
	beforeEach(() => {
		cy.task('clearDb');
		cy.task('seedCase', { contactEmail: SECOND_TEST_EMAIL });
		portalLoginWithSession(SECOND_TEST_EMAIL);
		loadPlanDetails().then((plan) => {
			openSeededExaminationDeclarationPage(plan);
		});
	});

	afterEach(() => {
		cy.task('clearDb');
	});

	it('Navigates to Examination submission when back link is clicked', { tags: ['smoke'] }, () => {
		loadPlanDetails().then((plan) => {
			examinationDeclarationPage.verifyLoaded();

			examinationDeclarationPage.goBack();
			examinationPage.verifyPathForPlan(plan.urlReference);
		});
	});

	it(
		'Confirms submission and records the submitting contact rather than the original case email',
		{ tags: ['smoke'] },
		() => {
			loadPlanDetails().then((plan) => {
				examinationDeclarationPage.verifyLoaded();

				examinationDeclarationPage.confirmSubmissionButton.click();
				examinationSubmissionCompletePage.verifyPathForPlan(plan.urlReference);
				examinationPage.visit(plan.urlReference);
				examinationPage.verifyLoaded();
				examinationPage.verifySubmissionData(
					new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }),
					SECOND_TEST_EMAIL
				);
			});
		}
	);
});
