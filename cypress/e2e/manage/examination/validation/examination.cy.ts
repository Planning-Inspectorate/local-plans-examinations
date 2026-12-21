import { openSeededExaminationPage, openSeededExaminationReport } from '../../../../flows/manage/examination-flow.ts';
import type { SeededManageCase } from '../../../../flows/manage/seeded-case-flow.ts';
import {
	actualSubmissionDate,
	examinationReport as report,
	examinationWebsite,
	examinationPause,
	examiningInspector2,
	factCheckDateReceivedFromInspector,
	hearingDateAndTime,
	programmeOfficer,
	seededPausedExamination,
	seededRestartedExamination,
	soundUnsound
} from '../../../../fixtures/manage/examination.ts';
import {
	actualSubmissionDatePage,
	examinationWebsitePage,
	examiningInspector2Page,
	examinationPage,
	examinationPausePages,
	examinationProgrammeOfficerPage,
	factCheckDateReceivedFromInspectorPage,
	examinationReportUploadPage as uploadPage,
	soundUnsoundPage
} from '../../../../page-objects/manage/examination/index.ts';
import {
	hearingDateAndTimePage,
	hearingExpectedDaysPage
} from '../../../../page-objects/manage/examination/hearing-page.ts';
import { examiningInspector1 } from 'cypress/fixtures/manage/overview.ts';
import { caseHistoryPage } from '../../../../page-objects/manage/case-history/index.ts';

describe('Examination validation', () => {
	beforeEach(() => {
		cy.task('clearDb');
		openSeededExaminationPage();
	});

	after(() => cy.task('clearDb'));

	it('rejects an invalid hearing time', { tags: ['regression'] }, () => {
		examinationPage.addHearing();
		hearingDateAndTimePage.enterDateAndTime(hearingDateAndTime.date, { hour: '25', minute: '70' });
		hearingDateAndTimePage.verifyLoaded();
		hearingDateAndTimePage.verifyTimeValidationError();
	});

	it('requires the expected number of hearing days when Yes is selected', { tags: ['regression'] }, () => {
		examinationPage.addHearing();
		hearingDateAndTimePage.enterDateAndTime(hearingDateAndTime.date, hearingDateAndTime.time);
		hearingExpectedDaysPage.selectAnswer('yes');
		hearingExpectedDaysPage.verifyLoaded('yes');
		hearingExpectedDaysPage.verifyValidationError('Expected number of days must be a whole number');
	});

	it('only accepts a whole number of hearing days', { tags: ['regression'] }, () => {
		examinationPage.addHearing();
		hearingDateAndTimePage.enterDateAndTime(hearingDateAndTime.date, hearingDateAndTime.time);
		hearingExpectedDaysPage.verifyDaysField();
		for (const days of ['abc', '2.5', '-1']) {
			hearingExpectedDaysPage.enterDays(days);
			hearingExpectedDaysPage.verifyLoaded('yes');
			hearingExpectedDaysPage.verifyValidationError('Expected number of days must be a whole number');
		}
	});

	it('shows an error when an Examination date is blank', { tags: ['regression'] }, () => {
		examinationPage.openActionLinkFor(actualSubmissionDate.row);
		actualSubmissionDatePage.verifyLoaded(actualSubmissionDate.input);
		actualSubmissionDatePage.clearDate();
		actualSubmissionDatePage.saveAndContinue();

		actualSubmissionDatePage.verifyLoaded();
		//valid date error message assertions need 2 spaces due to how the message is processed
		actualSubmissionDatePage.verifyValidationError('Enter  a valid date');
	});

	it('shows an error when Examining Inspector 2 is blank', { tags: ['regression'] }, () => {
		examinationPage.openActionLinkFor(examiningInspector2.row);
		examiningInspector2Page.verifyLoaded();
		examiningInspector2Page.verifyLookupAnswer(examiningInspector2.display);
		examiningInspector2Page.clearLookupAnswer();
		examiningInspector2Page.saveAndContinue();

		examiningInspector2Page.verifyLoaded();
		examiningInspector2Page.verifyValidationError('Input Examining Inspector 2');
	});

	it('shows an error when Examining Inspector values are duplicated', { tags: ['regression'] }, () => {
		examinationPage.openActionLinkFor(examiningInspector2.row);
		examiningInspector2Page.verifyLoaded();
		examiningInspector2Page.enterLookupAnswer(examiningInspector1.value);

		examiningInspector2Page.verifyLoaded();
		examiningInspector2Page.verifyValidationError('This inspector has already been assigned to the examination');
	});

	it('shows errors when the Programme officer required details are blank', { tags: ['regression'] }, () => {
		examinationPage.openActionLinkFor(programmeOfficer.row);
		examinationProgrammeOfficerPage.verifyLoaded(
			programmeOfficer.firstName,
			programmeOfficer.lastName,
			programmeOfficer.email
		);
		examinationProgrammeOfficerPage.programmeOfficerFirstNameInput.clear();
		examinationProgrammeOfficerPage.programmeOfficerLastNameInput.clear();
		examinationProgrammeOfficerPage.programmeOfficerEmailInput.clear();
		examinationProgrammeOfficerPage.saveAndContinue();

		examinationProgrammeOfficerPage.verifyLoaded();
		examinationProgrammeOfficerPage.verifyValidationErrors(
			'Input a first name',
			'Input a last name',
			'Input an email address'
		);
	});

	it('shows an error when the Examination website is blank', { tags: ['regression'] }, () => {
		examinationPage.openActionLinkFor(examinationWebsite.row);
		examinationWebsitePage.verifyLoaded();
		examinationWebsitePage.saveAndContinue();

		examinationWebsitePage.verifyLoaded();
		examinationWebsitePage.verifyValidationError('Input an examination website');
	});

	it('shows an error when a Fact Check date is blank', { tags: ['regression'] }, () => {
		examinationPage.openActionLinkFor(factCheckDateReceivedFromInspector.row);
		factCheckDateReceivedFromInspectorPage.verifyLoaded(factCheckDateReceivedFromInspector.input);
		factCheckDateReceivedFromInspectorPage.clearDate();
		factCheckDateReceivedFromInspectorPage.saveAndContinue();

		factCheckDateReceivedFromInspectorPage.verifyLoaded();
		//valid date error message assertions need 2 spaces due to how the message is processed
		factCheckDateReceivedFromInspectorPage.verifyValidationError('Enter  a valid date');
	});
});

