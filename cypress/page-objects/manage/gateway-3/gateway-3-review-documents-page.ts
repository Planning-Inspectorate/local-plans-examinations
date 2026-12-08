import { BasePage } from '../../base-page.ts';
import {
	gateway3DecisionAnswer,
	gateway3ExaminationWebsiteDocumentLabel,
	gateway3MissingDocumentError,
	gateway3ReviewDocumentsAnswer
} from '../../../fixtures/manage/gateway-3.ts';
import {
	CONSULTATION_DOCUMENTS_SET,
	DOCUMENT_LABELS,
	PLAN_CONTENT_EVIDENCE_BACKGROUND_DOCUMENTS_SET,
	PROCEDURAL_DOCUMENTS_SET
} from '@pins/local-plans-database/src/seed/static-data/ids/document-set.ts';

const gateway3SubmissionPath = (path: string) =>
	new RegExp(`^/case/.+/gateway-3/gateway-3-submission-(\\d+)/${path}-(\\d+)$`);

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Match filenames as full text rather than prefixes.
const exactText = (text: string) => new RegExp(`^\\s*${escapeRegExp(text)}\\s*$`);

class Gateway3ReviewDocumentsPage extends BasePage {
	constructor() {
		super(gateway3SubmissionPath(gateway3ReviewDocumentsAnswer.path));
	}

	get issueDecisionButton() {
		return cy.getByData('issue-decision-button');
	}

	get previousReportLink() {
		return this.mainContent.contains('a', 'View report');
	}

	get previousDocumentsLink() {
		return this.mainContent.contains('a', 'View documents');
	}

	get proceduralDocumentsSection() {
		return cy.get(`#${gateway3ReviewDocumentsAnswer.documentSections.procedural.id}`);
	}

	get consultationDocumentsSection() {
		return cy.get(`#${gateway3ReviewDocumentsAnswer.documentSections.consultation.id}`);
	}

	get planContentDocumentsSection() {
		return cy.get(`#${gateway3ReviewDocumentsAnswer.documentSections.planContent.id}`);
	}

	get missingDocumentErrorSummary() {
		return cy.getByData('error-summary');
	}

	missingDocumentErrorLink(documentLabel: string) {
		return this.errorSummaryList.contains('a', gateway3MissingDocumentError(documentLabel));
	}

	documentRow(documentLabel: string) {
		return cy.contains('.govuk-summary-list__key', exactText(documentLabel)).parent('.govuk-summary-list__row');
	}

	verifyLoaded(reference?: string) {
		super.verifyLoaded();
		cy.location('pathname').then((pathname) => {
			const submissionNumber = pathname.match(/gateway-3-submission-(\d+)/)?.[1];
			if (!submissionNumber) {
				throw new Error('Review page URL is missing the submission number');
			}
			this.verifyHeading(`${gateway3ReviewDocumentsAnswer.heading} ${submissionNumber}`);
		});
		if (reference) {
			this.verifyCaptionL(reference);
		}
	}

	verifyDocumentSections() {
		this.proceduralDocumentsSection
			.should('be.visible')
			.and('contain.text', gateway3ReviewDocumentsAnswer.documentSections.procedural.heading);
		this.consultationDocumentsSection
			.should('be.visible')
			.and('contain.text', gateway3ReviewDocumentsAnswer.documentSections.consultation.heading);
		this.planContentDocumentsSection
			.should('be.visible')
			.and('contain.text', gateway3ReviewDocumentsAnswer.documentSections.planContent.heading);
	}

	verifyDocumentRowsInSections() {
		const documentSections = [
			{
				section: this.proceduralDocumentsSection,
				fields: Object.keys(PROCEDURAL_DOCUMENTS_SET)
			},
			{
				section: this.consultationDocumentsSection,
				fields: Object.keys(CONSULTATION_DOCUMENTS_SET)
			},
			{
				section: this.planContentDocumentsSection,
				fields: ['examinationWebsite', ...Object.keys(PLAN_CONTENT_EVIDENCE_BACKGROUND_DOCUMENTS_SET)]
			}
		];

		documentSections.forEach(({ section, fields }) => {
			const expectedLabels = fields.map((field) => DOCUMENT_LABELS[field]);
			section.find('.govuk-summary-list__key').should(($keys) => {
				const labels = $keys.toArray().map((key) => key.textContent?.replace(/\s+/g, ' ').trim());
				expectedLabels.forEach((label) => assert.include(labels, label));
			});
		});
	}

	verifyDocumentAdded(documentLabel: string, fileName: string) {
		this.documentRow(documentLabel).find('.govuk-summary-list__value').should('contain.text', fileName);
	}

