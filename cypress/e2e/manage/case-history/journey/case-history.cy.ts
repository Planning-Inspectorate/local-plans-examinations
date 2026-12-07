import { completeCreateCaseFlow } from '../../../../flows/manage/create-case-flow.ts';
import {
	caseOverviewPage,
	caseOverviewPlanTypePage,
	caseOverviewLocalPlanningAuthoritiesPage,
	caseOverviewContactDetailsListPage,
	caseOverviewContactDetailsPage
} from '../../../../page-objects/manage/case-overview/index.ts';
import { seededCase } from '../../../../fixtures/manage/case.ts';
import { planType, localPlanningAuthority, contactDetails } from '../../../../fixtures/manage/overview.ts';
import {
	caseCreatedPage,
	checkYourAnswersPage,
	type CreateCaseData
} from '../../../../page-objects/manage/create-case/index.ts';
import { gateway1DsaPage, gateway1Page } from '../../../../page-objects/manage/gateway-1/index.ts';
import { gateway1DsaAnswer } from '../../../../fixtures/manage/gateway-1.ts';
import { gateway2Page, gateway2ExpectedDatePage } from '../../../../page-objects/manage/gateway-2/index.ts';
import { gateway2DateAnswers, updatedGateway2ExpectedDateAnswer } from '../../../../fixtures/manage/gateway-2.ts';
import { caseHistoryPage } from '../../../../page-objects/manage/case-history/index.ts';
import { manageHomePage } from '../../../../page-objects/manage/home-page.ts';
import { cleanupSeededManageCase, openSeededManageCase } from '../../../../flows/manage/seeded-case-flow.ts';
import { isEnvironmentSmoke } from '../../../../flows/auth-flow.ts';

const loadCreateCaseData = () => cy.fixture<CreateCaseData>('manage/create-case.json');
const expectedHistoryUser = () => (isEnvironmentSmoke() ? 'Local Plans User' : 'Unknown');

const openCaseFromHome = (planTitle: string) => {
	manageHomePage.visit();
	manageHomePage.openCaseByPlanTitle(planTitle);
	caseOverviewPage.verifyLoaded(planTitle);
};

const openCaseHistory = () => {
	caseOverviewPage.openServiceNavigationItem('Case History');
	caseHistoryPage.verifyLoaded();
};

const lpa3 = { value: localPlanningAuthority.lpa3Value };

describe('Case history', () => {
	beforeEach(() => {
		cy.task('clearDb');
	});
	afterEach(cleanupSeededManageCase);

	after(() => cy.task('clearDb'));

	it('shows the case creation history after a case is created', { tags: ['regression'] }, () => {
		loadCreateCaseData().then((data) => {
			completeCreateCaseFlow(data);
			checkYourAnswersPage.verifyLoaded();
			checkYourAnswersPage.submitCase();
			caseCreatedPage.verifyLoaded();

			openCaseFromHome(data.planTitle);
			openCaseHistory();
			caseHistoryPage.verifyTableHeadings();
			caseHistoryPage.verifyHistoryEvent(`Case created for plan ${data.planTitle}`);
		});
	});

	it('shows case history after a case overview update', { tags: ['regression', 'environment-smoke'] }, () => {
		const planTypeSelectionValue = 'other';
		const planTypeSelectionName = 'Other';
		const originalPlanTypeName = 'local-plan';

		openSeededManageCase();

		caseOverviewPage.openActionLinkFor(planType.row);
		caseOverviewPlanTypePage.verifyLoaded();
		caseOverviewPlanTypePage.selectPlanType(planTypeSelectionValue);
		caseOverviewPage.verifySummaryRowContains(planType.row, planTypeSelectionName);

		openCaseHistory();

		caseHistoryPage.verifyHistoryEvent(
			`Type updated from ${originalPlanTypeName} to ${planTypeSelectionValue}`,
			expectedHistoryUser()
		);
	});

	it('shows case history after a Gateway 1 update', { tags: ['regression'] }, () => {
		openSeededManageCase();

		caseOverviewPage.openServiceNavigationItem('Gateway 1');
		gateway1Page.verifyLoaded(seededCase.planTitle);
		gateway1Page.openActionLinkFor(gateway1DsaAnswer.row);
		gateway1DsaPage.verifyLoaded(gateway1DsaAnswer.value);
		gateway1DsaPage.selectAnswer(gateway1DsaAnswer.updatedValue);

		gateway1Page.verifyLoaded(seededCase.planTitle);
		gateway1Page.verifySummaryRowContains(gateway1DsaAnswer.row, gateway1DsaAnswer.updatedDisplay);

		openCaseHistory();
		caseHistoryPage.verifyHistoryEvent(
			`Data Sharing Agreement (DSA) check updated from ${gateway1DsaAnswer.value} to ${gateway1DsaAnswer.updatedValue}`
		);
	});

	it('shows case history after a Gateway 2 update', { tags: ['regression', 'environment-smoke'] }, () => {
		openSeededManageCase();

		caseOverviewPage.openServiceNavigationItem('Gateway 2');
		gateway2Page.verifyLoaded(seededCase.planTitle);
		gateway2Page.openActionLinkFor(gateway2DateAnswers.gateway2ExpectedDate.row);
		gateway2ExpectedDatePage.verifyLoaded(gateway2DateAnswers.gateway2ExpectedDate.input);
		gateway2ExpectedDatePage.enterDate(updatedGateway2ExpectedDateAnswer.input);

		gateway2Page.verifySummaryRowContains(
			gateway2DateAnswers.gateway2ExpectedDate.row,
			updatedGateway2ExpectedDateAnswer.display
		);

		openCaseHistory();
		caseHistoryPage.verifyHistoryEvent('Expected updated from', expectedHistoryUser());
	});

	it('shows case history after new LPA is added', { tags: ['regression'] }, () => {
		openSeededManageCase();
		caseOverviewPage.openActionLinkFor(localPlanningAuthority.row);
		caseOverviewLocalPlanningAuthoritiesPage.verifyLoaded();
		caseOverviewLocalPlanningAuthoritiesPage.addLocalPlanningAuthority(lpa3);

		openCaseHistory();
		caseHistoryPage.verifyHistoryEvent(`${localPlanningAuthority.lpa3Value} added`);
	});

	it('shows case history after LPA is updated', { tags: ['regression'] }, () => {
		openSeededManageCase();
		caseOverviewPage.openActionLinkFor(localPlanningAuthority.row);
		caseOverviewLocalPlanningAuthoritiesPage.verifyLoaded();
		caseOverviewLocalPlanningAuthoritiesPage.changeLocalPlanningAuthority(lpa3);

		openCaseHistory();
		caseHistoryPage.verifyHistoryEvent(
			`${localPlanningAuthority.lpa1Value} updated to ${localPlanningAuthority.lpa3Value}`
		);
	});

	it('shows case history after LPA is removed', { tags: ['regression'] }, () => {
		openSeededManageCase();
		caseOverviewPage.openActionLinkFor(localPlanningAuthority.row);
		caseOverviewLocalPlanningAuthoritiesPage.verifyLoaded();
		caseOverviewLocalPlanningAuthoritiesPage.removeLocalPlanningAuthority();

		openCaseHistory();
		caseHistoryPage.verifyHistoryEvent(`${localPlanningAuthority.lpa1Value} removed`);
	});
});

