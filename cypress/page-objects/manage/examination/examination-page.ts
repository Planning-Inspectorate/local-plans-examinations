import { GatewayBasePage } from '../base/gateway-page.ts';
import {
	examinationDocuments,
	examinationPause,
	examinationReport,
	soundUnsound,
	soundUnsoundDate,
	QAInspectorAnswers
} from '../../../fixtures/manage/examination.ts';

export class ExaminationPage extends GatewayBasePage {
	constructor() {
		super(/^\/case\/.+\/examination$/);
	}

	get qaInspectorList() {
		return cy.getByData('qa-inspectors-list');
	}

	get hearingsHeadings() {
		return cy.getByData('hearing-heading');
	}

	verifyNoSubmissionDocumentsReviewLink() {
		this.summaryRow(examinationDocuments.row).find('a').should('not.exist');
	}

	get addHearingLink() {
		return cy.getByData('add-hearing');
	}

	get qaInspectorsSection() {
		return cy.getByData('qa-inspectors-section');
	}

	get addQaInspectorLink() {
		return cy.getByData('add-qa-inspector');
	}

	removeQaInspectorLink(number = 1) {
		return cy.getByData(`remove-qa-inspector-${number}`);
	}

	openAddQaInspector() {
		this.addQaInspectorLink.should('be.visible').click();
	}

	verifyNoQaInspectors() {
		this.qaInspectorsSection.should('be.visible');
		this.qaInspectorsSection.find('.govuk-summary-list').should('not.exist');
		this.addQaInspectorLink.should('be.visible').and('have.text', 'Add QA inspector');
	}

	verifyQaInspectorLinkBefore(row: string) {
		this.addQaInspectorLink.then(($link) => {
			this.summaryRow(row).then(($row) => {
				const position = $link[0].compareDocumentPosition($row[0]);
				expect(
					position & Node.DOCUMENT_POSITION_FOLLOWING,
					'QA inspector link precedes the QA summary row'
				).to.be.greaterThan(0);
			});
		});
	}

	verifyQaInspector(number: number, name: string, appointedDate: string, removeHref?: RegExp) {
		this.qaInspectorsSection.should('be.visible');
		this.qaInspectorsSection.within(() => {
			this.verifySummaryRowContains(`QA inspector ${number}`, name);
			this.verifySummaryRowContains(`QA inspector ${number} appointed`, appointedDate);
			this.summaryRow(`QA inspector ${number}`).find(`[data-cy="remove-qa-inspector-${number}"]`).should('be.visible');
			this.summaryRow(`QA inspector ${number} appointed`)
				.find(`[data-cy="remove-qa-inspector-${number}"]`)
				.should('not.exist');
		});
		this.removeQaInspectorLink(number).should('be.visible').and('contain.text', 'Remove');
		if (removeHref) this.removeQaInspectorLink(number).should('have.attr', 'href').and('match', removeHref);
		this.addQaInspectorLink.should('be.visible');
	}

	openRemoveQaInspector(number = 1) {
		this.removeQaInspectorLink(number).should('be.visible').click();
	}

	cancelHearingLink(hearingNumber: string) {
		return cy.getByData(`cancelHearing${hearingNumber}`);
	}

	get addQALink() {
		return cy.getByData(QAInspectorAnswers.QAInspectorName.addLinkCyData);
	}

	removeQALink(QANumber: string) {
		return cy.getByData(`remove-qa-inspector-${QANumber}`);
	}

	get pauseLink() {
		return cy.getByData('pause-examination');
	}

	pauseSummary(number = 1) {
		return cy.getByData(`pause-details-${number}`);
	}

	startPause() {
		this.verifyLoaded();
		this.pauseLink.should('be.visible').click();
	}

	verifyPauseDetails(number = 1, date = examinationPause.display, details = examinationPause.details) {
		this.verifyLoaded();
		this.verifySubHeading(`Pause ${number} details`);
		this.pauseSummary(number).within(() => {
			this.verifySummaryRowContains('Examination pause date', date);
			this.verifySummaryRowContains('Pause details', details);
		});
	}

	verifyPaused(number = 1, date = examinationPause.display, details = examinationPause.details) {
		this.verifyPauseDetails(number, date, details);
		this.verifyHeaderStatus('Paused');
		this.verifyNotificationBanner(examinationPause.banner);
		this.pauseSummary(number).within(() => {
			this.summaryRowActionLink('Examination restart date').should('contain.text', 'Add');
		});
		this.pauseLink.should('not.exist');
	}

	verifyRestartDetails() {
		this.verifyPauseDetails();
		this.pauseSummary().within(() => {
			this.verifySummaryRowContains('Examination restart date', examinationPause.restartDisplay);
			this.verifySummaryRowContains('Pause restart details', examinationPause.restartDetails);
		});
	}

