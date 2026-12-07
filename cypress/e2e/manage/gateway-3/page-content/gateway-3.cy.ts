import {
	openGateway3ReviewDocumentsPage,
	openSeededGateway3Page,
	openSeededGateway3PageWithSubmissionDocuments
} from '../../../../flows/manage/gateway-3-flow.ts';
import {
	gateway3DateAnswers,
	gateway3DocumentsAnswer,
	gateway3RequiredSubmissionDocuments,
	gateway3Resubmission,
	gateway3ReviewDocumentsAnswer
} from '../../../../fixtures/manage/gateway-3.ts';
import {
	gateway3Page,
	gateway3ReviewDocumentsPage,
	gateway3AssessorQuestionPath
} from '../../../../page-objects/manage/gateway-3/index.ts';

describe('Gateway 3 page content', () => {
	beforeEach(() => {
		cy.task('clearDb');
	});

	after(() => cy.task('clearDb'));

	it('displays the Gateway 3 tab content for a case', { tags: ['smoke', 'regression'] }, () => {
		openSeededGateway3Page();

		gateway3Page.verifyBackLink('/');

		gateway3Page.verifySectionHeading('Gateway 3');

		gateway3Page.verifySectionHeading('Gateway 3 submission');

		gateway3Page.verifyAddAssessorLink(gateway3AssessorQuestionPath);

		gateway3Page.verifyExpectedSeededAnswers();

		gateway3Page.verifyExpectedActionLinkHrefs();
		gateway3Page.verifyNoSubmissionDocumentsReviewLink();
	});

	it('does not count uploaded documents or show Review before submission', { tags: ['regression'] }, () => {
		openSeededGateway3PageWithSubmissionDocuments({ submitted: false });

		gateway3Page.verifySummaryRowContains(gateway3ReviewDocumentsAnswer.row, '0 document(s)');
		gateway3Page.verifyNoSubmissionDocumentsReviewLink();
	});

	it('displays the submission documents count and Review link on the Gateway 3 tab', { tags: ['regression'] }, () => {
		openSeededGateway3PageWithSubmissionDocuments();

		gateway3Page.verifySubmissionDocumentsReviewLink(gateway3RequiredSubmissionDocuments.length);
	});

	it('displays the review documents page content', { tags: ['regression'] }, () => {
		openSeededGateway3PageWithSubmissionDocuments().then(({ reference }) => {
			openGateway3ReviewDocumentsPage();

			gateway3ReviewDocumentsPage.verifyLoaded(reference);
			gateway3ReviewDocumentsPage.verifyDocumentSections();
			gateway3ReviewDocumentsPage.verifyDocumentRowsInSections();
			gateway3ReviewDocumentsPage.verifyIssueDecisionHref();
		});
	});

	it('shows resubmission links and keeps the previous submission read-only', { tags: ['regression'] }, () => {
		const originalDocument = gateway3RequiredSubmissionDocuments[0];
		openSeededGateway3PageWithSubmissionDocuments({ resubmission: true, documents: [originalDocument] }).then(
			({ reference }) => {
				gateway3ReviewDocumentsPage.visit(
					`/case/${reference}/gateway-3/gateway-3-submission-2/${gateway3ReviewDocumentsAnswer.path}-2`
				);
				gateway3ReviewDocumentsPage.verifyLoaded(reference);
				gateway3ReviewDocumentsPage.verifyResubmissionDocumentAdded(gateway3DocumentsAnswer.fileName2);
				gateway3ReviewDocumentsPage.verifyPreviousSubmissionLinks(
					gateway3Resubmission.reportIssuedDisplay,
					gateway3DateAnswers.gateway3ActualDate.display
				);
				gateway3ReviewDocumentsPage.verifyIssueDecisionHref();
				gateway3ReviewDocumentsPage.openPreviousSubmission();
				gateway3ReviewDocumentsPage.verifyHeading(`${gateway3ReviewDocumentsAnswer.heading} 1`);
				gateway3ReviewDocumentsPage.verifyDocumentAdded(originalDocument.label, originalDocument.fileName);
			}
		);
	});
});
