import {
	localPlanningAuthority,
	overviewDetailsRows,
	overviewExpectedAnswers,
	overviewSummaryRows,
	planBand,
	planTitle,
	planType,
	programmeOfficer,
	seededCaseNotes
} from '../../../fixtures/manage/overview.ts';
import { BasePage } from '../../base-page.ts';

const serviceNavigationItems = [
	'Overview',
	'Timetable',
	'Gateway 1',
	'Gateway 2',
	'Gateway 3',
	'Examination',
	'Case History'
];

const actionLinkHrefs: Array<[string, RegExp]> = [
	[planTitle.row, /^\/case\/.+\/overview\/case-details\/plan-title$/],
	[planType.row, /^\/case\/.+\/overview\/case-details\/plan-type$/],
	[localPlanningAuthority.row, /^\/case\/.+\/overview\/case-details\/check-lpas$/],
	['Case officer', /^\/case\/.+\/overview\/case-details\/case-officer$/],
	[planBand.row, /^\/case\/.+\/overview\/case-details\/plan-band$/],
	['Contact details', /^\/case\/.+\/overview\/contacts\/check-contact-details$/],
	['Programme officer', /^\/case\/.+\/overview\/contacts\/programme-officer$/],
	['Examination website', /^\/case\/.+\/overview\/contacts\/examination-website$/],
	['Assessor Gateway 2', /^\/case\/.+\/overview\/contacts\/assessor-gateway-2$/],
	['Assessor Gateway 3', /^\/case\/.+\/overview\/contacts\/assessor-gateway-3$/],
	['Examining Inspector 1', /^\/case\/.+\/overview\/contacts\/examining-inspector-1$/],
	['Examining Inspector 2', /^\/case\/.+\/overview\/contacts\/examining-inspector-2$/],
	['Examining Inspector 3', /^\/case\/.+\/overview\/contacts\/examining-inspector-3$/],
	['QA Inspector 1', /^\/case\/.+\/overview\/contacts\/qa-inspector-1$/],
	['QA Inspector 2', /^\/case\/.+\/overview\/contacts\/qa-inspector-2$/],
	['QA Inspector 3', /^\/case\/.+\/overview\/contacts\/qa-inspector-3$/]
];

export class CaseOverviewPage extends BasePage {
	constructor() {
		super(/^\/case\/.+\/overview$/);
	}

	get serviceNavigation() {
		return cy.getByData('service-navigation');
	}

	get deleteCaseButton() {
		return cy.getByData('delete-case-button');
	}

	get headerStatusTag() {
		return cy.getByData('status-tag');
	}

	get overviewRowHeadings() {
		return cy.getByData('overview-details').find('.govuk-summary-list__key');
	}

	get caseNotesDetails() {
		return cy.get('#case-notes-details');
	}

	get caseNoteEntries() {
		return this.caseNotesDetails.find('section');
	}

	openCaseNotes() {
		this.caseNotesDetails.find('summary').should('be.visible').click();
		this.caseNotesDetails.find('#note').should('be.visible');
	}

	addCaseNote(note: string) {
		this.caseNotesDetails.find('#note').clearAndWrite(note);
		this.caseNotesDetails.find('button[type="submit"]').should('be.visible').click();
		this.verifyLoaded();
		this.openCaseNotes();
	}

	verifyCaseNotes(...notes: string[]) {
		this.caseNotesDetails.find('summary').should('contain.text', `${notes.length} case notes`);
		this.caseNoteEntries.should('have.length', notes.length);
		notes.forEach((note, index) => {
			this.caseNoteEntries.eq(index).find('.govuk-body').should('be.visible').and('contain.text', note);
		});
	}

	verifyLatestCaseNoteMetadata(author: string) {
		this.caseNoteEntries
			.first()
			.find('.govuk-hint')
			.invoke('text')
			.should('match', /\d{1,2} [A-Za-z]+ \d{4} at \d{2}:\d{2} by /)
			.and('contain', `by ${author}`);
	}

