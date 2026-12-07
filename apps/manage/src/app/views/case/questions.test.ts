import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import type { Request } from 'express';
import type { ManageService } from '#service';
import { getQuestions, questions } from './questions.ts';
import { validationResult } from 'express-validator';
import {
	buildSave,
	JourneyResponse,
	validate as validateMiddleware,
	validationErrorHandler
} from '@planning-inspectorate/dynamic-forms';
import { createExaminationJourney } from './journey.ts';
import { COMMON_CONSTS } from '../../classes/common-consts.ts';
import { DUPLICATE_EXAMINATION_INSPECTOR_ERROR } from '../../classes/case-field-mappings.ts';
import { configureNunjucks } from '../../nunjucks.ts';

async function validate(key: string, body: Record<string, unknown>) {
	const question = questions[key];
	const req = { body };
	for (const validator of question.validators) {
		const chains = [validator.validate(question)].flat();
		for (const chain of chains) await chain.run(req);
	}
	return validationResult(req).mapped();
}

describe('Overview planning authority label', () => {
	for (const [lpaCount, title] of [
		[1, 'Planning authority'],
		[2, 'Planning authorities']
	] as const) {
		it(`uses ${title} for ${lpaCount} linked authorities`, async (t) => {
			const originalTitle = questions.checkLpas.title;
			const originalOptions = questions.lpa.options;
			t.after(() => {
				questions.checkLpas.title = originalTitle;
				questions.lpa.options = originalOptions;
			});
			const service = {
				authDisabled: true,
				db: { case: { findUnique: async () => ({ _count: { lpas: lpaCount } }) } }
			} as unknown as ManageService;
			const req = { params: { reference: 'PLAN-123456' } } as unknown as Request;

			const result = await getQuestions(service, req);

			assert.equal(result.checkLpas.title, title);
		});
	}
});

describe('Gateway 2 workshop question summaries', () => {
	function formatWorkshopDate(workshopDate: string, workshopEndTime: string | null = null) {
		const question = questions['gateway2WorkshopDateAndTime-1'];
		const journey = {
			caseReference: 'PLAN-123456',
			getCurrentQuestionUrl: () => '/change',
			response: {
				answers: {
					workshops: [
						{
							createdDate: new Date('2026-01-01T00:00:00.000Z'),
							workshopDate,
							workshopTime: '09:30',
							workshopEndTime
						}
					]
				}
			}
		};

		const rows = question.formatAnswerForSummary('workshop', journey);
		return rows;
	}

	it('formats a saved workshop date without swapping the day and month', () => {
		const rows = formatWorkshopDate('7/10/2026');

		assert.equal(rows[0].value, '7 October 2026');
		assert.equal(rows[1].key, 'Workshop start time');
		assert.equal(rows[1].value, '09:30');
		assert.equal(rows.length, 2);
	});

	it('labels the optional end time separately from the start time', () => {
		const rows = formatWorkshopDate('7/10/2026', '16:00');

		assert.equal(rows[1].key, 'Workshop start time');
		assert.equal(rows[2].key, 'Workshop end time');
		assert.equal(rows[2].value, '16:00');
	});

	it('formats a workshop date loaded from the database', () => {
		const rows = formatWorkshopDate('2026-12-12T00:00:00.000Z');

		assert.equal(rows[0].value, '12 December 2026');
	});
});

