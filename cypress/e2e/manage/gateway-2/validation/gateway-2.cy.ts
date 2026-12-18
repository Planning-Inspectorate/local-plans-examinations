import { openSeededGateway2Page, removeGateway2Assessor } from '../../../../flows/manage/gateway-2-flow.ts';
import { seededCase } from '../../../../fixtures/manage/case.ts';
import { gateway2DateAnswers, gateway2Report, gateway2AssessorAnswer } from '../../../../fixtures/manage/gateway-2.ts';
import {
	gateway2Page,
	gateway2ActualDatePage,
	gateway2AssessorPage,
	gateway2ReportPage,
	gateway2ReportManagePage
} from '../../../../page-objects/manage/gateway-2/index.ts';
import type { SeededManageCase } from '../../../../flows/manage/seeded-case-flow.ts';

describe('Gateway 2 validation', () => {
	beforeEach(() => {
		cy.task('clearDb');
		openSeededGateway2Page();
	});

	after(() => cy.task('clearDb'));

	it('shows an error when a Gateway 2 date is blank', { tags: ['regression'] }, () => {
		gateway2Page.openActionLinkFor(gateway2DateAnswers.gateway2ActualDate.row);
		gateway2ActualDatePage.verifyLoaded(gateway2DateAnswers.gateway2ActualDate.input);
		gateway2ActualDatePage.clearDate();
		gateway2ActualDatePage.saveAndContinue();

		gateway2ActualDatePage.verifyLoaded();
		//for valid date error messages, assertions need 2 spaces due to how the message is processed
		gateway2ActualDatePage.verifyValidationError('Enter  a valid date');
	});

	it('shows an error when Gateway 2 assessor name is blank', { tags: ['regression'] }, () => {
		removeGateway2Assessor(seededCase.planTitle);
		gateway2Page.openAddAssessor();
		gateway2AssessorPage.verifyLoaded();
		gateway2AssessorPage.assessorNamePopulated('');
		gateway2AssessorPage.saveAndContinue();

		gateway2AssessorPage.verifyLoaded();
		gateway2AssessorPage.verifyValidationError('Select a name');
	});

	it('shows an error when the Gateway 2 assessor has already been added', { tags: ['regression'] }, () => {
		gateway2Page.openAddAssessor();
		gateway2AssessorPage.verifyLoaded();
		gateway2AssessorPage.enterAssessorName(gateway2AssessorAnswer.display);

		gateway2AssessorPage.verifyLoaded();
		gateway2AssessorPage.verifyValidationError('This assessor has already been added to Gateway 2');
	});

	it('shows an error when the Gateway 2 report is not uploaded', { tags: ['regression'] }, () => {
		cy.get<SeededManageCase>('@seededCase').then(({ reference }) => {
			gateway2Page.openActionLinkFor(gateway2Report.row);
			gateway2ReportManagePage.verifyLoaded(reference);
			gateway2ReportManagePage.addDocument();

			gateway2ReportPage.verifyLoaded();
			gateway2ReportPage.saveAndReturn();

			gateway2ReportPage.verifyLoaded();
			gateway2ReportPage.verifyValidationError(gateway2Report.validationMessage);
		});
	});
});
