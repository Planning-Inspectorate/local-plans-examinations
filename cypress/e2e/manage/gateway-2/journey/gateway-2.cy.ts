import {
	gateway2Page,
	gateway2ActualDatePage,
	gateway2ExpectedDatePage,
	gateway2ReportPage,
	gateway2ReportManagePage,
	gateway2SubmissionDocumentsPage,
	gateway2WorkshopDocumentsCheckPage,
	gateway2WorkshopDocumentsPage
} from '../../../../page-objects/manage/gateway-2/index.ts';
import {
	issueGateway2Report,
	openGateway2Page,
	openSeededGateway2Page
} from '../../../../flows/manage/gateway-2-flow.ts';
import { cleanupSeededManageCase, type SeededManageCase } from '../../../../flows/manage/seeded-case-flow.ts';
import { seededCase } from '../../../../fixtures/manage/case.ts';
import { gateway2SubmittedPlan } from '../../../../fixtures/portal/gateway-2-uploads.ts';
import { manageHomePage } from '../../../../page-objects/manage/home-page.ts';
import {
	gateway2DateAnswers,
	gateway2Report,
	gateway2WorkshopDocuments,
	updatedGateway2ExpectedDateAnswer
} from '../../../../fixtures/manage/gateway-2.ts';

describe('Gateway 2 updates', () => {
	beforeEach(() => {
		cy.task('clearDb');
		openSeededGateway2Page();
	});
	afterEach(cleanupSeededManageCase);
	after(() => cy.task('clearDb'));

	it('updates a Gateway 2 date answer', { tags: ['regression'] }, () => {
		gateway2Page.openActionLinkFor(gateway2DateAnswers.gateway2ExpectedDate.row);

		gateway2ExpectedDatePage.verifyLoaded(gateway2DateAnswers.gateway2ExpectedDate.input);
		gateway2ExpectedDatePage.enterDate(updatedGateway2ExpectedDateAnswer.input);

		gateway2Page.verifyLoaded(seededCase.planTitle);
		gateway2Page.verifySummaryRowContains(
			gateway2DateAnswers.gateway2ExpectedDate.row,
			updatedGateway2ExpectedDateAnswer.display
		);
	});

	it(
		'shows the issued Gateway 2 report when re-entering the upload page and keeps it after leaving',
		{ tags: ['regression', 'environment-smoke'] },
		() => {
			cy.get<SeededManageCase>('@seededCase').then(({ reference }) => {
				issueGateway2Report(seededCase.planTitle, reference);
				gateway2Page.verifySummaryRowContains(gateway2Report.row, gateway2Report.issuedDate);

				gateway2Page.openActionLinkFor(gateway2Report.row);
				gateway2ReportManagePage.verifyLoaded(reference);
				gateway2ReportManagePage.verifyDocumentsPersisted(gateway2Report.fileName);

				gateway2ReportManagePage.goBack();
				gateway2Page.verifyLoaded(seededCase.planTitle);
				gateway2Page.verifySummaryRowContains(gateway2Report.row, gateway2Report.issuedDate);
				gateway2Page.openActionLinkFor(gateway2Report.row);
				gateway2ReportManagePage.verifyDocuments(gateway2Report.fileName);
			});
		}
	);

	it('discards an unconfirmed Gateway 2 report after using the Back link', { tags: ['regression'] }, () => {
		cy.get<SeededManageCase>('@seededCase').then(({ reference }) => {
			gateway2Page.openActionLinkFor(gateway2Report.row);
			gateway2ReportManagePage.verifyLoaded(reference);

			gateway2ReportManagePage.addDocument();
			gateway2ReportPage.verifyLoaded();
			gateway2ReportPage.uploadAndVerifyFile(gateway2Report.fileName);
			gateway2ReportPage.goBack();

			gateway2ReportManagePage.verifyLoaded();
			gateway2ReportManagePage.verifyNoDocuments();
		});
	});

	it('discards an unconfirmed Gateway 2 report after leaving for Home', { tags: ['regression'] }, () => {
		cy.get<SeededManageCase>('@seededCase').then(({ reference }) => {
			gateway2Page.openActionLinkFor(gateway2Report.row);
			gateway2ReportManagePage.verifyLoaded(reference);

			gateway2ReportManagePage.addDocument();
			gateway2ReportPage.verifyLoaded();

			cy.location('pathname').then((uploadPath) => {
				gateway2ReportPage.uploadAndVerifyFile(gateway2Report.fileName);
				gateway2ReportPage.openServiceNavigationItem('Manage development plans');
				manageHomePage.verifyLoaded();

				gateway2ReportPage.visit(uploadPath);
				gateway2ReportPage.verifyLoaded();
				gateway2ReportPage.verifyFileNotUploaded(gateway2Report.fileName);
			});
		});
	});

	it('keeps issued workshop documents separate from submissions and other cases', { tags: ['regression'] }, () => {
		cy.task('seedCase');
		cy.task('seedGateway2SubmittedDocuments');
		openGateway2Page(gateway2SubmittedPlan.reference, gateway2SubmittedPlan.title);
		gateway2Page.verifySummaryRowContains('Submission documents', '4 document(s)');
		gateway2Page.openActionLinkFor(gateway2WorkshopDocuments.row);
		gateway2WorkshopDocumentsPage.verifyLoaded();
		gateway2WorkshopDocumentsPage.uploadAndVerifyFile(gateway2WorkshopDocuments.fileName);
		gateway2WorkshopDocumentsPage.saveAndReturn();
		gateway2WorkshopDocumentsCheckPage.verifyLoaded(gateway2WorkshopDocuments.fileName);
		gateway2WorkshopDocumentsCheckPage.issueDocuments();

		gateway2Page.verifyLoaded(gateway2SubmittedPlan.title);
		cy.reload();
		gateway2Page.verifySummaryRowContains(gateway2WorkshopDocuments.row, gateway2WorkshopDocuments.fileName);
		gateway2Page.verifySummaryRowContains('Submission documents', '4 document(s)');
		gateway2Page.openActionLinkFor('Submission documents');
		gateway2SubmissionDocumentsPage.verifyLoaded();
		gateway2SubmissionDocumentsPage.verifyWorkshopDocumentsAbsent();

		cy.task<SeededManageCase>('seedDb').then((secondCase) => {
			openGateway2Page(secondCase.reference, secondCase.planTitle);
			gateway2Page.openActionLinkFor(gateway2WorkshopDocuments.row);
			gateway2WorkshopDocumentsPage.verifyLoaded();
			gateway2WorkshopDocumentsPage.verifyFileNotUploaded(gateway2WorkshopDocuments.fileName);
		});
	});

	it('returns to Gateway 2 from Gateway 2 answer page back links', { tags: ['regression'] }, () => {
		gateway2Page.openActionLinkFor(gateway2DateAnswers.gateway2ActualDate.row);
		gateway2ActualDatePage.verifyLoaded(gateway2DateAnswers.gateway2ActualDate.input);
		gateway2ActualDatePage.goBack();

		gateway2Page.verifyLoaded(seededCase.planTitle);
	});
});