describe('Examination hearing questions', () => {
	it('uses hearing-specific labels and buttons without changing other questions', () => {
		assert.equal(questions['examinationHearingLocationType-1'].title, 'Is the hearing in-person, hybrid or remote?');
		assert.equal(questions['examinationHearingLocationKnown-1'].title, 'Do you know the venue address?');
		assert.equal(questions['examinationHearingVenueAddress-1'].title, 'Venue address');
		assert.equal(questions['examinationHearingRemoteMeetingLinkKnown-1'].title, 'Do you have a remote meeting link?');
		assert.equal(questions['examinationHearingRemoteMeetingLink-1'].title, 'Remote meeting link');
		assert.equal(questions['examinationHearingDateAndTime-1'].continueButtonText, 'Continue');
		assert.equal(questions['examinationHearingExpectedDays-2'].continueButtonText, 'Continue');
		assert.equal(questions.qaDate.continueButtonText, 'Save and continue');
	});

	for (const [hour, minute, valid] of [
		['00', '00', true],
		['23', '59', true],
		['9', '5', true],
		['24', '00', false],
		['25', '70', false],
		['12', '60', false],
		['-1', '30', false],
		['1.5', '30', false],
		['abc', '30', false],
		['', '', false],
		[undefined, '30', false],
		['12', undefined, false],
		['', '30', false],
		['12', '', false]
	] as const) {
		it(`${valid ? 'accepts' : 'rejects'} the hearing time ${hour}:${minute}`, async () => {
			const errors = await validate('examinationHearingDateAndTime-2', {
				'hearingDate-2_day': '7',
				'hearingDate-2_month': '11',
				'hearingDate-2_year': '2026',
				'hearingTime-2_hour': hour,
				'hearingTime-2_minute': minute
			});
			assert.deepEqual(Object.keys(errors), valid ? [] : ['hearingTime-2_hour']);
			if (!valid) assert.equal(errors['hearingTime-2_hour'].msg, 'Enter a valid time');
		});
	}

	for (const [answer, days, valid] of [
		['yes', '3', true],
		['yes', '12', true],
		['yes', ' 4 ', true],
		['yes', '', false],
		['yes', '   ', false],
		['yes', undefined, false],
		['yes', 'abc', false],
		['yes', '3 days', false],
		['yes', '2.5', false],
		['yes', '-1', false],
		['yes', '1e3', false],
		['no', '', true],
		['no', 'abc', true],
		['', '', false]
	] as const) {
		it(`${valid ? 'accepts' : 'rejects'} expected days ${JSON.stringify({ answer, days })}`, async () => {
			const errors = await validate('examinationHearingExpectedDays-2', {
				'hearingExpectedDaysKnown-2': answer,
				'hearingExpectedDaysKnown-2_hearingExpectedDays': days
			});
			assert.equal(Object.keys(errors).length === 0, valid);
			if (answer === 'yes' && !valid) {
				assert.equal(errors['hearingExpectedDaysKnown-2'].msg, 'Expected number of days must be a whole number');
			}
		});
	}

	it('asks for the expected days in a narrow numeric box with a Days suffix', () => {
		for (const hearingId of [1, 2]) {
			const yesOption = questions[`examinationHearingExpectedDays-${hearingId}`].options.find(
				(option: { value: string }) => option.value === 'yes'
			);
			assert.deepEqual(yesOption.conditional, {
				label: 'Number of days',
				type: 'bold-number',
				suffix: 'Days',
				fieldName: 'hearingExpectedDays'
			});
		}
	});

	function hearingJourney(hearing: Record<string, unknown>) {
		return {
			getCurrentQuestionUrl: () => '/change',
			response: {
				answers: {
					hearings: [{ createdDate: new Date('2026-01-01'), ...hearing }]
				}
			}
		};
	}

	for (const [known, expected] of [
		['yes', 'Yes'],
		['no', 'No']
	] as const) {
		it(`shows the expected-days answer "${known}" as "${expected}" on check your answers`, () => {
			const rows = questions['examinationHearingExpectedDays-1'].formatAnswerForSummary(
				'hearing',
				hearingJourney({ hearingExpectedDaysKnown: known, hearingExpectedDays: known === 'yes' ? '3' : null })
			);
			assert.equal(rows[0].value, expected);
			if (known === 'yes') {
				assert.deepEqual(
					rows.map(({ key, value }) => ({ key, value })),
					[
						{ key: 'Do you know the expected number of days?', value: 'Yes' },
						{ key: 'Estimated number of days', value: '3' }
					]
				);
			} else {
				assert.equal(rows.length, 1);
			}
		});
	}

	for (const [locationType, expected] of [
		['in-person', 'In-person'],
		['hybrid', 'Hybrid'],
		['remote', 'Remote']
	] as const) {
		it(`shows the hearing location type "${locationType}" as "${expected}" on check your answers`, () => {
			const rows = questions['examinationHearingLocationType-1'].formatAnswerForSummary(
				'hearing',
				hearingJourney({ hearingLocationType: locationType })
			);
			assert.deepEqual(
				rows.map(({ key, value }) => ({ key, value })),
				[{ key: 'Is the hearing in-person, hybrid or remote?', value: expected }]
			);
		});
	}

	it('falls back to the saved value when it does not match an option', () => {
		const journey = hearingJourney({ hearingExpectedDaysKnown: 'unknown', hearingLocationType: 'outdoors' });
		assert.equal(
			questions['examinationHearingExpectedDays-1'].formatAnswerForSummary('hearing', journey)[0].value,
			'unknown'
		);
		assert.equal(
			questions['examinationHearingLocationType-1'].formatAnswerForSummary('hearing', journey)[0].value,
			'outdoors'
		);
	});

	it('formats hearing date, time and expected-days summary labels', () => {
		const journey = {
			getCurrentQuestionUrl: () => '/change',
			response: {
				answers: {
					hearings: [
						{
							createdDate: new Date('2026-01-01'),
							hearingDate: '7/11/2026',
							hearingTime: '10:30',
							hearingExpectedDaysKnown: 'yes',
							hearingExpectedDays: '3'
						}
					]
				}
			}
		};
		const dateRows = questions['examinationHearingDateAndTime-1'].formatAnswerForSummary('hearing', journey);
		assert.deepEqual(
			dateRows.map(({ key, value }) => ({ key, value })),
			[
				{ key: 'Hearing date', value: '7 November 2026' },
				{ key: 'Hearing time', value: '10:30' }
			]
		);
		const daysRows = questions['examinationHearingExpectedDays-1'].formatAnswerForSummary('hearing', journey);
		assert.equal(daysRows[0].key, 'Do you know the expected number of days?');
	});
});

