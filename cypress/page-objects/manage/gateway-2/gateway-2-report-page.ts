import { gateway2Report } from '../../../fixtures/manage/gateway-2.ts';
import { BasePage } from '../../base-page.ts';
import { DocumentUploadPage } from '../base/index.ts';

const gateway2ReportPath = (path: string) => new RegExp(`^/case/.+/gateway-2/report/${path}$`);

export const gateway2ReportPage = new DocumentUploadPage(
	gateway2ReportPath(gateway2Report.path),
	gateway2Report.fieldName,
	gateway2Report.heading,
	gateway2Report.caption
);

class Gateway2ReportCheckPage extends BasePage {
	constructor() {
		super(/^\/case\/.+\/gateway-2\/report\/gateway-2-report\/check$/);
	}

	get previewDropDown() {
		return cy.getByData('preview-email-to-lpa');
	}

	get issueReportButton() {
		return cy.getByData('issue-document-notification');
	}

	verifyLoaded(fileName?: string) {
		super.verifyLoaded();
		this.verifyHeading('Check Gateway 2 report details and issue notification');
		this.issueReportButton.should('be.visible');
		this.previewDropDown.should('be.visible');
		this.verifyChangeLinks();
		cy.get('.govuk-summary-list__key').should((keys) => {
			expect(keys.eq(0).text().trim()).to.equal('Gateway 2 report');
			expect(keys.eq(1).text().trim()).to.equal('Date uploaded');
		});

		if (fileName) {
			this.verifySummaryRowContains('Gateway 2 report', fileName);
		}
	}
	verifyChangeLinks() {
		this.verifySummaryRowActionHref('Gateway 2 report', gateway2ReportPath(gateway2Report.path));
	}

	issueReport() {
		this.issueReportButton.should('be.visible').click();
	}
}

export const gateway2ReportCheckPage = new Gateway2ReportCheckPage();
