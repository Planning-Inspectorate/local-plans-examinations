import {
	examinationApplicationDocuments,
	examinationSeededSubmissionDocuments,
	examinationSubmissionAppendix
} from '../../../fixtures/portal/examination-uploads.ts';
import { PortalPlanBasePage } from '../base/portal-plan-page.ts';
import { examinationSubmissionWebsite } from '../../../fixtures/portal/examination-website.ts';

const examinationHeading = 'Examination';

export class ExaminationPage extends PortalPlanBasePage {
	constructor() {
		super(/^\/manage-local-plans\/[^/]+\/examination$/);
	}

	pathFor(planReference: string) {
		return `/manage-local-plans/${planReference}/examination`;
	}

	get saveAndComeBackLink() {
		return cy.getByData('save-and-come-back');
	}

	get checkTheGuidanceLink() {
		return cy.get('.govuk-inset-text .govuk-link');
	}

	get examinationDetailsTable() {
		return cy.getByData('examination-details-table');
	}

	get examinationReportValue() {
		return cy.getByData('examination-report-value');
	}

	get submitExaminationButton() {
		return cy.getByData('submit-examination');
	}

	get readyToSubmitHeading() {
		return cy.getByData('ready-to-submit-section');
	}

	verifyLoaded() {
		super.verifyLoaded();
		this.verifyHeading(examinationHeading);
	}

	verifySubmittedContent(planTitle: string) {
		this.verifyLoaded();
		this.verifyHeading('Examination submission');
		this.verifyCaption(planTitle);
		this.pageHeading.closest('.govuk-grid-row').next('hr').should('be.visible');
		this.examinationDetailsTable.find('thead th').should('have.length', 2);
	}

	verifyExaminationReportDownloads(fileName: string, issuedDate: string) {
		this.examinationReportValue
			.should('contain.text', `issued on ${issuedDate}`)
			.contains('a', fileName)
			.should('be.visible')
			.invoke('attr', 'href')
			.then((href) => {
				cy.request(href as string).then((response) => {
					expect(response.status).to.equal(200);
					expect(response.headers['content-disposition']).to.include(`attachment; filename="${fileName}"`);
				});
			});
	}

	verifyCheckTheGuidanceLink() {
		this.checkTheGuidanceLink
			.should('be.visible')
			.and('contain.text', 'check the guidance')
			.and('have.attr', 'href', `/guidance`);
	}

	verifyRequiredDocuments() {
		this.examinationDetailsTable.within(() => {
			examinationApplicationDocuments.required.forEach(({ document, addCy }) => {
				cy.contains('tr', document).within(() => {
					cy.get('.govuk-hint').should('be.visible').and('have.text', 'Required');
					cy.getByData(addCy).should('be.visible');
				});
			});
		});
	}

	verifyOptionalDocuments() {
		this.examinationDetailsTable.within(() => {
			examinationApplicationDocuments.optional.forEach(({ document, addCy }) => {
				cy.contains('tr', document).within(() => {
					cy.get('.govuk-hint').should('not.exist');
					cy.getByData(addCy).should('be.visible');
				});
			});
		});
	}

	verifySaveAndComeBackLink(href: string) {
		this.saveAndComeBackLink
			.should('be.visible')
			.and('contain.text', 'Save and come back later')
			.and('have.attr', 'href', href);
	}

	verifySubmitExaminationButton() {
		this.submitExaminationButton.should('be.visible').and('contain.text', 'Submit').and('have.attr', 'type', 'submit');
	}

	verifySubmissionData(todayDisplay: string, submitterEmail: string) {
		cy.getByData('submission-copy')
			.should('be.visible')
			.invoke('text')
			.should('match', /^Examination submission: .+ at \d{2}:\d{2} by .+$/)
			.and('include', todayDisplay)
			.and('include', submitterEmail);
	}

	verifySubmittedDocuments() {
		this.verifyWebsiteLink(this.examinationDetailsTable, examinationSubmissionWebsite.value);
		examinationSeededSubmissionDocuments.forEach(({ document, fileName }) => {
			this.verifyDocumentRowContains(this.examinationDetailsTable, document, fileName);
		});
		const { document, fileName } = examinationSeededSubmissionDocuments[0];
		this.verifyDocumentRowContains(
			this.examinationDetailsTable,
			document,
			fileName,
			examinationSubmissionAppendix.fileName
		);
		this.examinationDetailsTable.contains('tr', document).within(() => {
			cy.get('td').first().should('have.text', document);
			cy.get('td').eq(1).contains('a', fileName).should('have.attr', 'href').and('include', '/download-document/');
		});
	}

	verifyNoAddOrChangeLinks() {
		cy.get('[data-cy^="add-"]').should('not.exist');
		cy.contains('a', 'Change').should('not.exist');
	}

	verifySubmitExaminationNotShown() {
		this.submitExaminationButton.should('not.exist');
	}
}

export const examinationPage = new ExaminationPage();