	verifyDocumentNotAdded(documentLabel: string, display: string = gateway3ReviewDocumentsAnswer.notAddedDisplay) {
		this.documentRow(documentLabel).find('.govuk-summary-list__value').should('contain.text', display);
	}

	verifyDocumentDownloadLinks(documentLabel: string, ...fileNames: string[]) {
		this.documentRow(documentLabel).find('.govuk-summary-list__value a').should('have.length', fileNames.length);
		fileNames.forEach((fileName) => {
			const fileLink = this.documentRow(documentLabel)
				.find('.govuk-summary-list__value')
				.contains('a', exactText(fileName));
			fileLink
				.should('be.visible')
				.and('have.attr', 'href')
				.and('match', /^(?:https?:\/\/[^/]+)?\/case\/[^/]+\/download-case-document\/[^/]+$/);
		});
	}

	verifyResubmissionDocumentAdded(fileName: string) {
		cy.contains('h2', 'New or updated documents').next('ul').contains('a', exactText(fileName)).should('be.visible');
	}

	verifyPreviousSubmissionLinks(reportIssuedDate: string, submittedDate: string) {
		this.previousReportLink.should('be.visible').and('have.attr', 'href').and('include', '/download-case-document/');
		this.previousReportLink.parent().should('contain.text', `(issued on ${reportIssuedDate})`);
		this.previousDocumentsLink.parent().should('contain.text', `(submitted ${submittedDate})`);
	}

	openPreviousSubmission() {
		this.previousDocumentsLink.should('be.visible').click();
		this.verifyLoaded();
		this.issueDecisionButton.should('not.exist');
	}

	verifyNoDocumentDownload(documentLabel: string) {
		this.documentRow(documentLabel)
			.find('.govuk-summary-list__value a[href*="/download-case-document/"]')
			.should('not.exist');
	}

	verifyDocumentDownload(documentLabel: string, fileName: string) {
		this.verifyDocumentDownloadLinks(documentLabel, fileName);
	}

	verifyExaminationWebsiteLink(text: string, href: string) {
		this.documentRow(gateway3ExaminationWebsiteDocumentLabel)
			.find('[data-cy="examination-website-link"]')
			.should('be.visible')
			.and('have.text', text)
			.and('have.attr', 'target', '_blank')
			.and('have.attr', 'href', href);
	}

	verifyIssueDecisionHref() {
		this.issueDecisionButton
			.should('be.visible')
			.and('have.attr', 'href')
			.and('match', new RegExp(`/gateway-3/gateway-3-submission-(\\d+)/${gateway3DecisionAnswer.path}-(\\d+)$`));
	}

	issueDecision() {
		this.issueDecisionButton.should('be.visible').click();
	}

	verifyMissingDocumentErrors(...missingDocumentLabels: string[]) {
		this.missingDocumentErrorSummary
			.should('be.visible')
			.and('contain.text', gateway3ReviewDocumentsAnswer.errorSummaryTitle);
		this.errorSummaryList.find('a').should('have.length', missingDocumentLabels.length);
		missingDocumentLabels.forEach((documentLabel) => {
			this.missingDocumentErrorLink(documentLabel).should('be.visible');
		});
	}

	verifyNoMissingDocumentErrorFor(...addedDocumentLabels: string[]) {
		addedDocumentLabels.forEach((documentLabel) => {
			this.errorSummaryList.should('not.contain.text', gateway3MissingDocumentError(documentLabel));
		});
	}

	verifyNoMissingDocumentErrors() {
		this.missingDocumentErrorSummary.should('not.exist');
	}

	verifyMissingDocumentErrorLinksToRow(documentLabel: string) {
		this.missingDocumentErrorLink(documentLabel)
			.invoke('attr', 'href')
			.then((errorHref) => {
				expect(errorHref, `error link for "${documentLabel}"`).to.match(/^#document-/);
				cy.get(String(errorHref))
					.should('have.text', documentLabel)
					.closest('.govuk-summary-list__key')
					.should('exist')
					.closest(
						`#${gateway3ReviewDocumentsAnswer.documentSections.procedural.id}, #${gateway3ReviewDocumentsAnswer.documentSections.consultation.id}, #${gateway3ReviewDocumentsAnswer.documentSections.planContent.id}`
					)
					.should('exist');
			});
	}

	followMissingDocumentErrorLink(documentLabel: string) {
		this.missingDocumentErrorLink(documentLabel)
			.invoke('attr', 'href')
			.then((errorHref) => {
				this.missingDocumentErrorLink(documentLabel).click();
				cy.location('hash').should('eq', errorHref);
				cy.get(String(errorHref)).should('be.visible');
			});
	}
}

export const gateway3ReviewDocumentsPage = new Gateway3ReviewDocumentsPage();
