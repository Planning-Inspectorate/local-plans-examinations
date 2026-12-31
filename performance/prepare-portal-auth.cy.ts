import { portalLoginWithSession } from '../cypress/flows/portal/login-flow.ts';
import { myPlansPage } from '../cypress/page-objects/portal/my-plans-page.ts';
import { planDetailsPage } from '../cypress/page-objects/portal/plan-details/plan-details-page.ts';

describe('Prepare independent Portal performance sessions', () => {
	const references: string[] = Cypress.env('portalReferences');

	references.forEach((reference, index) => {
		it(`authenticates reader ${index + 1}`, () => {
			cy.then(() => Cypress.session.clearAllSavedSessions());
			portalLoginWithSession(Cypress.env('portalEmail'));
			myPlansPage.verifyLoaded();
			myPlansPage.openPlan(reference);
			planDetailsPage.verifyLoaded();
			cy.getCookies({ log: false }).then((cookies) => {
				cy.task('savePerformanceCookies', { index, cookies }, { log: false });
			});
		});
	});
});
