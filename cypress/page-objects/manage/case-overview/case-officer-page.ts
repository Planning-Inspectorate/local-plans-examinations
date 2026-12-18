import { CaseOfficerBasePage } from '../base/index.ts';

export class CaseOverviewCaseOfficerPage extends CaseOfficerBasePage {
	constructor() {
		super(/^\/case\/.+\/overview\/case-details\/case-officer$/);
	}
}

export const caseOverviewCaseOfficerPage = new CaseOverviewCaseOfficerPage();
