import { SmartLookupPage } from '../base/smart-lookup-page.ts';
import { DateQuestionPage } from '../base/date-question-page.ts';
import { GatewayBasePage } from '../base/gateway-page.ts';
import { ExaminingInspectorAnswers } from '../../../fixtures/manage/examination.ts';

const inspectorJourneyQuestionPath = (path: string) => new RegExp(`^/case/.+/examination/inspector/inspector/${path}$`);

export const examiningInspectorExamPage = new SmartLookupPage(
	inspectorJourneyQuestionPath(ExaminingInspectorAnswers.InspectorName.path),
	ExaminingInspectorAnswers.InspectorName.fieldName,
	ExaminingInspectorAnswers.InspectorName.heading
);

export const examiningInspectorDatePage = new DateQuestionPage(
	inspectorJourneyQuestionPath(ExaminingInspectorAnswers.InspectorDate.path),
	ExaminingInspectorAnswers.InspectorDate.fieldName,
	ExaminingInspectorAnswers.InspectorDate.heading
);

export class ExaminingInspectorConfirmPage extends GatewayBasePage {
	constructor() {
		super(/^\/case\/.+\/examination\/inspector\/check$/);
	}

	get confirmButton() {
		return cy.getByData('issue-document-notification');
	}

	verifyAppointmentDetails(inspectorName: string, dateDisplay: string) {
		this.verifySummaryRowContains('Inspector', inspectorName);
		this.verifySummaryRowContains('Date appointed', dateDisplay);
	}

	verifyLoaded() {
		super.verifyLoaded();
		this.verifyPath();
		this.verifyHeading('Confirm and send notification');
		this.verifyMainContains('Date appointed');
		this.verifyMainContains('A notification will be sent to the inspector and the planning authority.');
	}

	changeAssessorDateLink() {
		this.openActionLinkFor('Date appointed');
	}

	confirmInspector() {
		this.confirmButton.click();
	}
}
export const examiningInspectorConfirmPage = new ExaminingInspectorConfirmPage();

export class RemoveExaminingInspectorPage extends GatewayBasePage {
	constructor() {
		super(/^\/case\/.+\/examination\/inspector\/remove\/.+$/);
	}

	get confirmButton() {
		return cy.getByData('confirm-remove-examining-inspector');
	}

	get cancelButton() {
		return cy.getByData('cancel-remove-examining-inspector');
	}

	verifyLoaded(inspectorName: string) {
		this.verifyPath();
		this.verifyHeading('Remove examining inspector?');
		this.verifyMainContains(`This will remove ${inspectorName} from this examination.`);
		this.confirmButton.should('be.visible');
		this.cancelButton.should('be.visible');
	}

	confirmRemove() {
		this.confirmButton.click();
	}

	cancelRemove() {
		this.cancelButton.click();
	}
}
export const removeExaminingInspectorPage = new RemoveExaminingInspectorPage();