describe('Examination pause questions', () => {
	it('asks for a pause start date when empty for a later pause', async () => {
		const errors = await validate('examinationPauseStartDate-3', {
			'planPauseDate-3_day': '',
			'planPauseDate-3_month': '',
			'planPauseDate-3_year': ''
		});
		assert.equal(errors['planPauseDate-3_day'].msg, 'Please enter an input for the pause start date');
	});

	it('asks for a restart date when empty', async () => {
		const errors = await validate('examinationPauseEndDate-1', {
			'planPauseEndDate-1_day': '',
			'planPauseEndDate-1_month': '',
			'planPauseEndDate-1_year': ''
		});
		assert.equal(errors['planPauseEndDate-1_day'].msg, 'Please enter an input for the restart date');
	});

	it('asks for pause details when empty', async () => {
		const errors = await validate('examinationPauseDetail-1', { 'planPauseStartDetails-1': '' });
		assert.equal(errors['planPauseStartDetails-1'].msg, 'Please add any details about the pause');
	});

	it('asks for restart details when empty', async () => {
		const errors = await validate('examinationRestartDetail-1', { 'planPauseEndDetails-1': '' });
		assert.equal(errors['planPauseEndDetails-1'].msg, 'Please add any details about the restart');
	});

	for (const pauseId of [1, 2]) {
		it(`uses Save and continue for dates and Submit for details for pause ${pauseId}`, () => {
			assert.equal(questions[`examinationPauseStartDate-${pauseId}`].continueButtonText, 'Save and continue');
			assert.equal(questions[`examinationPauseEndDate-${pauseId}`].continueButtonText, 'Save and continue');
			assert.equal(questions[`examinationPauseDetail-${pauseId}`].continueButtonText, 'Submit');
			assert.equal(questions[`examinationRestartDetail-${pauseId}`].continueButtonText, 'Submit');
		});
	}

	for (const [key, field, message] of [
		[
			'examinationPauseDetail-1',
			'planPauseStartDetails-1',
			'Please ensure the pause details contains up to 1000 characters'
		],
		[
			'examinationRestartDetail-2',
			'planPauseEndDetails-2',
			'Please ensure the pause restart details contains up to 1000 characters'
		]
	]) {
		it(`accepts 1000 characters and reports the correct limit for ${key}`, async () => {
			assert.deepEqual(await validate(key, { [field]: 'x'.repeat(1000) }), {});
			const errors = await validate(key, { [field]: 'x'.repeat(1001) });
			assert.equal(errors[field].msg, message);
		});
	}
});

describe('Delete case reason question', () => {
	async function validateDeleteReason(deleteCaseWhy: unknown) {
		const question = questions.deleteCaseWhy;
		const request = { body: { deleteCaseWhy } };
		for (const validator of question.validators) {
			const chains = [validator.validate(question)].flat();
			for (const chain of chains) await chain.run(request);
		}
		return validationResult(request).mapped();
	}

	it('is served from the delete case reason URL', () => {
		const question = questions.deleteCaseWhy;

		assert.equal(question.url, 'delete-case-reason');
		assert.equal(question.fieldName, 'deleteCaseWhy');
		assert.equal(question.title, 'Reason for deletion');
		assert.equal(question.question, 'Why are you deleting this case?');
		assert.deepEqual(question.viewData, { continueButtonText: 'Continue' });
	});

	for (const deleteCaseWhy of ['', undefined]) {
		it(`rejects a missing reason (${JSON.stringify(deleteCaseWhy)})`, async () => {
			const errors = await validateDeleteReason(deleteCaseWhy);

			assert.equal(errors.deleteCaseWhy.msg, 'Enter a reason for deleting this case');
		});
	}

	it('accepts a reason', async () => {
		const errors = await validateDeleteReason('Created in error');

		assert.deepEqual(Object.keys(errors), []);
	});
});

