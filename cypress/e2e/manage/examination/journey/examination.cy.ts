import { caseHistoryPage } from '../../../../page-objects/manage/case-history/index.ts';
import {
	openSeededExaminationDocuments,
	openSeededExaminationPage,
	pauseExamination,
	restartExamination
} from '../../../../flows/manage/examination-flow.ts';
import { caseOverviewPage } from '../../../../page-objects/manage/case-overview/index.ts';
import type { SeededManageCase } from '../../../../flows/manage/seeded-case-flow.ts';
import { seededCase } from '../../../../fixtures/manage/case.ts';
import {
	actualSubmissionDate,
	examiningInspector1,
	examinationDocuments,
	examinationWebsite,
	examinationPause,
	factCheckActualDate,
	factCheckDateReceivedFromInspector,
	factCheckDueDate,
	factCheckReceivedBackFromLpaDate,
	finalReportIssueDate,
	hearingDateAndTime,
	letterSentToMHCLGDate,
	programmeOfficer,
	QADateAnswers,
	qaInspector,
	soundUnsoundDate,
	seededExaminationInProgress,
	seededPausedExamination,
	seededExaminationHearing,
	soundUnsound,
	MIQcheckPage
} from '../../../../fixtures/manage/examination.ts';
import {
	actualSubmissionDatePage,
	examinationDocumentsPage,
	examinationPage,
	examinationPausePages,
	examinationProgrammeOfficerPage,
	examiningInspector1Page,
	examinationWebsitePage,
	factCheckActualDatePage,
	factCheckDateReceivedFromInspectorPage,
	factCheckDueDatePage,
	factCheckReceivedBackFromLpaDatePage,
	finalReportIssueDatePage,
	letterSentToMHCLGDatePage,
	qaInspectorNamePage,
	qaInspectorAppointmentDatePage,
	qaInspectorCheckPage,
	removeQaInspectorPage,
	QADatePage,
	QAPanelResponseDatePage,
	soundUnsoundDatePage,
	soundUnsoundPage,
	examinationMIQCheckPage,
	examinationMIQUploadPage
} from '../../../../page-objects/manage/examination/index.ts';
import {
	HearingDateAndTimePage,
	hearingDateAndTimePage,
	hearingCheckPage,
	HearingCheckPage,
	cancelHearingPage,
	HearingExpectedDaysPage,
	hearingExpectedDaysPage,
	HearingLocationKnownPage,
	RemoteOrInPersonPage,
	MeetingLinkKnownPage,
	RemoteLinkPage
} from '../../../../page-objects/manage/examination/hearing-page.ts';

const factCheckUpdates = [
	{ answer: factCheckDateReceivedFromInspector, page: factCheckDateReceivedFromInspectorPage },
	{ answer: factCheckDueDate, page: factCheckDueDatePage },
	{ answer: factCheckActualDate, page: factCheckActualDatePage },
	{ answer: factCheckReceivedBackFromLpaDate, page: factCheckReceivedBackFromLpaDatePage },
	{ answer: finalReportIssueDate, page: finalReportIssueDatePage }
];

const updateDateAnswer = (answer: typeof actualSubmissionDate, page: typeof actualSubmissionDatePage) => {
	examinationPage.openActionLinkFor(answer.row);

	page.verifyLoaded(answer.input);
	page.enterDate(answer.updatedInput);

	examinationPage.verifyLoaded(seededCase.planTitle);
	examinationPage.verifySummaryRowContains(answer.row, answer.updatedDisplay);
};

const returnFromDatePage = (answer: typeof actualSubmissionDate, page: typeof actualSubmissionDatePage) => {
	examinationPage.openActionLinkFor(answer.row);
	page.verifyLoaded(answer.input);
	page.goBack();

	examinationPage.verifyLoaded(seededCase.planTitle);
	examinationPage.verifySummaryRowContains(answer.row, answer.display);
};

const openCaseHistory = () => {
	examinationPage.openServiceNavigationItem('Case History');
	caseHistoryPage.verifyLoaded();
};

