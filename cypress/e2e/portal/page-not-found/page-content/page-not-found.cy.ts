import { portalLogin } from '../../../../flows/portal/login-flow.ts';
import { cleanupPreparedPlanDetails, preparePlanDetails } from '../../../../flows/portal/plan-flow.ts';
import type { PlanDetailsFixture } from '../../../../fixtures/portal/types.ts';
import { portalPageNotFoundPage } from '../../../../page-objects/portal/page-not-found-page.ts';

describe('Portal page not found', () => {
	let planDetails: PlanDetailsFixture;

	beforeEach(() => {
		preparePlanDetails().then((plan) => {
			planDetails = plan;
		});
		portalLogin();
	});
	afterEach(cleanupPreparedPlanDetails);

	it('shows page not found for a misspelt page under a real plan', { tags: ['regression'] }, () => {
		const path = `/manage-local-plans/${planDetails.urlReference}/gateway-2-subission`;
		portalPageNotFoundPage.visit(path);
		portalPageNotFoundPage.verifyPageContent(path);
	});

	it('shows page not found for a plan that does not exist', { tags: ['regression'] }, () => {
		const path = '/manage-local-plans/PLAN-901';
		portalPageNotFoundPage.visit(path);
		portalPageNotFoundPage.verifyPageContent(path);
	});

	it('shows page not found for a page under a plan that does not exist', { tags: ['regression'] }, () => {
		const path = '/manage-local-plans/PLAN-901/gateway-2-submission';
		portalPageNotFoundPage.visit(path);
		portalPageNotFoundPage.verifyPageContent(path);
	});
});
