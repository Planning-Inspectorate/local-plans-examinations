import { BasePage } from '../../base-page.ts';

class Gateway2ReportManagePage extends BasePage {
	constructor() {
		super(/^\/case\/.+\/gateway-2\/report\/gateway-2-report-manage$/);
	}

	get documentsTable() {
		return cy.getByData('examination-report-documents');
	}

	get addDocumentButton() {
		return cy.getByData('add-document');
	}

	documentRow(fileName: string) {
		return this.documentsTable.contains('tr', fileName);
	}

	removeDocumentLink(fileName: string) {
		return this.documentRow(fileName).contains('a', 'Remove');
	}

	verifyLoaded(reference?: string) {
		super.verifyLoaded();
		this.verifyHeading('Manage Gateway 2 report documents');
		this.addDocumentButton.should('be.visible');
		this.documentsTable.should('be.visible');
		if (reference) {
			this.verifyCaptionL(reference);
		}
	}

	verifyDocuments(...fileNames: string[]) {
		this.verifyLoaded();
		this.documentsTable.find('tbody tr').should('have.length', fileNames.length);
		fileNames.forEach((fileName) => this.documentRow(fileName).should('be.visible'));
	}

	verifyDocumentsContent(receivedDate: string, ...fileNames: string[]) {
		this.verifyDocuments(...fileNames);
		this.verifyTableHeaders(this.documentsTable, ['Document', 'Date', 'Actions']);
		this.addDocumentButton.invoke('prop', 'href').and('match', /\/gateway-2\/report\/gateway-2-report$/);
		fileNames.forEach((fileName) => {
			this.documentRow(fileName).should('contain.text', receivedDate);
			this.removeDocumentLink(fileName)
				.invoke('prop', 'href')
				.and('match', /\/gateway-2-report\/remove\/gateway-2%2F.+/);
		});
	}

	verifyDocumentsPersisted(...fileNames: string[]) {
		cy.reload();
		this.verifyDocuments(...fileNames);
	}

	addDocument() {
		this.verifyLoaded();
		this.addDocumentButton.click();
	}

	removeDocument(fileName: string) {
		this.verifyLoaded();
		this.removeDocumentLink(fileName).click();
	}

	verifyNoDocuments() {
		this.verifyDocuments();
		this.mainContent.should('contain.text', 'No documents have been added yet.');
	}
}

export const gateway2ReportManagePage = new Gateway2ReportManagePage();