	verifyCaseNotesContent() {
		this.verifySectionHeading('Case Notes');
		this.caseNotesDetails.should('not.have.attr', 'open');
		this.openCaseNotes();
		this.caseNotesDetails.should(
			'contain.text',
			'These notes are only visible to PINS staff and should be used to share informal progress updates'
		);
		this.caseNotesDetails.should('contain.text', 'You have 500 characters remaining');
		this.caseNotesDetails.find('button[type="submit"]').should('be.visible').and('contain.text', 'Add case note');
		this.verifyCaseNotes(...seededCaseNotes.map(({ text }) => text));
		seededCaseNotes.forEach(({ metadata }, index) => {
			this.caseNoteEntries.eq(index).should('contain.text', metadata);
		});
	}

	sectionHeading(text: string) {
		return cy.contains('h2', text);
	}

	overviewActionLinkFor(key: string) {
		return this.summaryRowActionLink(key);
	}

	verifyLoaded(planTitle?: string) {
		super.verifyLoaded();

		if (planTitle) {
			this.verifyHeading(planTitle);
		}
	}

	verifyServiceNavigation(...items: string[]) {
		const serviceNavigation = this.serviceNavigation.should('be.visible');

		items.forEach((item) => {
			serviceNavigation.should('contain.text', item);
		});
	}

	openServiceNavigationItem(item: string) {
		this.serviceNavigation.contains('a', item).should('be.visible').click();
	}

	verifyExpectedServiceNavigation() {
		this.verifyServiceNavigation(...serviceNavigationItems);
	}

	verifyHeaderStatus(status: string) {
		this.headerStatusTag.should('be.visible').and('contain.text', status);
	}

	verifySectionHeading(text: string) {
		this.sectionHeading(text).should('be.visible');
	}

	verifyExpectedSectionHeadings() {
		this.verifySectionHeading('Overview');
		this.verifySectionHeading('Contacts');
	}

	verifySummaryRows(...keys: string[]) {
		keys.forEach((key) => {
			this.summaryRow(key).should('be.visible');
		});
	}

	verifyExpectedSummaryRows() {
		this.overviewRowHeadings.should('have.length', overviewDetailsRows.length).each(($key, index) => {
			expect($key.text().trim()).to.equal(overviewDetailsRows[index].row);
		});

		overviewSummaryRows.forEach(({ row }) => {
			this.verifySummaryRows(row);
		});
	}

	verifyExpectedSeededAnswers() {
		overviewExpectedAnswers.forEach(({ row, display }) => {
			this.verifySummaryRowContains(row, display);
		});

		this.verifySummaryRowContains(
			localPlanningAuthority.row,
			localPlanningAuthority.lpa1Value,
			localPlanningAuthority.lpa2Value
		);

		this.verifySummaryRowContains(
			'Contact details',
			'Jane',
			'Smith',
			'jane@lpa.gov.uk',
			'01234567890',
			'Bob',
			'Johnson',
			'bob@lpa.gov.uk'
		);

		this.verifySummaryRowContains(
			programmeOfficer.row,
			programmeOfficer.values.firstName,
			programmeOfficer.values.lastName,
			programmeOfficer.values.email
		);
	}

	verifyActionLinkHref(key: string, pathPattern: RegExp) {
		this.verifySummaryRowActionHref(key, pathPattern, this.overviewActionLinkFor(key));
	}

	verifyExpectedActionLinkHrefs() {
		actionLinkHrefs.forEach(([key, pathPattern]) => {
			this.verifyActionLinkHref(key, pathPattern);
		});
	}

	openActionLinkFor(key: string) {
		this.overviewActionLinkFor(key).should('be.visible').click();
	}

	verifyDeleteCaseButton() {
		this.deleteCaseButton
			.should('be.visible')
			.and('have.attr', 'href')
			.and('match', /^\/case\/.+\/delete-case$/);
	}

	verifyExaminationWebsiteHyperlink(hyperlink: string) {
		cy.get(`a[href="${hyperlink}"]`)
			.should('be.visible')
			.and('have.attr', 'href', `${hyperlink}`)
			.and('have.attr', 'target', '_blank');
	}

	navigateToDeletePage() {
		this.deleteCaseButton.should('be.visible').click();
	}

	verifySummaryRowDoesNotContain(key: string, ...values: string[]) {
		values.forEach((value) => {
			this.summaryRowValue(key).should('not.contain.text', value);
		});
	}
}

export const caseOverviewPage = new CaseOverviewPage();