describe('Examination pause validation', () => {
	beforeEach(() => cy.task('clearDb'));
	after(() => cy.task('clearDb'));

	it('rejects a restart before the pause date without saving it', { tags: ['regression'] }, () => {
		const { restartDate } = examinationPausePages();
		openSeededExaminationPage(seededPausedExamination);
		examinationPage.openActionLinkFor('Examination restart date');
		restartDate.enterDate({ day: '31', month: '8', year: '2026' });
		restartDate.verifyLoaded();
		restartDate.verifyValidationError('The restart date must be on or after the pause start date');
		restartDate.goBack();
		cy.reload();
		examinationPage.verifyPaused();
		examinationPage.openServiceNavigationItem('Case History');
		caseHistoryPage.verifyLoaded();
		caseHistoryPage.table.should('not.contain.text', 'Plan restarted');
	});

	it('cannot clear a saved restart date', { tags: ['regression'] }, () => {
		const { restartDate } = examinationPausePages();
		openSeededExaminationPage(seededRestartedExamination);
		examinationPage.openActionLinkFor('Examination restart date');
		restartDate.verifyLoaded(examinationPause.restartInput);
		restartDate.clearDate();
		restartDate.saveAndContinue();
		restartDate.verifyValidationError('Please enter a valid date');
		restartDate.goBack();
		cy.reload();
		examinationPage.verifyRestarted();
	});
});

describe('Examination report validation', () => {
	let seededCase: SeededManageCase | undefined;

	beforeEach(() => {
		seededCase = undefined;
		cy.task('clearDb');
		openSeededExaminationReport().then((result) => {
			seededCase = result;
		});
	});
	afterEach(() => {
		if (seededCase) cy.task('clearExaminationReportFiles', seededCase.reference);
	});
	after(() => cy.task('clearDb'));

	it('requires a plan outcome before continuing to the report', { tags: ['regression'] }, () => {
		examinationPage.openActionLinkFor(report.row);
		soundUnsoundPage.verifyLoaded();
		soundUnsoundPage.saveAndContinue();
		soundUnsoundPage.verifyLoaded();
		soundUnsoundPage.verifyValidationError('Select a plan outcome');
	});

	it('requires a report before continuing to confirmation', { tags: ['regression'] }, () => {
		examinationPage.openActionLinkFor(report.row);
		soundUnsoundPage.selectAnswer(soundUnsound.value);
		uploadPage.verifyLoaded();
		uploadPage.saveAndReturn();
		uploadPage.verifyLoaded();
		uploadPage.verifyValidationError('Please upload the examination report');
	});
});
