import { SmartLookupPage } from '../base/smart-lookup-page.ts';
import { DateQuestionPage } from '../base/date-question-page.ts';
import { BasePage } from '../../base-page.ts';

const qaInspectorQuestionPath = (path: string) =>
	new RegExp(`^/case/.+/examination/qa-inspector/qa-inspector/${path}$`);

export const qaInspectorNamePage = new SmartLookupPage(
	qaInspectorQuestionPath('who-is-the-qa-inspector'),
	'qaInspectorName',
	'Who is the QA inspector?'
);

export const qaInspectorAppointmentDatePage = new DateQuestionPage(
	qaInspectorQuestionPath('when-was-the-qa-inspector-appointed'),
	'qaInspectorAppointmentDate',
	'When was the QA inspector appointed?'
);

class QaInspectorCheckPage extends BasePage {
	constructor() {
		super(/^\/case\/.+\/examination\/qa-inspector\/check$/);
	}

	get saveAndContinueButton() {
		return cy.getByData('issue-document-notification');
	}

	verifyLoaded(inspectorName?: string, appointmentDate?: string) {
		super.verifyLoaded();
		this.verifyHeading('Confirm QA inspector details');
		this.saveAndContinueButton.should('be.visible').and('contain.text', 'Save and continue');
		if (inspectorName) this.verifySummaryRowContains('QA inspector', inspectorName);
		if (appointmentDate) this.verifySummaryRowContains('Date appointed', appointmentDate);
	}

	changeInspector() {
		this.summaryRowActionLink('QA inspector').should('be.visible').click();
	}

	changeAppointmentDate() {
		this.summaryRowActionLink('Date appointed').should('be.visible').click();
	}

	confirm() {
		this.saveAndContinueButton.should('be.visible').click();
	}
}

export const qaInspectorCheckPage = new QaInspectorCheckPage();

class RemoveQaInspectorPage extends BasePage {
	constructor() {
		super(/^\/case\/.+\/examination\/qa-inspector\/remove\/.+$/);
	}

	get removeButton() {
		return cy.getByData('confirm-remove-qa-inspector');
	}

	get cancelLink() {
		return cy.getByData('cancel-remove-qa-inspector');
	}

	verifyLoaded(inspectorName?: string) {
		super.verifyLoaded();
		this.verifyHeading('Remove QA inspector?');
		if (inspectorName) {
			this.mainContent.should('contain.text', `This will remove ${inspectorName} from this examination`);
		}
		this.removeButton.should('be.visible').and('contain.text', 'Remove QA inspector');
		this.cancelLink.should('be.visible').and('have.text', 'Cancel');
		this.verifyBackLink(/^\/case\/.+\/examination$/);
	}

	confirmRemoval() {
		this.removeButton.should('be.visible').click();
	}

	cancelRemoval() {
		this.cancelLink.should('be.visible').click();
	}
}

export const removeQaInspectorPage = new RemoveQaInspectorPage();
