import { CaseOfficerBasePage } from '../base/index.ts';

export class CaseOfficerPage extends CaseOfficerBasePage {
	constructor() {
		super('/create-a-case/case-details/case-officer');
	}
}

export const caseOfficerPage = new CaseOfficerPage();