const historyEventFor = (answer: typeof actualSubmissionDate) =>
	`${answer.row} updated from ${answer.display} to ${answer.updatedDisplay}`;

describe('Examination updates', () => {
	beforeEach(() => {
		cy.task('clearDb');
		openSeededExaminationPage();
	});

	after(() => cy.task('clearDb'));

	it('updates an Examination date and records case history', { tags: ['regression'] }, () => {
		updateDateAnswer(actualSubmissionDate, actualSubmissionDatePage);

		openCaseHistory();
		caseHistoryPage.verifyHistoryEvent(historyEventFor(actualSubmissionDate));
	});

	it('returns to Examination from an Examination date page back link', { tags: ['regression'] }, () => {
		returnFromDatePage(actualSubmissionDate, actualSubmissionDatePage);
	});

	it('updates an Examining Inspector and records case history', { tags: ['regression'] }, () => {
		examinationPage.openActionLinkFor(examiningInspector1.row);

		examiningInspector1Page.verifyLoaded();
		examiningInspector1Page.verifyLookupAnswer(examiningInspector1.display);
		examiningInspector1Page.enterLookupAnswer(examiningInspector1.updatedInput);

		examinationPage.verifyLoaded(seededCase.planTitle);
		examinationPage.verifySummaryRowContains(examiningInspector1.row, examiningInspector1.updatedInput);

		openCaseHistory();
		caseHistoryPage.verifyHistoryEvent('Examining Inspector 1 updated from inspector-1 to inspector-4');
	});

	it('returns to Examination from an Examining Inspector page back link', { tags: ['regression'] }, () => {
		examinationPage.openActionLinkFor(examiningInspector1.row);
		examiningInspector1Page.verifyLoaded();
		examiningInspector1Page.verifyLookupAnswer(examiningInspector1.display);
		examiningInspector1Page.goBack();

		examinationPage.verifyLoaded(seededCase.planTitle);
		examinationPage.verifySummaryRowContains(examiningInspector1.row, examiningInspector1.display);
	});

	it('saves the Programme officer details and shows them on the Examination tab', { tags: ['regression'] }, () => {
		const { updated } = programmeOfficer;
		examinationPage.openActionLinkFor(programmeOfficer.row);

		examinationProgrammeOfficerPage.verifyLoaded(
			programmeOfficer.firstName,
			programmeOfficer.lastName,
			programmeOfficer.email
		);
		examinationProgrammeOfficerPage.enterProgrammeOfficerDetails(
			updated.firstName,
			updated.lastName,
			updated.email,
			updated.phone
		);

		examinationPage.verifyLoaded(seededCase.planTitle);
		examinationPage.verifyNotificationBanner(programmeOfficer.savedMessage);
		examinationPage.verifySummaryRowContains(programmeOfficer.row, updated.firstName, updated.lastName, updated.email);
		// The phone number is saved but not shown in the row
		examinationPage.summaryRowValue(programmeOfficer.row).should('not.contain.text', updated.phone);
		examinationPage.summaryRowActionLink(programmeOfficer.row).should('contain.text', 'Change');

		cy.reload();
		examinationPage.verifyLoaded(seededCase.planTitle);
		examinationPage.openActionLinkFor(programmeOfficer.row);
		examinationProgrammeOfficerPage.verifyLoaded(updated.firstName, updated.lastName, updated.email, updated.phone);
	});

	it(
		'returns to Examination from the Programme officer page back link without saving',
		{ tags: ['regression'] },
		() => {
			examinationPage.openActionLinkFor(programmeOfficer.row);
			examinationProgrammeOfficerPage.verifyLoaded(
				programmeOfficer.firstName,
				programmeOfficer.lastName,
				programmeOfficer.email
			);
			examinationProgrammeOfficerPage.programmeOfficerFirstNameInput.clearAndWrite(programmeOfficer.updated.firstName);
			examinationProgrammeOfficerPage.goBack();

			examinationPage.verifyLoaded(seededCase.planTitle);
			examinationPage.verifyNotificationBannerAbsent(programmeOfficer.savedMessage);
			examinationPage.verifySummaryRowContains(programmeOfficer.row, programmeOfficer.firstName);
			examinationPage
				.summaryRowValue(programmeOfficer.row)
				.should('not.contain.text', programmeOfficer.updated.firstName);
		}
	);

	it(
		'returns to Examination from the Programme officer page Cancel link without saving',
		{ tags: ['regression'] },
		() => {
			examinationPage.openActionLinkFor(programmeOfficer.row);
			examinationProgrammeOfficerPage.verifyLoaded(
				programmeOfficer.firstName,
				programmeOfficer.lastName,
				programmeOfficer.email
			);
			examinationProgrammeOfficerPage.programmeOfficerFirstNameInput.clearAndWrite(programmeOfficer.updated.firstName);
			examinationProgrammeOfficerPage.cancelChanges();

			examinationPage.verifyLoaded(seededCase.planTitle);
			examinationPage.verifyNotificationBannerAbsent(programmeOfficer.savedMessage);
			examinationPage.verifySummaryRowContains(programmeOfficer.row, programmeOfficer.firstName);
			examinationPage
				.summaryRowValue(programmeOfficer.row)
				.should('not.contain.text', programmeOfficer.updated.firstName);
		}
	);

	it('updates the Examination website and records case history', { tags: ['regression'] }, () => {
		examinationPage.openActionLinkFor(examinationWebsite.row);

		examinationWebsitePage.verifyLoaded();
		examinationWebsitePage.enterAnswer(examinationWebsite.updatedValue);

		examinationPage.verifyLoaded(seededCase.planTitle);
		examinationPage.verifySummaryRowContains(examinationWebsite.row, examinationWebsite.updatedValue);

		openCaseHistory();
		caseHistoryPage.verifyHistoryEvent(`Examination website updated to ${examinationWebsite.updatedValue}`);
	});

	it('returns to Examination from an Examination website page back link', { tags: ['regression'] }, () => {
		examinationPage.openActionLinkFor(examinationWebsite.row);
		examinationWebsitePage.verifyLoaded();
		examinationWebsitePage.goBack();

		examinationPage.verifyLoaded(seededCase.planTitle);
		examinationPage.verifySummaryRowContains(examinationWebsite.row, 'Not started');
	});

	it('updates a Letter date and records case history', { tags: ['regression'] }, () => {
		updateDateAnswer(letterSentToMHCLGDate, letterSentToMHCLGDatePage);

		openCaseHistory();
		caseHistoryPage.verifyHistoryEvent(historyEventFor(letterSentToMHCLGDate));
	});

	it('returns to Examination from a Letter date page back link', { tags: ['regression'] }, () => {
		returnFromDatePage(letterSentToMHCLGDate, letterSentToMHCLGDatePage);
	});

	it('updates Fact Check dates and records case history', { tags: ['regression'] }, () => {
		factCheckUpdates.forEach(({ answer, page }) => {
			updateDateAnswer(answer, page);
		});

		openCaseHistory();

		factCheckUpdates.forEach(({ answer }) => {
			caseHistoryPage.verifyHistoryEvent(historyEventFor(answer));
		});
	});

	it('returns to Examination from a Fact Check date page back link', { tags: ['regression'] }, () => {
		returnFromDatePage(factCheckDateReceivedFromInspector, factCheckDateReceivedFromInspectorPage);
	});

	it('shows the Add QA inspector link without empty inspector rows', { tags: ['regression'] }, () => {
		examinationPage.verifyNoQaInspectors();
		examinationPage.openAddQaInspector();
		qaInspectorNamePage.verifyLoaded();
		qaInspectorNamePage.verifyBackLink(/^\/case\/.+\/examination$/);
		qaInspectorNamePage.goBack();
		examinationPage.verifyNoQaInspectors();
	});

	it('returns to the QA inspector page from the appointment date back link', { tags: ['regression'] }, () => {
		examinationPage.openAddQaInspector();
		qaInspectorNamePage.enterLookupAnswer(qaInspector.name);
		qaInspectorAppointmentDatePage.verifyLoaded();
		qaInspectorAppointmentDatePage.cancelButton
			.should('be.visible')
			.and('have.attr', 'href')
			.and('match', /^\/case\/.+\/examination$/);
		qaInspectorAppointmentDatePage.verifyBackLink(
			/^\/case\/.+\/examination\/qa-inspector\/qa-inspector\/who-is-the-qa-inspector$/
		);
		qaInspectorAppointmentDatePage.goBack();

		qaInspectorNamePage.verifyLoaded();
	});

	it('has an Examination cancel link on the QA inspector page', { tags: ['regression'] }, () => {
		examinationPage.openAddQaInspector();
		qaInspectorNamePage.verifyLoaded();
		qaInspectorNamePage.cancelButton
			.should('be.visible')
			.and('have.attr', 'href')
			.and('match', /^\/case\/.+\/examination$/);
	});

	it('adds a QA inspector and records case history', { tags: ['regression'] }, () => {
		examinationPage.openAddQaInspector();
		qaInspectorNamePage.enterLookupAnswer(qaInspector.name);
		qaInspectorAppointmentDatePage.verifyLoaded();
		qaInspectorAppointmentDatePage.enterDate(qaInspector.date);
		qaInspectorCheckPage.verifyLoaded(qaInspector.name, qaInspector.dateDisplay);
		qaInspectorCheckPage.confirm();

		examinationPage.verifyLoaded(seededCase.planTitle);
		examinationPage.verifyNotificationBanner('QA inspector added');
		examinationPage.verifyQaInspector(1, qaInspector.name, qaInspector.dateDisplay, /\/qa-inspector\/remove\/.+/);

		openCaseHistory();
		caseHistoryPage.verifyHistoryEvent(`QA inspector ${qaInspector.name} added`);
	});

	it('supports changing QA inspector details from the confirmation page', { tags: ['regression'] }, () => {
		examinationPage.openAddQaInspector();
		qaInspectorNamePage.enterLookupAnswer(qaInspector.name);
		qaInspectorAppointmentDatePage.enterDate(qaInspector.date);
		qaInspectorCheckPage.verifyLoaded(qaInspector.name, qaInspector.dateDisplay);

		qaInspectorCheckPage.changeInspector();
		qaInspectorNamePage.verifyLoaded();
		qaInspectorNamePage.verifyBackLink(/^\/case\/.+\/examination\/qa-inspector\/check$/);
		qaInspectorNamePage.enterLookupAnswer('Inspector 3');
		qaInspectorCheckPage.verifyLoaded('Inspector 3', qaInspector.dateDisplay);

		qaInspectorCheckPage.changeAppointmentDate();
		qaInspectorAppointmentDatePage.verifyLoaded(qaInspector.date);
		qaInspectorAppointmentDatePage.goBack();
		qaInspectorCheckPage.verifyLoaded('Inspector 3', qaInspector.dateDisplay);
		qaInspectorCheckPage.changeAppointmentDate();
		qaInspectorAppointmentDatePage.enterDate({ day: '11', month: '12', year: '2026' });
		qaInspectorCheckPage.verifyLoaded('Inspector 3', '11 December 2026');
		qaInspectorCheckPage.confirm();

		examinationPage.verifyQaInspector(1, 'Inspector 3', '11 December 2026');
	});

	it('removes a QA inspector and records case history', { tags: ['regression'] }, () => {
		examinationPage.openAddQaInspector();
		qaInspectorNamePage.enterLookupAnswer(qaInspector.name);
		qaInspectorAppointmentDatePage.enterDate(qaInspector.date);
		qaInspectorCheckPage.confirm();

		examinationPage.openRemoveQaInspector();
		removeQaInspectorPage.verifyLoaded(qaInspector.name);
		removeQaInspectorPage.confirmRemoval();

		examinationPage.verifyLoaded(seededCase.planTitle);
		examinationPage.verifyNotificationBanner('QA inspector removed');
		examinationPage.verifyNoQaInspectors();

		openCaseHistory();
		caseHistoryPage.verifyHistoryEvent(`QA inspector ${qaInspector.name} removed`);
	});

	it('updates QA response sent to inspector date question and records case history', { tags: ['regression'] }, () => {
		updateDateAnswer(QADateAnswers.QAPanelResponseDate, QAPanelResponseDatePage);

		openCaseHistory();
		caseHistoryPage.verifyHistoryEvent(historyEventFor(QADateAnswers.QAPanelResponseDate));
	});

	it('updates Important Dates and records case history', { tags: ['regression'] }, () => {
		updateDateAnswer(soundUnsoundDate, soundUnsoundDatePage);

		examinationPage.openActionLinkFor(soundUnsound.row);
		soundUnsoundPage.verifyLoaded(soundUnsound.value);
		soundUnsoundPage.selectAnswer(soundUnsound.updatedValue);

		examinationPage.verifyLoaded(seededCase.planTitle);
		examinationPage.verifySummaryRowContains(soundUnsound.row, soundUnsound.updatedDisplay);

		openCaseHistory();

		caseHistoryPage.verifyHistoryEvent(historyEventFor(soundUnsoundDate));
		caseHistoryPage.verifyHistoryEvent(
			`${soundUnsound.row} updated from ${soundUnsound.display} to ${soundUnsound.updatedDisplay}`
		);
	});

	it('returns to Examination from an Important Dates page back link', { tags: ['regression'] }, () => {
		returnFromDatePage(soundUnsoundDate, soundUnsoundDatePage);
	});

	it('uploads MIQ documents and records case history', { tags: ['regression'] }, () => {
		const today = new Date();
		const todayDisplay = today.toLocaleDateString('en-GB', {
			day: 'numeric',
			month: 'long',
			year: 'numeric',
			timeZone: 'GMT'
		});
		examinationPage.openActionLinkFor(MIQcheckPage.row);

		examinationMIQUploadPage.verifyLoaded();
		examinationMIQUploadPage.uploadAndVerifyFile(MIQcheckPage.file1);
		examinationMIQUploadPage.uploadAndVerifyFile(MIQcheckPage.file2);
		examinationMIQUploadPage.saveAndReturn();

		examinationMIQCheckPage.verifyLoaded();
		examinationMIQCheckPage.verifyDocuments(MIQcheckPage.file1, MIQcheckPage.file2);
		examinationMIQCheckPage.confirm();

		examinationPage.verifyNotificationBanner('2 MIQ documents uploaded');
		examinationPage.verifySummaryRowContains(MIQcheckPage.row, MIQcheckPage.file1, MIQcheckPage.file2);
		openCaseHistory();
		caseHistoryPage.verifyHistoryEvent(`MIQs notification sent on ${todayDisplay}`);
	});
});

