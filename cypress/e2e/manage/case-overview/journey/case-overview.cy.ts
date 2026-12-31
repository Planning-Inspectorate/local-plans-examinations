import {
	caseOverviewCaseOfficerPage,
	caseOverviewContactDetailsListPage,
	caseOverviewLocalPlanningAuthoritiesPage,
	caseOverviewExaminationWebsitePage,
	caseOverviewPage,
	caseOverviewPlanBandPage,
	caseOverviewPlanTitlePage,
	caseOverviewPlanTypePage,
	caseOverviewProgrammeOfficerPage,
	caseOverviewGateway2AssessorPage,
	caseOverviewExaminingInspector1Page,
	caseOverviewQAInspector1Page,
	deleteCasePage,
	deleteCaseReasonPage
} from '../../../../page-objects/manage/case-overview/index.ts';
import {
	planTitle,
	planBand,
	planType,
	caseOfficer,
	contactDetails,
	assessorGateway2,
	qaInspector1,
	examinationWebsite,
	examiningInspector1,
	localPlanningAuthority,
	programmeOfficer,
	seededCaseNotes,
	deleteCaseReason
} from '../../../../fixtures/manage/overview.ts';
import { seededCase } from '../../../../fixtures/manage/case.ts';
import { manageHomePage } from '../../../../page-objects/manage/home-page.ts';

const seededPlanTitle = seededCase.planTitle;

const lookupUpdateChecks = [
	{
		name: 'Gateway 2 assessor name',
		answer: assessorGateway2,
		page: caseOverviewGateway2AssessorPage
	},
	{
		name: 'Examining inspector 1 name',
		answer: examiningInspector1,
		page: caseOverviewExaminingInspector1Page
	},
	{
		name: 'QA inspector 1 name',
		answer: qaInspector1,
		page: caseOverviewQAInspector1Page
	}
];

const backLinkChecks = [
	{ answer: planBand, page: caseOverviewPlanBandPage },
	{ answer: assessorGateway2, page: caseOverviewGateway2AssessorPage },
	{ answer: examiningInspector1, page: caseOverviewExaminingInspector1Page },
	{ answer: qaInspector1, page: caseOverviewQAInspector1Page }
];

const openSeededCase = () => {
	cy.task('seedDb');

	manageHomePage.visit();
	manageHomePage.openCaseByPlanTitle(seededPlanTitle);
	caseOverviewPage.verifyLoaded(seededPlanTitle);
};

const updateLookupAnswer = ({ answer, page }: (typeof lookupUpdateChecks)[number]) => {
	caseOverviewPage.openActionLinkFor(answer.row);

	page.verifyLoaded();
	page.enterLookupAnswer(answer.value);

	caseOverviewPage.verifyLoaded(seededPlanTitle);
	caseOverviewPage.verifySummaryRowContains(answer.row, answer.value);
};

const returnToOverviewFrom = ({ answer, page }: (typeof backLinkChecks)[number]) => {
	caseOverviewPage.openActionLinkFor(answer.row);
	page.verifyLoaded();
	page.goBack();

	caseOverviewPage.verifyLoaded(seededPlanTitle);
};