describe('Examining inspector questions', () => {
	const inspectorKeys = ['examiningInspector1', 'examiningInspector2', 'examiningInspector3'] as const;

	/** Runs a question's validators the way dynamic-forms does, stopping at the first validator that fails */
	async function validateWithAnswers(key: string, body: Record<string, unknown>, answers: Record<string, unknown>) {
		const question = questions[key];
		const req = { body, res: { locals: { journeyResponse: { answers } } } };
		for (const validator of question.validators) {
			const chains = [validator.validate(question)].flat();
			for (const chain of chains) await chain.run(req);
			if (!validationResult(req).isEmpty()) break;
		}
		return validationResult(req).mapped();
	}

	for (const key of inspectorKeys) {
		const otherKey = inspectorKeys.find((other) => other !== key)!;

		it(`rejects an inspector already assigned in another slot for ${key}, against that field`, async () => {
			const errors = await validateWithAnswers(key, { [key]: 'inspector-1' }, { [otherKey]: 'inspector-1' });

			assert.deepEqual(Object.keys(errors), [key]);
			assert.equal(errors[key].msg, DUPLICATE_EXAMINATION_INSPECTOR_ERROR);
		});

		it(`accepts an inspector who is not assigned elsewhere for ${key}`, async () => {
			const errors = await validateWithAnswers(key, { [key]: 'inspector-2' }, { [otherKey]: 'inspector-1' });

			assert.deepEqual(errors, {});
		});

		it(`accepts re-saving the inspector already held in ${key}`, async () => {
			const errors = await validateWithAnswers(key, { [key]: 'inspector-1' }, { [key]: 'inspector-1' });

			assert.deepEqual(errors, {});
		});

		it(`still asks for an inspector when ${key} is empty`, async () => {
			const errors = await validateWithAnswers(key, { [key]: '' }, { [otherKey]: '' });

			assert.equal(errors[key].msg, `Input Examining Inspector ${key.at(-1)}`);
		});
	}

	it('shows the duplicate inspector error inline with the select and links to it from the error summary', async () => {
		const answers = { examiningInspector1: 'inspector-1' };
		const journeyRequest = {
			baseUrl: '/case/LP-TEST-001',
			params: { reference: 'LP-TEST-001' },
			query: {},
			session: {}
		} as unknown as Request;
		const journey = createExaminationJourney(
			journeyRequest,
			new JourneyResponse(COMMON_CONSTS.EXAMINATION_JOURNEY_ID, '', answers),
			questions
		);
		const rendered: { view?: string; viewModel?: Record<string, any> } = {};
		const res = {
			locals: { journey, journeyResponse: journey.response },
			render: (view: string, viewModel: Record<string, any>) => Object.assign(rendered, { view, viewModel }),
			redirect: () => assert.fail('should not redirect when the inspector is a duplicate')
		};
		const req = {
			params: { reference: 'LP-TEST-001', section: 'inspectors', question: questions.examiningInspector2.url },
			body: { examiningInspector2: ' inspector-1 ' },
			res
		} as unknown as Request;
		req.res = res as any;
		const saveData = mock.fn(async () => {});
		const next = () => {};

		// The middleware the save route runs: validate -> validationErrorHandler -> buildSave
		await validateMiddleware(req, res as any, next);
		validationErrorHandler(req, res as any, next);
		await buildSave(saveData)(req, res as any, next);

		assert.equal(saveData.mock.callCount(), 0);
		assert.equal(rendered.view, 'components/select/index');
		assert.equal(rendered.viewModel?.errors.examiningInspector2.msg, DUPLICATE_EXAMINATION_INSPECTOR_ERROR);
		assert.deepEqual(rendered.viewModel?.errorSummary, [
			{ text: DUPLICATE_EXAMINATION_INSPECTOR_ERROR, href: '#examiningInspector2' }
		]);

		const html = configureNunjucks().render(`${rendered.view}.njk`, {
			...rendered.viewModel,
			config: { headerTitle: 'Manage', footerLinks: [] }
		});
		const inlineError = html.match(/<p id="examiningInspector2-error" class="govuk-error-message">([\s\S]*?)<\/p>/);
		assert.ok(inlineError, 'expected an inline govuk error message for examiningInspector2');
		assert.ok(inlineError[1].includes(DUPLICATE_EXAMINATION_INSPECTOR_ERROR));
		const select = html.match(/<select\b[^>]*id="examiningInspector2"[^>]*>/)?.[0];
		assert.ok(select, 'expected the examiningInspector2 select');
		assert.match(select, /govuk-select--error/);
		assert.match(select, /aria-describedby="examiningInspector2-error"/);
		assert.match(html, /href="#examiningInspector2"/);
	});
});
