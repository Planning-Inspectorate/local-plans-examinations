import { BasePage } from '../../base-page.ts';

export class PortalLoginOtpPage extends BasePage {
	constructor() {
		super('/login/enter-code');
	}

	get otpInput() {
		return cy.getByData('otp');
	}

	get hintText() {
		return cy.getByData('otp-hint');
	}

	get requestNewCodeLink() {
		return cy.getByData('request-new-code');
	}

	enterOtp(code: string) {
		this.otpInput.clear().type(code);
	}

	verifyRequestNewCodeLink() {
		this.requestNewCodeLink.should('be.visible').and('have.attr', 'href', '/login/request-new-code');
	}

	clickRequestNewCode() {
		this.requestNewCodeLink.click();
	}

	get contactUsLink() {
		return cy.getByData('contact-us');
	}

	verifyHintText(text: string) {
		this.hintText.should('be.visible').and('contain.text', text);
	}

	verifyContent() {
		this.verifyHeading('Enter your security code');
		this.verifyHintText(
			`If we recognise your email address, we'll send you a code. It may take a few minutes to arrive.`
		);
		this.verifySaveAndContinueVisible();
		this.verifyMainContains(
			'If you do not receive the email:',
			'Check the email address is correct.',
			'Check your spam or junk folder.',
			'If everything looks correct but you still have not received the email, you can request a new code.',
			`If you're still having problems, contact us.`
		);
		this.verifyRequestNewCodeLink();
		this.contactUsLink.should('be.visible').and('have.attr', 'href', '/contact');
	}
}

export const portalLoginOtpPage = new PortalLoginOtpPage();