describe('Case overview updates', () => {
	beforeEach(() => {
		cy.task('clearDb');
		openSeededCase();
	});

	after(() => cy.task('clearDb'));

	it('adds a 500-character case note and retains notes newest first after refresh', { tags: ['regression'] }, () => {
		const note = 'Case officer handover update. '.padEnd(500, 'a');
		const expectedNotes = [note, ...seededCaseNotes.map(({ text }) => text)];

		caseOverviewPage.openCaseNotes();
		caseOverviewPage.addCaseNote(note);
		caseOverviewPage.verifyCaseNotes(...expectedNotes);
		caseOverviewPage.verifyLatestCaseNoteMetadata('Unknown');

		cy.reload();
		caseOverviewPage.openCaseNotes();
		caseOverviewPage.verifyCaseNotes(...expectedNotes);
	});

	it('updates the plan title from the overview change link', { tags: ['regression'] }, () => {
		caseOverviewPage.openActionLinkFor(planTitle.row);
		caseOverviewPlanTitlePage.verifyLoaded(planTitle.value);
		caseOverviewPlanTitlePage.enterPlanTitle(planTitle.updatedValue);

		caseOverviewPage.verifyLoaded(planTitle.updatedValue);
		caseOverviewPage.verifySummaryRowContains(planTitle.row, planTitle.updatedValue);
	});

	it('updates the case officer on Overview and All cases after refresh', { tags: ['regression'] }, () => {
		caseOverviewPage.openActionLinkFor(caseOfficer.row);
		caseOverviewCaseOfficerPage.verifyLoaded();
		caseOverviewCaseOfficerPage.selectCaseOfficer(caseOfficer.updatedValue);

		caseOverviewPage.verifyLoaded(seededPlanTitle);
		caseOverviewPage.verifySummaryRowContains(caseOfficer.row, caseOfficer.updatedDisplay);

		manageHomePage.visit();
		cy.reload();
		manageHomePage.verifyLoaded();
		manageHomePage.verifyTableRows(manageHomePage.casesTable, [[seededPlanTitle, caseOfficer.updatedDisplay]]);
	});

	it('updates the plan type from the overview change link', { tags: ['regression'] }, () => {
		caseOverviewPage.openActionLinkFor(planType.row);
		caseOverviewPlanTypePage.verifyLoaded();
		caseOverviewPlanTypePage.selectPlanType(planType.updatedValue);

		caseOverviewPage.verifyLoaded(seededPlanTitle);
		caseOverviewPage.verifySummaryRowContains(planType.row, planType.updatedDisplay);
	});

	it('updates contact details from the overview change link', { tags: ['regression'] }, () => {
		caseOverviewPage.openActionLinkFor(contactDetails.row);
		caseOverviewContactDetailsListPage.verifyLoaded();
		caseOverviewContactDetailsListPage.changeContact(contactDetails.updatedContactDetails);

		caseOverviewPage.verifyLoaded(seededPlanTitle);
		caseOverviewPage.verifySummaryRowContains(
			contactDetails.row,
			contactDetails.updatedContactDetails.email,
			contactDetails.updatedContactDetails.firstName,
			contactDetails.updatedContactDetails.lastName,
			contactDetails.updatedContactDetails.phone
		);
	});

	it('continues the unchanged LPA list and retains the authorities after refresh', { tags: ['regression'] }, () => {
		caseOverviewPage.openActionLinkFor(localPlanningAuthority.row);
		caseOverviewLocalPlanningAuthoritiesPage.verifyLoaded();
		caseOverviewLocalPlanningAuthoritiesPage.saveAndContinue();
		caseOverviewPage.verifyLoaded(seededPlanTitle);

		cy.reload();
		caseOverviewPage.verifyLoaded(seededPlanTitle);
		caseOverviewPage.verifySummaryRowContains(
			localPlanningAuthority.row,
			localPlanningAuthority.lpa1Value,
			localPlanningAuthority.lpa2Value
		);
	});

	it('updates the Programme Officer details overview row', { tags: ['regression'] }, () => {
		caseOverviewPage.verifySummaryRowContains(
			programmeOfficer.row,
			programmeOfficer.values.firstName,
			programmeOfficer.values.lastName,
			programmeOfficer.values.email
		);

		caseOverviewPage.openActionLinkFor('Programme officer');
		caseOverviewProgrammeOfficerPage.verifyLoaded(
			programmeOfficer.values.firstName,
			programmeOfficer.values.lastName,
			programmeOfficer.values.email
		);

		caseOverviewProgrammeOfficerPage.enterProgrammeOfficerDetails(
			programmeOfficer.updatedValues.firstName,
			programmeOfficer.updatedValues.lastName,
			programmeOfficer.updatedValues.email
		);

		caseOverviewPage.verifyLoaded(seededPlanTitle);
		caseOverviewPage.verifySummaryRowContains(
			programmeOfficer.row,
			programmeOfficer.updatedValues.firstName,
			programmeOfficer.updatedValues.lastName,
			programmeOfficer.updatedValues.email
		);
	});

	it('returns to overview from the back links', { tags: ['regression', 'smoke'] }, () => {
		backLinkChecks.forEach(returnToOverviewFrom);
	});

	it(
		'answers an empty overview question (Examination website) and checks the hyperlink created',
		{ tags: ['regression'] },
		() => {
			caseOverviewPage.openActionLinkFor(examinationWebsite.row);

			caseOverviewExaminationWebsitePage.verifyLoaded();
			caseOverviewExaminationWebsitePage.enterExaminationWebsiteLink(examinationWebsite.value);

			caseOverviewPage.verifyLoaded(seededPlanTitle);
			caseOverviewPage.verifySummaryRowContains(examinationWebsite.row, examinationWebsite.value);
			caseOverviewPage.verifyExaminationWebsiteHyperlink(examinationWebsite.value);
		}
	);

	lookupUpdateChecks.forEach((check) => {
		it(`updates the ${check.name} answer`, { tags: ['regression'] }, () => {
			updateLookupAnswer(check);
		});
	});

	it('deletes a case from the case overview', { tags: ['regression'] }, () => {
		cy.url().then((caseUrl) => {
			caseOverviewPage.navigateToDeletePage();

			deleteCaseReasonPage.verifyLoaded();
			deleteCaseReasonPage.enterDeleteReason(deleteCaseReason.value);

			deleteCasePage.verifyLoaded();
			deleteCasePage.verifyCaseDetails(
				seededPlanTitle,
				planType.display,
				`${localPlanningAuthority.lpa1Value}, ${localPlanningAuthority.lpa2Value}`,
				caseOfficer.display
			);
			deleteCasePage.verifyDeleteReason(deleteCaseReason.value);
			deleteCasePage.deleteCase();

			manageHomePage.verifyNoCasesMessage('No cases have been created yet.');

			cy.visit(caseUrl, { failOnStatusCode: false });

			caseOverviewPage.verifyPageNotFound(caseUrl);
		});
	});

	it('changes the delete reason from the check page', { tags: ['regression'] }, () => {
		caseOverviewPage.navigateToDeletePage();
		deleteCaseReasonPage.verifyLoaded();
		deleteCaseReasonPage.enterDeleteReason(deleteCaseReason.value);

		deleteCasePage.verifyLoaded();
		deleteCasePage.changeDeleteReason();

		deleteCaseReasonPage.verifyLoaded();
		deleteCaseReasonPage.verifyDeleteReason(deleteCaseReason.value);
		deleteCaseReasonPage.enterDeleteReason(deleteCaseReason.updatedValue);

		deleteCasePage.verifyLoaded();
		deleteCasePage.verifyDeleteReason(deleteCaseReason.updatedValue);
	});

	it('keeps the case when the delete is cancelled', { tags: ['regression'] }, () => {
		caseOverviewPage.navigateToDeletePage();
		deleteCaseReasonPage.verifyLoaded();
		deleteCaseReasonPage.enterDeleteReason(deleteCaseReason.value);

		deleteCasePage.verifyLoaded();
		deleteCasePage.cancel();

		caseOverviewPage.verifyLoaded(seededPlanTitle);
	});

	it('returns to the overview from the delete reason page', { tags: ['regression'] }, () => {
		caseOverviewPage.navigateToDeletePage();
		deleteCaseReasonPage.verifyLoaded();
		deleteCaseReasonPage.goBack();

		caseOverviewPage.verifyLoaded(seededPlanTitle);
	});

	it('starts the delete reason empty each time the delete is started', { tags: ['regression'] }, () => {
		caseOverviewPage.navigateToDeletePage();
		deleteCaseReasonPage.verifyLoaded();
		deleteCaseReasonPage.enterDeleteReason(deleteCaseReason.value);
		deleteCasePage.verifyLoaded();
		deleteCasePage.cancel();

		caseOverviewPage.verifyLoaded(seededPlanTitle);
		caseOverviewPage.navigateToDeletePage();

		deleteCaseReasonPage.verifyLoaded();
		deleteCaseReasonPage.verifyDeleteReason('');
	});
});
