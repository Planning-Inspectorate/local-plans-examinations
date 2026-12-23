import { SmartLookupPage } from '../base/smart-lookup-page.ts';
import { BasePage } from '../../base-page.ts';
import { DateQuestionPage } from '../base/date-question-page.ts';
import { examiningInspector1, examiningInspector2, examiningInspector3 } from '../../../fixtures/manage/examination.ts';

const inspectorQuestionPath = (path: string) => new RegExp(`^/case/.+/examination/inspectors/${path}$`);

export const examiningInspector1Page = new SmartLookupPage(
	inspectorQuestionPath(examiningInspector1.path),
	examiningInspector1.fieldName,
	examiningInspector1.heading
);

export const examiningInspector2Page = new SmartLookupPage(
	inspectorQuestionPath(examiningInspector2.path),
	examiningInspector2.fieldName,
	examiningInspector2.heading
);

export const examiningInspector3Page = new SmartLookupPage(
	inspectorQuestionPath(examiningInspector3.path),
	examiningInspector3.fieldName,
	examiningInspector3.heading
);

// LP-1018: the add examining inspector journey question
const inspectorJourneyQuestionPath = (path: string) => new RegExp(`^/case/.+/examination/inspector/inspector/${path}$`);

export const examiningInspectorExamPage = new SmartLookupPage(
	inspectorJourneyQuestionPath('who-is-the-examining-inspector'),
	'examiningInspector1',
	'Who is the examining inspector?'
);

export const examiningInspectorDatePage = new DateQuestionPage(
	inspectorJourneyQuestionPath('when-was-the-inspector-appointed'),
	'examiningInspectorAppointmentDate',
	'When was the inspector appointed?'
);

export const examiningInspectorConfirmPage = new (class extends BasePage {
	constructor() {
		super(/^\/case\/.+\/examination\/inspector\/check$/);
	}

	verifyConfirmLoaded(name: string, appointedDate?: string) {
		this.verifyPath();
		this.verifyHeading('Confirm and send notification');
		this.mainContent.should('contain.text', 'Date appointed');
		this.mainContent.should('contain.text', name);
		if (appointedDate) {
			this.mainContent.should('contain.text', appointedDate);
		}
		this.mainContent.should('contain.text', 'A notification will be sent to the inspector and the planning authority.');
	}

	confirmAndNotify() {
		this.mainContent.find('[data-cy="issue-document-notification"]').click();
	}

	backFromConfirm() {
		this.mainContent.getByData('back-link').click();
	}
})();

export const removeExaminingInspectorPage = new (class extends BasePage {
	constructor() {
		super(/^\/case\/.+\/examination\/inspector\/remove\/.+$/);
	}

	verifyRemoveLoaded(name: string) {
		this.verifyPath();
		this.verifyHeading('Remove examining inspector?');
		this.mainContent.should('contain.text', `This will remove ${name} from this examination`);
	}

	confirmRemove() {
		this.mainContent.find('[data-cy="confirm-remove-examining-inspector"]').click();
	}

	cancelRemove() {
		this.mainContent.find('[data-cy="cancel-remove-examining-inspector"]').click();
	}
})();

// LP-1018: edit the appointment date of an existing appointment
export const editExaminingInspectorDatePage = new (class extends BasePage {
	constructor() {
		super(/^\/case\/.+\/examination\/inspector\/edit-date\/.+$/);
	}

	verifyEditDateLoaded(name: string, { day, month, year }: { day: string; month: string; year: string }) {
		this.verifyPath();
		this.verifyHeading('When was the inspector appointed?');
		this.mainContent.should('contain.text', name);
		cy.get('[name="appointmentDate-day"]').should('have.value', day);
		cy.get('[name="appointmentDate-month"]').should('have.value', month);
		cy.get('[name="appointmentDate-year"]').should('have.value', year);
	}

	enterDate({ day, month, year }: { day: string; month: string; year: string }) {
		cy.get('[name="appointmentDate-day"]').clearAndWrite(day);
		cy.get('[name="appointmentDate-month"]').clearAndWrite(month);
		cy.get('[name="appointmentDate-year"]').clearAndWrite(year);
		this.mainContent.find('[data-cy="save-examining-inspector-date"]').click();
	}

	backToTab() {
		this.mainContent.getByData('back-link').click();
	}

	verifyValidationError(message: string) {
		cy.get('.govuk-error-summary').should('contain.text', message);
	}
})();