describe('Examination documents', () => {
	beforeEach(() => cy.task('clearDb'));
	after(() => cy.task('clearDb'));

	it('returns to Examination from the Examination documents page back link', { tags: ['regression'] }, () => {
		openSeededExaminationDocuments();
		examinationPage.openActionLinkFor(examinationDocuments.row);

		examinationDocumentsPage.verifyLoaded();
		examinationDocumentsPage.goBack();

		examinationPage.verifyLoaded(seededCase.planTitle);
		examinationPage.verifySummaryRowContains(examinationDocuments.row, '3 document(s)');
	});

	it(
		'shows the Examination website changed in Manage on the Examination documents page',
		{ tags: ['regression'] },
		() => {
			openSeededExaminationDocuments({ examinationWebsiteUrl: examinationDocuments.websiteUrl });

			// Before the change both screens show the address the LPA submitted in the Portal
			examinationPage.openActionLinkFor(examinationDocuments.row);
			examinationDocumentsPage.verifyLoaded();
			examinationDocumentsPage.verifyExaminationWebsite(
				examinationDocuments.websiteUrl,
				examinationDocuments.websiteHref
			);
			examinationDocumentsPage.goBack();
			examinationPage.verifyLoaded(seededCase.planTitle);

			examinationPage.openActionLinkFor(examinationWebsite.row);
			examinationWebsitePage.verifyLoaded(examinationDocuments.websiteUrl);
			examinationWebsitePage.enterAnswer(examinationDocuments.updatedWebsiteUrl);

			examinationPage.verifyLoaded(seededCase.planTitle);
			examinationPage.verifySummaryRowContains(examinationWebsite.row, examinationDocuments.updatedWebsiteUrl);
			examinationPage.verifySummaryRowValueLinkHref(examinationWebsite.row, examinationDocuments.updatedWebsiteHref);

			// The change is saved where the Portal submitted the website, so Review pulls the new address
			examinationPage.openActionLinkFor(examinationDocuments.row);
			examinationDocumentsPage.verifyLoaded();
			examinationDocumentsPage.verifyExaminationWebsite(
				examinationDocuments.updatedWebsiteUrl,
				examinationDocuments.updatedWebsiteHref
			);
			examinationDocumentsPage.documentGroup('required').should('not.contain.text', examinationDocuments.websiteUrl);

			// A fresh load of the documents page still reads the saved address from the database
			cy.reload();
			examinationDocumentsPage.verifyLoaded();
			examinationDocumentsPage.verifyExaminationWebsite(
				examinationDocuments.updatedWebsiteUrl,
				examinationDocuments.updatedWebsiteHref
			);
		}
	);

	it(
		'shows an Examination website first added in Manage on the Examination documents page',
		{ tags: ['regression'] },
		() => {
			openSeededExaminationDocuments();
			examinationPage.verifySummaryRowContains(examinationWebsite.row, examinationWebsite.display);

			examinationPage.openActionLinkFor(examinationWebsite.row);
			examinationWebsitePage.verifyLoaded('');
			examinationWebsitePage.enterAnswer(examinationDocuments.updatedWebsiteUrl);
			examinationPage.verifyLoaded(seededCase.planTitle);

			examinationPage.openActionLinkFor(examinationDocuments.row);
			examinationDocumentsPage.verifyLoaded();
			examinationDocumentsPage.verifyExaminationWebsite(
				examinationDocuments.updatedWebsiteUrl,
				examinationDocuments.updatedWebsiteHref
			);
		}
	);
});

