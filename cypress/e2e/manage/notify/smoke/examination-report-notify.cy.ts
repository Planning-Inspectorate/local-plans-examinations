import { getRequiredCypressEnv, skipUnlessEnvironmentSmoke } from '../../../../flows/auth-flow.ts';
import { openExaminationPage } from '../../../../flows/manage/examination-flow.ts';
import { examinationReport, soundUnsound } from '../../../../fixtures/manage/examination.ts';
import {
	examinationPage,
	examinationReportCheckPage,
	examinationReportUploadPage,
	soundUnsoundPage
} from '../../../../page-objects/manage/examination/index.ts';

const examinationOutcomeSoundTemplateId = 'c12da5f9-be67-448d-929e-c87195c5a2ac';

describe('Manage examination Notify smoke', () => {
	let caseReference: string | undefined;

	before(function () {
		skipUnlessEnvironmentSmoke(this);
	});

	afterEach(() => {
		if (caseReference) {
			cy.task('softDeleteCaseByReference', caseReference);
			caseReference = undefined;
		}
	});

	it('sends the sound examination outcome email through Notify', { tags: ['environment-smoke'] }, () => {
		const email = getRequiredCypressEnv('notifySmokeEmail');

		cy.task<{ reference: string; title: string }>('seedPortalSmokeCase', { email, stage: 'in-examination' }).then(
			({ reference, title }) => {
				caseReference = reference;
				openExaminationPage({ reference, planTitle: title });

				examinationPage.openActionLinkFor(examinationReport.row);
				soundUnsoundPage.selectAnswer(soundUnsound.value);
				examinationReportUploadPage.uploadAndVerifyFile(examinationReport.fileName);
				examinationReportUploadPage.saveAndReturn();
				examinationReportCheckPage.confirm();

				const notifyReference = `create-case:${reference}`;
				cy.task(
					'waitForNotifyEmailByReference',
					{ reference: notifyReference, templateId: examinationOutcomeSoundTemplateId },
					{ timeout: 70000 }
				).then((notification) => {
					expect(notification).to.include({
						reference: notifyReference,
						templateId: examinationOutcomeSoundTemplateId
					});
				});
			}
		);
	});
});
