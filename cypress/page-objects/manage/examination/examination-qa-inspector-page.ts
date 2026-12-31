import { SmartLookupPage, DateQuestionPage } from '../base/index.ts';
import { GatewayBasePage } from '../base/gateway-page.ts';
import { QAInspectorAnswers } from '../../../fixtures/manage/examination.ts';

const QAQuestionPath = (path: string) =>
	new RegExp(`^/case/.+/examination/${QAInspectorAnswers.AddQAFlow.path}/${path}$`);

export const examinationAddQAInspectorNamePage = new SmartLookupPage(
	QAQuestionPath(QAInspectorAnswers.QAInspectorName.path),
	QAInspectorAnswers.QAInspectorName.fieldName,
	QAInspectorAnswers.QAInspectorName.heading
);

export const examinationAddQAInspectorDatePage = new DateQuestionPage(
	QAQuestionPath(QAInspectorAnswers.QAInspectorDate.path),
	QAInspectorAnswers.QAInspectorDate.fieldName,
	QAInspectorAnswers.QAInspectorDate.heading
);

export class ExaminationAddQACheckPage extends GatewayBasePage {
	constructor() {
		super(QAQuestionPath('check'));
	}

	get confirmButton() {
		return cy.getByData('issue-document-notification');
	}

	confirmQAInspector() {
		this.confirmButton.click();
	}

	verifyLoaded() {
		super.verifyLoaded();
		this.verifyHeading('Confirm QA inspector details');
		this.confirmButton.should('be.visible');
	}

	verifyAppointmentDetails(assessorName: string, dateDisplay: string) {
		this.verifySummaryRowContains(QAInspectorAnswers.QAInspectorName.row, assessorName);
		this.verifySummaryRowContains(QAInspectorAnswers.QAInspectorDate.row, dateDisplay);
	}

	changeAssessorDateLink() {
		this.openActionLinkFor('Date appointed');
	}
}
export const examinationAddQACheckPage = new ExaminationAddQACheckPage();

export class ExaminationRemoveQAPage extends GatewayBasePage {
	constructor() {
		super(/^\/case\/.+\/examination\/qa-inspector\/remove\/.+$/);
	}

	get confirmButton() {
		return cy.getByData('confirm-remove-qa-inspector');
	}

	get cancelButton() {
		return cy.getByData('cancel-remove-qa-inspector');
	}

	removeQA() {
		this.confirmButton.click();
	}

	verifyLoaded(inspector: string) {
		super.verifyLoaded();
		this.verifyHeading('Remove QA inspector?');
		this.verifyMainContains(`This will remove ${inspector} from this examination.`);
		this.confirmButton.should('be.visible');
		this.cancelButton.should('be.visible');
	}
}
export const examinationRemoveQAPage = new ExaminationRemoveQAPage();