	verifyRestarted() {
		this.verifyRestartDetails();
		this.verifyHeaderStatus('Exam in progress');
		this.verifyNotificationBannerAbsent(examinationPause.banner);
		this.pauseLink.should('be.visible').and('have.text', 'Pause again');
	}

	verifyNoPause() {
		this.verifyLoaded();
		this.verifyHeaderStatus('Exam in progress');
		this.pauseSummary().should('not.exist');
		this.pauseLink.should('be.visible').and('have.text', 'Pause examination');
		this.verifyNotificationBannerAbsent(examinationPause.banner);
		this.verifyNotificationBannerAbsent('Changes saved');
	}

	addHearing() {
		this.verifyLoaded();
		this.addHearingLink.should('be.visible').and('have.text', 'Add hearing').click();
	}

	cancelHearing(hearingNumber: string) {
		this.verifyLoaded();
		this.cancelHearingLink(hearingNumber)
			.should('be.visible')
			.and('have.text', `Cancel hearing ${hearingNumber}`)
			.click();
	}

	addInspector() {
		this.verifyLoaded();
		this.addQALink.should('be.visible').and('have.text', 'Add QA inspector').click();
	}

	removeInspector(QANumber: string) {
		this.verifyLoaded();
		this.removeQALink(QANumber).click();
	}

	verifyNoQAInspectors() {
		this.qaInspectorList.should('not.exist');
	}

	verifyNotificationBannerAbovePlanTitle(message: string) {
		this.notificationBanner
			.filter(`:contains("${message}")`)
			.should('have.length', 1)
			.then(($banner) => {
				this.pageHeading.then(($planTitle) => {
					const position = $banner[0].compareDocumentPosition($planTitle[0]);
					expect(position & Node.DOCUMENT_POSITION_FOLLOWING, 'plan title follows the banner').to.be.greaterThan(0);
				});
			});
	}

	verifyHearingCancelled(hearingNumber: string, remoteLink: string) {
		this.verifyLoaded();
		this.cancelHearingLink(hearingNumber).should('not.exist');
		this.mainContent.should('not.contain.text', remoteLink);
	}

	verifyReportIssued(outcome: string) {
		this.verifyLoaded();
		this.verifyNotificationBanner(examinationReport.issuedMessage);
		this.verifySummaryRowContains(examinationReport.row, '1 document added');
		this.verifySummaryRowContains(soundUnsound.row, outcome);
	}

	verifyReportDetails(documentCount: number, outcome: string, issuedDate: string) {
		this.verifyLoaded();
		const documentSummary = documentCount
			? `${documentCount} document${documentCount === 1 ? '' : 's'} added`
			: 'Not provided';
		this.verifySummaryRowContains(examinationReport.row, documentSummary);
		// LPBO-478: the Outcome and Report issued rows only appear on the tab once a
		// report has been uploaded, so they are absent when checking the empty state.
		if (documentCount > 0) {
			this.verifySummaryRowContains(soundUnsound.row, outcome);
			this.verifySummaryRowContains(soundUnsoundDate.row, issuedDate);
		}
	}

	verifyNoReport() {
		this.verifyReportDetails(0, 'Not started', 'Not started');
		this.summaryRowActionLink(examinationReport.row).should('contain.text', 'Add');
		this.verifySummaryRowActionHref(examinationReport.row, /^\/case\/.+\/examination\/outcome\/plan-outcome$/);
	}

	verifySectionContent(heading: string, section: string, rows: Array<{ row: string; display: string; path: string }>) {
		this.verifyBackLink('/');
		this.verifySectionHeading(heading);
		this.verifyExpectedRows(rows);
		this.verifyExpectedAnswers(rows);
		this.verifyExpectedActionLinkHrefs(section, rows);
	}

	verifyExpectedRows(rows: Array<{ row: string }>) {
		rows.forEach(({ row }) => {
			this.summaryRow(row).should('be.visible');
		});
	}

	verifyExpectedAnswers(rows: Array<{ row: string; display: string }>) {
		rows.forEach(({ row, display }) => {
			this.verifySummaryRowContains(row, display);
		});
	}

	verifyExpectedActionLinkHrefs(section: string, rows: Array<{ row: string; path: string }>) {
		rows.forEach(({ row, path }) => {
			this.verifySummaryRowActionHref(row, new RegExp(`^/case/.+/examination/${section}/${path}$`));
		});
	}
	// Both rows must be in the same summary list, with the second directly after the first
	verifyRowOrder(firstRow: string, secondRow: string) {
		this.summaryRow(firstRow)
			.next('.govuk-summary-list__row')
			.find('.govuk-summary-list__key')
			.should('contain.text', secondRow);
	}

	verifyHearingsOrder(...hearingNumbers: number[]) {
		this.hearingsHeadings.should('have.length', hearingNumbers.length);
		hearingNumbers.forEach((hearingNumbers, index) => {
			this.hearingsHeadings.eq(index).should('have.text', `Hearing ${hearingNumbers} details`);
		});
	}
}

export const examinationPage = new ExaminationPage();
