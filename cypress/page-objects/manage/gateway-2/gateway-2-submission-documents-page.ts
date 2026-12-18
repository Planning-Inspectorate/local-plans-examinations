import { BasePage } from '../../base-page.ts';
import { gateway2ReviewDocumentsAnswer, gateway2ConsultationDocuments } from '../../../fixtures/manage/gateway-2.ts';

const actionLinkHrefs: Array<[string, RegExp]> = [
	...Object.values(gateway2ConsultationDocuments).map(({ label, path }): [string, RegExp] => [
		label,
		new RegExp(`^/case/.+/gateway-2/gateway-2/${path}`)
	])
];

class Gateway2SubmissionDocumentsPage extends BasePage {
	constructor() {
		super(/^\/case\/.+\/gateway-2\/gateway-2\/gateway2Documents$/);
	}

	verifyLoaded() {
		super.verifyLoaded();
		this.verifyHeading(gateway2ReviewDocumentsAnswer.heading);
	}

	verifyWorkshopDocumentsAbsent() {
		this.mainContent.should('not.contain.text', 'Workshop document');
		this.mainContent.find('a[href*="gateway-2-workshop-documents"]').should('not.exist');
	}

	verifyDocumentSections() {
		this.verifySubHeading(gateway2ReviewDocumentsAnswer.documentSections.procedural.heading);
		this.verifySubHeading(gateway2ReviewDocumentsAnswer.documentSections.consultation.heading);
		this.verifySubHeading(gateway2ReviewDocumentsAnswer.documentSections.planContent.heading);
	}

	verifyDocumentRows() {
		Object.values(gateway2ConsultationDocuments).forEach(({ label }) => {
			cy.get('.govuk-summary-list__key').contains(label).should('be.visible');
		});
	}

	verifyExpectedActionLinkHrefs() {
		actionLinkHrefs.forEach(([key, href]) => {
			this.verifySummaryRowActionHref(key, href);
		});
	}
}

export const gateway2SubmissionDocumentsPage = new Gateway2SubmissionDocumentsPage();