describe('Examination statuses', () => {
	beforeEach(() => cy.task('clearDb'));
	after(() => cy.task('clearDb'));

	it('changes to QA only after the report-sent date is saved', { tags: ['regression'] }, () => {
		openSeededExaminationPage(seededExaminationInProgress);
		examinationPage.verifyHeaderStatus('Exam in progress');
		examinationPage.openActionLinkFor(QADateAnswers.QADate.row);
		QADatePage.verifyLoaded();
		QADatePage.enterDate(QADateAnswers.QADate.input);

		examinationPage.verifyLoaded(seededCase.planTitle);
		examinationPage.verifyHeaderStatus('QA');
		cy.reload();
		examinationPage.verifySummaryRowContains(QADateAnswers.QADate.row, QADateAnswers.QADate.display);
		examinationPage.verifyHeaderStatus('QA');
	});

	it(
		'preserves a pause after an unrelated edit and keeps its banner scoped to the case',
		{ tags: ['regression'] },
		() => {
			openSeededExaminationPage(seededPausedExamination).then(({ reference }) => {
				examinationPage.verifyPaused();
				examinationPage.openActionLinkFor(actualSubmissionDate.row);
				actualSubmissionDatePage.enterDate(actualSubmissionDate.input);
				cy.reload();
				examinationPage.verifyPaused();

				examinationPage.openServiceNavigationItem('Overview');
				caseOverviewPage.verifyLoaded(seededCase.planTitle);
				caseOverviewPage.verifyNotificationBanner(examinationPause.banner);
				caseOverviewPage.verifyNotificationBannerLink('View details', `/case/${reference}/examination`);
			});
			cy.task<SeededManageCase>('seedDb', seededExaminationInProgress).then(({ reference }) => {
				caseOverviewPage.visit(`/case/${reference}/overview`);
				caseOverviewPage.verifyLoaded(seededCase.planTitle);
				caseOverviewPage.verifyHeaderStatus('Exam in progress');
				caseOverviewPage.verifyNotificationBannerAbsent(examinationPause.banner);
			});
		}
	);
});