describe('Case history contact details', () => {
	beforeEach(() => {
		cy.task('clearDb');
		cy.task('seedDb');
		manageHomePage.visit();
		manageHomePage.openCaseByPlanTitle(seededCase.planTitle);
		caseOverviewPage.verifyLoaded(seededCase.planTitle);
	});

	after(() => cy.task('clearDb'));

	it('adds a new contact from the overview change link', { tags: ['regression'] }, () => {
		caseOverviewPage.openActionLinkFor(contactDetails.row);
		caseOverviewContactDetailsListPage.verifyLoaded();
		caseOverviewContactDetailsListPage.addContact(contactDetails.updatedContactDetails);

		caseOverviewPage.verifyLoaded(seededCase.planTitle);
		caseOverviewPage.verifySummaryRowContains(
			contactDetails.row,
			contactDetails.updatedContactDetails.email,
			contactDetails.updatedContactDetails.firstName,
			contactDetails.updatedContactDetails.lastName,
			contactDetails.updatedContactDetails.phone,
			contactDetails.updatedContactDetails.lpaContact.label
		);

		openCaseHistory();
		caseHistoryPage.verifyHistoryEvent(`Contact 3 email ${contactDetails.updatedContactDetails.email} added`);
		caseHistoryPage.verifyHistoryEvent(`Contact 3 first name ${contactDetails.updatedContactDetails.firstName} added`);
		caseHistoryPage.verifyHistoryEvent(`Contact 3 last name ${contactDetails.updatedContactDetails.lastName} added`);
		caseHistoryPage.verifyHistoryEvent(`Contact 3 phone number ${contactDetails.updatedContactDetails.phone} added`);
		caseHistoryPage.verifyHistoryEvent(
			`Contact 3 LPA contact ${contactDetails.updatedContactDetails.lpaContact.label} added`
		);
	});

	it('updates a single contact detail field from the overview change link', { tags: ['regression'] }, () => {
		caseOverviewPage.openActionLinkFor(contactDetails.row);
		caseOverviewContactDetailsListPage.verifyLoaded();
		caseOverviewContactDetailsListPage.changeListItem();
		caseOverviewContactDetailsPage.emailInput.clearAndWrite(contactDetails.updatedContactDetails.email);
		caseOverviewContactDetailsPage.saveAndContinue();

		caseOverviewPage.verifyLoaded(seededCase.planTitle);
		caseOverviewPage.verifySummaryRowContains(contactDetails.row, contactDetails.updatedContactDetails.email);

		openCaseHistory();
		caseHistoryPage.verifyOnlyHistoryEvent(
			`Contact 1 email changed from ${contactDetails.seededContact1.email} to ${contactDetails.updatedContactDetails.email}`
		);
	});
	it('removes contact from the overview change link', { tags: ['regression'] }, () => {
		caseOverviewPage.openActionLinkFor(contactDetails.row);
		caseOverviewContactDetailsListPage.verifyLoaded();
		caseOverviewContactDetailsListPage.removeContact();

		caseOverviewPage.verifyLoaded(seededCase.planTitle);
		caseOverviewPage.verifySummaryRowDoesNotContain(
			contactDetails.row,
			contactDetails.seededContact1.firstName,
			contactDetails.seededContact1.lastName,
			contactDetails.seededContact1.email,
			contactDetails.seededContact1.phone
		);
		caseOverviewPage.verifySummaryRowContains(contactDetails.row, 'Bob', 'Johnson', 'bob@lpa.gov.uk');

		openCaseHistory();
		caseHistoryPage.verifyOnlyHistoryEvent(
			`Contact 1 ${contactDetails.seededContact1.firstName} ${contactDetails.seededContact1.lastName} removed`
		);
	});
});
