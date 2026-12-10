import { gateway2Report, gateway2ReviewDocumentsAnswer } from '../../../../fixtures/manage/gateway-2.ts';
import { openSeededGateway2Page } from '../../../../flows/manage/gateway-2-flow.ts';
import {
	gateway2Page,
	gateway2AssessorQuestionPath,
	gateway2ReportManagePage,
	gateway2SubmissionDocumentsPage
} from '../../../../page-objects/manage/gateway-2/index.ts';
import { gateway2SubmittedPlan } from '../../../../fixtures/portal/gateway-2-uploads.ts';
import { openGateway2Page } from '../../../../flows/manage/gateway-2-flow.ts';

describe('Gateway 2 page content', () => {
	beforeEach(() => {
		cy.task('clearDb');
	});

	after(() => cy.task('clearDb'));

	it('displays the Gateway 2 tab content for a case', { tags: ['smoke', 'regression'] }, () => {
		openSeededGateway2Page();

		gateway2Page.verifyBackLink('/');
		gateway2Page.verifySectionHeading('Gateway 2');
		gateway2Page.verifyAddAssessorLink(gateway2AssessorQuestionPath);
		gateway2Page.verifyExpectedRows();
		gateway2Page.verifyExpectedSeededAnswers();
		gateway2Page.verifyExpectedActionLinkHrefs();
	});

	it('displays the Gateway 2 report manage page with no documents', { tags: ['regression'] }, () => {
		openSeededGateway2Page();
		gateway2Page.openActionLinkFor(gateway2Report.row);

		gateway2ReportManagePage.verifyNoDocuments();
		gateway2ReportManagePage.verifyTableHeaders(gateway2ReportManagePage.documentsTable, [
			'Document',
			'Date',
			'Actions'
		]);
	});

	it('displays all review Gateway 2 submission document rows', { tags: ['regression'] }, () => {
		cy.task('seedCase');
		cy.task('seedGateway2SubmittedDocuments');
		openGateway2Page(gateway2SubmittedPlan.reference, gateway2SubmittedPlan.title);

		gateway2Page.verifyLoaded(gateway2SubmittedPlan.title);
		cy.reload();
		gateway2Page.openActionLinkFor(gateway2ReviewDocumentsAnswer.row);
		gateway2SubmissionDocumentsPage.verifyLoaded();
		gateway2SubmissionDocumentsPage.verifyDocumentSections();
		gateway2SubmissionDocumentsPage.verifyDocumentRows();
		gateway2SubmissionDocumentsPage.verifyExpectedActionLinkHrefs();
	});
});