describe('Examination pauses', () => {
	const pages = examinationPausePages();
	beforeEach(() => cy.task('clearDb'));
	after(() => cy.task('clearDb'));

	it('discards an abandoned pause, then saves it and records case history', { tags: ['regression'] }, () => {
		openSeededExaminationPage(seededExaminationInProgress);
		examinationPage.startPause();
		pages.startDate.enterDate(examinationPause.input);
		pages.details.verifyLoaded();
		pages.details.goBack();
		pages.startDate.verifyLoaded(examinationPause.input);
		pages.startDate.saveAndContinue();
		pages.details.cancelChanges();
		cy.reload();
		examinationPage.verifyNoPause();

		pauseExamination();
		examinationPage.verifyNotificationBanner('Changes saved');
		examinationPage.verifyPaused();
		cy.reload();
		examinationPage.verifyPaused();
		openCaseHistory();
		caseHistoryPage.verifyHistoryEvent('Plan paused');
	});

	it('restarts a pause and adds a second one without changing the first', { tags: ['regression'] }, () => {
		openSeededExaminationPage(seededPausedExamination);
		examinationPage.openActionLinkFor('Examination restart date');
		pages.restartDate.enterDate(examinationPause.restartInput);
		pages.restartDetails.verifyLoaded();
		pages.restartDetails.goBack();
		pages.restartDate.verifyLoaded(examinationPause.restartInput);
		pages.restartDate.saveAndContinue();
		pages.restartDetails.cancelChanges();
		examinationPage.verifyPaused();

		restartExamination();
		examinationPage.verifyNotificationBanner('Changes saved');
		examinationPage.verifyRestarted();
		cy.reload();
		examinationPage.verifyRestarted();
		openCaseHistory();
		caseHistoryPage.verifyHistoryEvent('Plan restarted');

		examinationPage.openServiceNavigationItem('Examination');
		pauseExamination(examinationPause.second, 2);
		cy.reload();
		examinationPage.verifyRestartDetails();
		examinationPage.verifyPaused(2, examinationPause.second.display, examinationPause.second.details);
	});
});

