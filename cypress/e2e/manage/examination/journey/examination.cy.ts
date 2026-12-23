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
	examinationDocuments,
	examinationWebsite,
	examinationPause,
	factCheckDateReceivedFromInspector,
	factCheckDueDate,
	factCheckReceivedBackFromLpaDate,
	hearingDateAndTime,
	letterSentToMHCLGDate,
	programmeOfficer,
	QADateAnswers,
	seededExaminationInProgress,
	seededPausedExamination,
	seededExaminationHearing,
	MIQcheckPage,
	QAInspectorAnswers
} from '../../../../fixtures/manage/examination.ts';
import {
	actualSubmissionDatePage,
	examinationDocumentsPage,
	examinationPage,
	examinationPausePages,
	examinationProgrammeOfficerPage,
	examinationWebsitePage,
	factCheckDateReceivedFromInspectorPage,
	factCheckDueDatePage,
	factCheckReceivedBackFromLpaDatePage,
	letterSentToMHCLGDatePage,
	QADatePage,
	QAPanelResponseDatePage,
	examinationMIQCheckPage,
	examinationMIQUploadPage,
	examinationAddQAInspectorNamePage,
	examinationAddQACheckPage,
	examinationAddQAInspectorDatePage,
	examinationRemoveQAPage,
	examiningInspectorExamPage,
	examiningInspectorConfirmPage,
	examiningInspectorDatePage,
	editExaminingInspectorDatePage,
	removeExaminingInspectorPage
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
	{ answer: factCheckReceivedBackFromLpaDate, page: factCheckReceivedBackFromLpaDatePage }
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

const today = new Date();
const todayDisplay = today.toLocaleDateString('en-GB', {
	day: 'numeric',
	month: 'long',
	year: 'numeric',
	timeZone: 'GMT'
});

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

	it('Adds a QA inspector and removes them', { tags: ['regression'] }, () => {
		examinationPage.addInspector();

		examinationAddQAInspectorNamePage.verifyLoaded();
		examinationAddQAInspectorNamePage.enterLookupAnswer(QAInspectorAnswers.QAInspectorName.input);
		examinationAddQACheckPage.verifyLoaded();
		examinationAddQACheckPage.verifyAppointmentDetails(QAInspectorAnswers.QAInspectorName.display, todayDisplay);
		examinationAddQACheckPage.changeAssessorDateLink();
		examinationAddQAInspectorDatePage.verifyLoaded();
		examinationAddQAInspectorDatePage.enterDate(QAInspectorAnswers.QAInspectorDate.input);
		examinationAddQACheckPage.verifyLoaded();
		examinationAddQACheckPage.verifyAppointmentDetails(
			QAInspectorAnswers.QAInspectorName.display,
			QAInspectorAnswers.QAInspectorDate.display
		);
		examinationAddQACheckPage.confirmQAInspector();

		examinationPage.verifySummaryRowContains(
			`${QAInspectorAnswers.QAInspectorName.row} 1`,
			QAInspectorAnswers.QAInspectorName.display
		);
		examinationPage.verifySummaryRowContains(
			`${QAInspectorAnswers.QAInspectorName.row} 1 appointed`,
			QAInspectorAnswers.QAInspectorDate.display
		);

		openCaseHistory();
		caseHistoryPage.verifyHistoryEvent('QA inspector Inspector 1 added');

		caseHistoryPage.openServiceNavigationItem('Examination');
		examinationPage.removeInspector('1');
		examinationRemoveQAPage.verifyLoaded('Inspector 1');
		examinationRemoveQAPage.removeQA();
		examinationPage.verifyLoaded();
		examinationPage.verifyNoQAInspectors();

		openCaseHistory();
		caseHistoryPage.verifyHistoryEvent('QA inspector Inspector 1 removed');
	});

	it(
		'updates QA panel response sent to Inspector Date question and records case history',
		{ tags: ['regression'] },
		() => {
			updateDateAnswer(QADateAnswers.QAPanelResponseDate, QAPanelResponseDatePage);

			openCaseHistory();
			caseHistoryPage.verifyHistoryEvent(historyEventFor(QADateAnswers.QAPanelResponseDate));
		}
	);

	it('uploads MIQ documents and records case history', { tags: ['regression'] }, () => {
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

describe('Examining inspector journey (LP-1018)', () => {
	beforeEach(() => {
		cy.task('clearDb');
		openSeededExaminationPage(seededExaminationInProgress);
	});

	after(() => cy.task('clearDb'));

	it('adds an examining inspector and records case history', { tags: ['regression'] }, () => {
		examinationPage.addExaminingInspector();

		examiningInspectorExamPage.verifyLoaded();
		examiningInspectorExamPage.enterLookupAnswer('Inspector 2');

		examiningInspectorConfirmPage.verifyConfirmLoaded('Inspector 2');
		examiningInspectorConfirmPage.confirmAndNotify();

		examinationPage.verifyLoaded(seededCase.planTitle);
		examinationPage.verifySummaryRowContains('Inspector 2', 'Inspector 2');

		openCaseHistory();
		caseHistoryPage.verifyHistoryEvent('Examining inspector Inspector 2 added');
	});

	it('returns to Examination from the Who is the examining inspector? page back link', { tags: ['regression'] }, () => {
		examinationPage.addExaminingInspector();

		examiningInspectorExamPage.verifyLoaded();
		examiningInspectorExamPage.goBack();

		examinationPage.verifyLoaded(seededCase.planTitle);
	});

	it('changes the appointment date from the confirm page and returns with it updated', { tags: ['regression'] }, () => {
		const todayDisplay = new Date().toLocaleDateString('en-GB', {
			day: 'numeric',
			month: 'long',
			year: 'numeric',
			timeZone: 'GMT'
		});
		const nowGmt = new Date();
		const todayParts = {
			day: nowGmt.toLocaleDateString('en-GB', { day: '2-digit', timeZone: 'GMT' }),
			month: nowGmt.toLocaleDateString('en-GB', { month: '2-digit', timeZone: 'GMT' }),
			year: nowGmt.toLocaleDateString('en-GB', { year: 'numeric', timeZone: 'GMT' })
		};

		examinationPage.addExaminingInspector();

		examiningInspectorExamPage.verifyLoaded();
		examiningInspectorExamPage.enterLookupAnswer('Inspector 3');

		examiningInspectorConfirmPage.verifyConfirmLoaded('Inspector 3', todayDisplay);
		// the Change links return to the question pages without saving
		cy.contains('.govuk-summary-list__row', 'Inspector').contains('a', 'Change').click();
		examiningInspectorExamPage.verifyLoaded();
		examiningInspectorExamPage.verifyLookupAnswer('Inspector 3');
		examiningInspectorExamPage.goBack();

		// the Change link on the Date appointed row takes the user to the date page,
		// pre-populated with the automatic appointment date (today)
		cy.contains('.govuk-summary-list__row', 'Date appointed').contains('a', 'Change').click();
		examiningInspectorDatePage.verifyLoaded(todayParts);

		// the back link returns to the confirm page without saving the input
		examiningInspectorDatePage.backLink.click();
		examiningInspectorConfirmPage.verifyConfirmLoaded('Inspector 3', todayDisplay);

		// entering and saving a date returns to the confirm page with it updated
		cy.contains('.govuk-summary-list__row', 'Date appointed').contains('a', 'Change').click();
		examiningInspectorDatePage.verifyLoaded(todayParts);
		examiningInspectorDatePage.enterDate({ day: '24', month: '11', year: '2026' });

		examiningInspectorConfirmPage.verifyConfirmLoaded('Inspector 3', '24 November 2026');

		// once a date has been appointed, the date page is pre-populated with it
		// (instead of the automatic date) when the user changes it again
		cy.contains('.govuk-summary-list__row', 'Date appointed').contains('a', 'Change').click();
		examiningInspectorDatePage.verifyLoaded({ day: '24', month: '11', year: '2026' });
		examiningInspectorDatePage.backLink.click();
		examiningInspectorConfirmPage.verifyConfirmLoaded('Inspector 3', '24 November 2026');

		examiningInspectorConfirmPage.confirmAndNotify();

		// the appointment is the second inspector row (numbered by appointment order)
		examinationPage.verifyLoaded(seededCase.planTitle);
		examinationPage.verifySummaryRowContains('Inspector 2 appointed', '24 November 2026');
	});

	it('removes an examining inspector, shows the banner and records case history', { tags: ['regression'] }, () => {
		examinationPage.addExaminingInspector();

		examiningInspectorExamPage.verifyLoaded();
		examiningInspectorExamPage.enterLookupAnswer('Inspector 2');
		examiningInspectorConfirmPage.verifyConfirmLoaded('Inspector 2');
		examiningInspectorConfirmPage.confirmAndNotify();

		examinationPage.verifyLoaded(seededCase.planTitle);
		examinationPage.verifyExaminingInspectorRemoveLink(2);
		examinationPage.mainContent.find('[data-cy="remove-inspector-2"]').contains('Remove').click({ force: true });

		removeExaminingInspectorPage.verifyRemoveLoaded('Inspector 2');
		removeExaminingInspectorPage.confirmRemove();

		examinationPage.verifyLoaded(seededCase.planTitle);
		examinationPage.verifyNotificationBanner('Examining inspector removed');
		examinationPage.verifySummaryRowContains('Inspector 1', 'Inspector 1');

		openCaseHistory();
		caseHistoryPage.verifyHistoryEvent('Examining inspector Inspector 2 removed');
	});

	it('changes the appointment date of an existing appointment', { tags: ['regression'] }, () => {
		// the seeded appointment is Inspector 1, appointed on 1 September 2026
		examinationPage.mainContent.find('[data-cy="edit-inspector-date-1"]').contains('Change').click();

		editExaminingInspectorDatePage.verifyEditDateLoaded('Inspector 1', { day: '01', month: '09', year: '2026' });
		editExaminingInspectorDatePage.backToTab();
		examinationPage.verifyLoaded(seededCase.planTitle);

		examinationPage.mainContent.find('[data-cy="edit-inspector-date-1"]').contains('Change').click();
		editExaminingInspectorDatePage.verifyEditDateLoaded('Inspector 1', { day: '01', month: '09', year: '2026' });
		editExaminingInspectorDatePage.enterDate({ day: '05', month: '10', year: '2026' });

		examinationPage.verifyLoaded(seededCase.planTitle);
		examinationPage.verifyNotificationBanner('Appointment date updated');
		examinationPage.verifySummaryRowContains('Inspector 1 appointed', '5 October 2026');

		openCaseHistory();
		caseHistoryPage.verifyHistoryEvent('Examining inspector Inspector 1 appointment date updated to 5 October 2026');
	});

	it('shows an error when the changed appointment date is invalid', { tags: ['regression'] }, () => {
		examinationPage.mainContent.find('[data-cy="edit-inspector-date-1"]').contains('Change').click();

		editExaminingInspectorDatePage.verifyEditDateLoaded('Inspector 1', { day: '01', month: '09', year: '2026' });
		editExaminingInspectorDatePage.enterDate({ day: '31', month: '02', year: '2026' });

		editExaminingInspectorDatePage.verifyEditDateLoaded('Inspector 1', { day: '31', month: '02', year: '2026' });
		editExaminingInspectorDatePage.verifyValidationError('Enter a valid date');
	});
});
