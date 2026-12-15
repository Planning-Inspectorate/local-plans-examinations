export class BasePage {
	private readonly path?: string | RegExp;

	constructor(path?: string | RegExp) {
		this.path = path;
	}

	visit(path = this.path) {
		if (!path) {
			throw new Error(`${this.constructor.name} does not define a path`);
		}

		if (path instanceof RegExp) {
			throw new Error(`${this.constructor.name} cannot visit a RegExp path`);
		}

		cy.visit(path);
	}

	verifyPath(path = this.path) {
		if (!path) {
			throw new Error(`${this.constructor.name} does not define a path`);
		}

		if (path instanceof RegExp) {
			cy.location('pathname').should('match', path);
			return;
		}

		cy.location('pathname').should('eq', path);
	}

	verifyPathMatches(pathPattern: RegExp) {
		cy.location('pathname').should('match', pathPattern);
	}

	verifyLoaded() {
		this.verifyPath();
	}

	verifySearch(search: string) {
		cy.location('search').should('eq', search);
	}

	get pageHeading() {
		return cy.get('h1').first();
	}

	get mainContent() {
		return cy.get('main');
	}

	get notificationBanner() {
		return cy.get('.govuk-notification-banner');
	}

	get virusScanInProgressBanner() {
		return cy.getByData('virus-scan-in-progress-banner');
	}

	get virusDetectedBanner() {
		return cy.getByData('virus-detected-banner');
	}

	get saveAndContinueButton() {
		return cy.getByData('button-save-and-continue');
	}

	get backLink() {
		return cy.getByData('back-link');
	}

	get cancelButton() {
		return cy.getByData('button-cancel');
	}

	get addListItemButton() {
		return cy.getByData('add-list-item');
	}

	get manageListSummary() {
		return cy.getByData('manage-list-summary');
	}

	get bodyText() {
		return cy.get('.govuk-body');
	}

	get serviceNavigation() {
		return cy.get('[data-cy="service-navigation"], .govuk-service-navigation');
	}

	get header() {
		return cy.get('.govuk-header');
	}

	get footer() {
		return cy.get('.govuk-footer, .pins-footer');
	}

	verifyHeader(title: string, href: string) {
		const assertion = typeof href === 'string' ? 'eq' : 'match';
		this.header.should('be.visible').and('contain.text', title);
		this.header.find('a').should('have.attr', 'href').and(assertion, href);
	}

	verifyFooter(title: string, href?: string) {
		const assertion = typeof href === 'string' ? 'eq' : 'match';
		this.footer.should('be.visible').and('contain.text', title);
		if (href) {
			this.footer.find('a[href^="tel:"]').should('have.attr', 'href').and(assertion, href);
		}
	}

	summaryRow(key: string) {
		return cy.contains('.govuk-summary-list__key', key).parent('.govuk-summary-list__row');
	}

	summaryRowValue(key: string) {
		return this.summaryRow(key).find('.govuk-summary-list__value');
	}

	summaryRowActions(key: string) {
		return this.summaryRow(key).find('.govuk-summary-list__actions');
	}

	summaryRowActionLink(key: string) {
		return this.summaryRowActions(key).find('a');
	}

	verifySummaryRowContains(key: string, ...values: string[]) {
		values.forEach((value) => {
			this.summaryRowValue(key).should('contain.text', value);
		});
	}

	verifySummaryRowActionHref(key: string, href: string | RegExp, link = this.summaryRowActionLink(key)) {
		const assertion = typeof href === 'string' ? 'eq' : 'match';

		link.should('be.visible').should('have.attr', 'href').and(assertion, href);
	}

	verifySummaryRowValueLinkHref(key: string, href: string | RegExp) {
		const assertion = typeof href === 'string' ? 'eq' : 'match';

		this.summaryRowValue(key).find('a').should('be.visible').should('have.attr', 'href').and(assertion, href);
	}

	verifyFileDownload(link: Cypress.Chainable | string, fileName: string) {
		const downloadUrl = typeof link === 'string' ? cy.wrap(link) : link.should('be.visible').invoke('attr', 'href');
		downloadUrl
			.then((href) => cy.request({ url: String(href), encoding: 'binary' }))
			.then(({ status, headers, body }) => {
				expect(status).to.equal(200);
				expect(headers['content-disposition']).to.include('attachment').and.include(fileName);
				cy.fixture(`files/${fileName}`, 'binary').should('equal', body);
			});
	}

	listItemRemoveLink(index = 1) {
		return cy.getByData(`remove-list-item-${index}`);
	}

	listItemChangeLink(index = 1) {
		return cy.getByData(`change-list-item-${index}`);
	}

	get errorSummary() {
		return cy.get('.govuk-error-summary');
	}

	get fieldErrors() {
		return cy.get('.govuk-error-message');
	}

	verifyHeading(text: string) {
		this.pageHeading.should('be.visible').and('contain.text', text);
	}

	verifyNotificationBanner(message: string) {
		this.notificationBanner.should('be.visible').and('contain.text', message);
	}

	verifyVirusScanInProgressBanner() {
		this.virusScanInProgressBanner
			.should('be.visible')
			.and('contain.text', 'Virus scan in progress')
			.and('contain.text', 'Refresh the page to see if the scan has finished');
	}

	verifyVirusDetectedBanner(fileName: string) {
		this.virusDetectedBanner
			.should('be.visible')
			.and('contain.text', `${fileName} contains a virus. Remove the file and upload a different version.`);
	}

	verifyNotificationBannerAbsent(message: string) {
		this.mainContent.should('not.contain.text', message);
	}

	verifyNotificationBannerLink(text: string, href: string) {
		this.notificationBanner.contains('a', text).should('be.visible').and('have.attr', 'href', href);
	}

	verifyBackLink(href?: string | RegExp) {
		const backLink = this.backLink.should('be.visible');

		if (href) {
			const assertion = typeof href === 'string' ? 'eq' : 'match';

			backLink.should('have.attr', 'href').and(assertion, href);
		}
	}

	verifyMainContains(...expectedText: string[]) {
		const mainContent = this.mainContent.should('be.visible');

		expectedText.forEach((text) => {
			mainContent.should('contain.text', text);
		});
	}

	saveAndContinue() {
		this.saveAndContinueButton.should('be.visible').click();
	}

	goBack() {
		this.backLink.should('be.visible').click();
	}

	cancelChanges() {
		this.cancelButton
			.should('be.visible')
			.and('match', 'a.govuk-link[href]')
			.and('not.have.attr', 'href', '')
			.and('not.have.class', 'govuk-button')
			.click();
	}

	addListItem() {
		this.addListItemButton.should('be.visible').click();
	}

	removeListItem(index = 1) {
		this.listItemRemoveLink(index).should('be.visible').click();
	}

	changeListItem(index = 1) {
		this.listItemChangeLink(index).should('be.visible').click();
	}

	verifySaveAndContinueVisible() {
		this.saveAndContinueButton.should('be.visible');
	}

	verifySummaryContains(...expectedText: string[]) {
		const manageListSummary = this.manageListSummary.should('be.visible');

		expectedText.forEach((text) => {
			manageListSummary.should('contain.text', text);
		});
	}

	verifySummaryDoesNotContain(...expectedText: string[]) {
		const manageListSummary = this.manageListSummary.should('be.visible');

		expectedText.forEach((text) => {
			manageListSummary.should('not.contain.text', text);
		});
	}

	verifyRemoveListItemHidden(index = 1) {
		this.listItemRemoveLink(index).should('not.exist');
	}

	verifyErrorSummaryContains(message: string) {
		this.errorSummary.should('be.visible').and('contain.text', message);
	}

	verifyFieldErrorContains(message: string) {
		this.fieldErrors.should('be.visible').and('contain.text', message);
	}

	verifyValidationError(message: string) {
		this.verifyErrorSummaryContains(message);
		this.verifyFieldErrorContains(message);
	}

	verifyValidationErrors(...messages: string[]) {
		messages.forEach((message) => {
			this.verifyValidationError(message);
		});
	}

	verifyErrorTitle() {
		cy.title().should('contain', 'Error:');
	}

	submitAndVerifyValidationErrors(...messages: string[]) {
		this.saveAndContinue();
		this.verifyValidationErrors(...messages);
		this.verifyErrorTitle();
	}

	visitAndSubmitForValidation(...messages: string[]) {
		this.visit();
		this.verifyLoaded();
		this.submitAndVerifyValidationErrors(...messages);
	}

	get errorSummaryList() {
		return cy.get('.govuk-error-summary__list');
	}

	verifyErrorSummary(title: string, linkText: string) {
		this.errorSummary.should('be.visible').and('contain.text', title);
		this.errorSummaryList.should('contain.text', linkText);
	}

	serviceNavigationLink(item: string) {
		return this.serviceNavigation
			.find('a')
			.filter((_, link) => link.textContent?.trim() === item)
			.first();
	}

	verifyServiceNavigation(...links: string[]) {
		links.forEach((link) => {
			this.serviceNavigationLink(link).should('be.visible');
		});
	}

	openServiceNavigationItem(item: string) {
		this.serviceNavigationLink(item).should('be.visible').click();
	}

	verifyCaption(reference: string) {
		this.pageHeading.find('.govuk-caption-xl').should('be.visible').and('contain.text', reference);
	}

	verifySubHeading(text: string) {
		cy.contains('h2', text).should('be.visible');
	}

	verifyPageNotFound(attemptedUrl?: string) {
		this.verifyMainContains(
			'Page not found',
			'If you typed the web address, check it is correct.',
			'If you pasted the web address, check you copied the entire address.'
		);
		if (attemptedUrl) {
			cy.url().should('contain', attemptedUrl);
		}
	}

	verifyCaptionL(text: string) {
		cy.get('.govuk-caption-l').should('be.visible').and('contain.text', text);
	}

	verifyTableHeaders(table: Cypress.Chainable, headers: string[]) {
		table.within(() => {
			headers.forEach((header) => {
				cy.contains('th', header).should('be.visible');
			});
		});
	}

	verifyTableRows(table: Cypress.Chainable, rows: string[][]) {
		table.within(() => {
			rows.forEach(([key, ...values]) => {
				const row = cy.contains('tr', key);
				row.should('be.visible');
				values.forEach((value) => row.should('contain.text', value));
			});
		});
	}

	get pagination() {
		return cy.get('.govuk-pagination');
	}

	get nextPageLink() {
		return this.pagination.find('.govuk-pagination__next a');
	}

	get previousPageLink() {
		return this.pagination.find('.govuk-pagination__prev a');
	}

	openNextPage() {
		this.nextPageLink.should('be.visible').and('contain.text', 'Next').click();
	}

	openPreviousPage() {
		this.previousPageLink.should('be.visible').and('contain.text', 'Previous').click();
	}

	verifyNoPreviousPageLink() {
		this.pagination.find('.govuk-pagination__prev').should('not.exist');
	}

	verifyCurrentPage(page: number) {
		this.verifySearch(`?page=${page}`);
		this.pagination.find('[aria-current="page"]').should('contain.text', String(page));
	}
}