describe('Hearing updates', () => {
	beforeEach(() => {
		cy.task('clearDb');
		openSeededExaminationPage({ examination: { hearings: { create: [seededExaminationHearing] } } });
	});
	after(() => cy.task('clearDb'));

	it('changes a saved hearing directly and records the hearing type in history', { tags: ['regression'] }, () => {
		examinationPage.openActionLinkFor('Start date');
		hearingDateAndTimePage.verifyAnswers(hearingDateAndTime.date, hearingDateAndTime.time);
		hearingDateAndTimePage.enterDateAndTime(hearingDateAndTime.updatedDate, hearingDateAndTime.updatedTime);
		hearingCheckPage.verifySummaryRowContains('Hearing date', hearingDateAndTime.updatedDisplay);
		hearingCheckPage.confirmHearing();

		examinationPage.verifyLoaded(seededCase.planTitle);
		examinationPage.verifyNotificationBanner('Hearing created');
		cy.reload();
		examinationPage.verifySummaryRowContains('Start date', hearingDateAndTime.updatedDisplay);
		examinationPage.verifySummaryRowContains('Time', '11:45');
		openCaseHistory();
		caseHistoryPage.verifyHistoryEvent('remote hearing set up');
	});

	it('cancels a hearing and records the cancellation in case history', { tags: ['regression'] }, () => {
		examinationPage.cancelHearing('1');

		cancelHearingPage.verifyLoaded();
		cancelHearingPage.confirmCancelHearing();

		examinationPage.verifyHearingCancelled('1', 'hearing 1 remote meeting link');
		openCaseHistory();
		caseHistoryPage.verifyHistoryEvent('Hearing cancelled');
	});

	it('creates a second hearing and records it in case history', { tags: ['regression'] }, () => {
		const dateAndTimePage2 = new HearingDateAndTimePage(2);
		const expectedDaysPage2 = new HearingExpectedDaysPage(2);
		const remoteOrInPersonPage2 = new RemoteOrInPersonPage(2);
		const meetingLinkKnownPage2 = new MeetingLinkKnownPage(2);
		const remoteLinkPage2 = new RemoteLinkPage(2);
		const hearingCYAPage2 = new HearingCheckPage(2);

		examinationPage.addHearing();

		dateAndTimePage2.verifyLoaded();
		dateAndTimePage2.enterDateAndTime(hearingDateAndTime.updatedDate, hearingDateAndTime.updatedTime);
		expectedDaysPage2.verifyLoaded();
		expectedDaysPage2.selectAnswer('no');
		remoteOrInPersonPage2.verifyLoaded();
		remoteOrInPersonPage2.selectAnswer('remote');
		meetingLinkKnownPage2.verifyLoaded();
		meetingLinkKnownPage2.selectAnswer('yes');
		remoteLinkPage2.verifyLoaded();
		remoteLinkPage2.enterAnswer('hearing 2 remote meeting link');

		hearingCYAPage2.verifyLoaded();
		hearingCYAPage2.confirmHearing();

		examinationPage.verifyNotificationBanner('Hearing created');
		examinationPage.verifyMainContains('Hearing 2 details');
		cy.getByData('hearing-details-2').within(() => {
			examinationPage.verifySummaryRowContains('Start date', hearingDateAndTime.updatedDisplay);
			examinationPage.verifySummaryRowContains('Time', '11:45');
			examinationPage.verifySummaryRowContains('Remote meeting link', 'hearing 2 remote meeting link');
		});
		examinationPage.verifyHearingsOrder(1, 2);
	});
});

