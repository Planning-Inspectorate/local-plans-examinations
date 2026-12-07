import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Question } from '@planning-inspectorate/dynamic-forms';
import { validationResult } from 'express-validator';
import { WebsiteUrlValidator } from './website-url-validator.ts';

const question = { fieldName: 'examinationWebsiteUrl' } as Question;

async function validate(value: string) {
	const request = { body: { examinationWebsiteUrl: value } };
	await new WebsiteUrlValidator().validate(question).run(request);
	return { request, result: validationResult(request) };
}

describe('WebsiteUrlValidator', () => {
	it('marks the examination website as required for journey completion', () => {
		assert.equal(new WebsiteUrlValidator().isRequired(), true);
	});

	for (const websiteUrl of [
		'https://www.example.gov.uk',
		'http://example.com',
		'www.example.com',
		'https://example.com/examination-library?document=1#documents'
	]) {
		it(`accepts ${websiteUrl}`, async () => {
			const { result } = await validate(websiteUrl);

			assert.equal(result.isEmpty(), true);
		});
	}

	for (const websiteUrl of [
		'',
		'example.com',
		'https://',
		'https://not a website.com',
		'https://invalid-domain',
		'ftp://example.com',
		'javascript:alert(1)',
		'https://user:password@example.com'
	]) {
		it(`rejects ${websiteUrl || 'an empty value'}`, async () => {
			const { result } = await validate(websiteUrl);

			assert.equal(result.isEmpty(), false);
			assert.equal(result.array()[0].msg, 'Enter a valid link to your examination website');
		});
	}

	it('trims surrounding whitespace before validation and persistence', async () => {
		const { request, result } = await validate('  www.example.gov.uk/examination  ');

		assert.equal(result.isEmpty(), true);
		assert.equal(request.body.examinationWebsiteUrl, 'www.example.gov.uk/examination');
	});
});

describe('WebsiteUrlValidator with required: false', () => {
	const errorMessage = 'Enter a valid link to your digital supporting material';
	const optionalQuestion = { fieldName: 'digitalSupportingMaterialLink' } as Question;

	async function validateOptional(value: unknown) {
		const request = { body: { digitalSupportingMaterialLink: value } };
		await new WebsiteUrlValidator(errorMessage, { required: false }).validate(optionalQuestion).run(request);
		return { request, result: validationResult(request) };
	}

	it('is not required for journey completion', () => {
		assert.equal(new WebsiteUrlValidator(errorMessage, { required: false }).isRequired(), false);
	});

	it('stays required when the option is not passed', () => {
		assert.equal(new WebsiteUrlValidator(errorMessage).isRequired(), true);
		assert.equal(new WebsiteUrlValidator(errorMessage, {}).isRequired(), true);
	});

	for (const value of ['', undefined]) {
		it(`accepts ${value === '' ? 'an empty value' : 'a missing value'}`, async () => {
			const { result } = await validateOptional(value);

			assert.equal(result.isEmpty(), true);
		});
	}

	for (const websiteUrl of ['https://www.example.gov.uk/local-plan', 'www.example.com']) {
		it(`accepts ${websiteUrl}`, async () => {
			const { result } = await validateOptional(websiteUrl);

			assert.equal(result.isEmpty(), true);
		});
	}

	for (const websiteUrl of ['httpp://aasdad.com', 'example.com', 'javascript:alert(1)', 'ftp://example.com']) {
		it(`rejects ${websiteUrl} with the custom message`, async () => {
			const { result } = await validateOptional(websiteUrl);

			assert.equal(result.isEmpty(), false);
			assert.equal(result.array()[0].msg, errorMessage);
		});
	}

	it('trims surrounding whitespace from a provided link', async () => {
		const { request, result } = await validateOptional('  www.example.gov.uk/local-plan  ');

		assert.equal(result.isEmpty(), true);
		assert.equal(request.body.digitalSupportingMaterialLink, 'www.example.gov.uk/local-plan');
	});
});