describe('Hearing set up', () => {
	beforeEach(() => {
		cy.task('clearDb');
		openSeededExaminationPage();
	});
	after(() => cy.task('clearDb'));

	it(
		'sets up a hybrid hearing with expected days and shows the banner above the plan title',
		{ tags: ['regression'] },
		() => {
			const remoteOrInPersonPage = new RemoteOrInPersonPage();
			const locationKnownPage = new HearingLocationKnownPage();
			const meetingLinkKnownPage = new MeetingLinkKnownPage();

			examinationPage.addHearing();
			hearingDateAndTimePage.enterDateAndTime(hearingDateAndTime.date, hearingDateAndTime.time);
			hearingExpectedDaysPage.verifyDaysField();
			hearingExpectedDaysPage.enterDays('3');
			remoteOrInPersonPage.selectAnswer('hybrid');
			locationKnownPage.selectAnswer('no');
			meetingLinkKnownPage.selectAnswer('no');

			hearingCheckPage.verifyNoLpaNotification();
			hearingCheckPage.verifySummaryRowContains('Do you know the expected number of days?', 'Yes');
			hearingCheckPage.verifySummaryRowContains('Estimated number of days', '3');
			hearingCheckPage.verifySummaryRowContains('Is the hearing in-person, hybrid or remote?', 'Hybrid');
			hearingCheckPage.confirmHearing();

			examinationPage.verifyLoaded(seededCase.planTitle);
			examinationPage.verifyNotificationBannerAbovePlanTitle('Hearing created');
		}
	);
});
