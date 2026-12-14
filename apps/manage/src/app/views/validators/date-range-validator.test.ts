import { describe, it } from 'node:test';
import assert from 'node:assert';
import { validationResult } from 'express-validator';
import DateRangeValidator, { type DateRangeValidatorOptions } from './date-range-validator.ts';

const START_MESSAGE = 'The pause start date must be on or before the restart date';
const END_MESSAGE = 'The restart date must be on or after the pause start date';

function createValidator(overrides: Partial<DateRangeValidatorOptions> = {}) {
	return new DateRangeValidator({
		startField: 'planPauseDate',
		endField: 'planPauseEndDate',
		messages: { start: START_MESSAGE, end: END_MESSAGE },
		...overrides
	});
}

/** Date input body fields, as the dynamic-forms date component submits them */
function dateBody(fieldName: string, day: number | string, month: number | string, year: number | string) {
	return {
		[`${fieldName}_day`]: String(day),
		[`${fieldName}_month`]: String(month),
		[`${fieldName}_year`]: String(year)
	};
}

async function runValidator(
	validator: DateRangeValidator,
	fieldName: string,
	body: Record<string, unknown>,
	answers?: Record<string, unknown>
) {
	const req: Record<string, unknown> = { body };
	if (answers) {
		req.res = { locals: { journeyResponse: { answers } } };
	}
	await validator.validate({ fieldName }).run(req);
	return validationResult(req).mapped();
}

describe('DateRangeValidator', () => {
	describe('minimum date', () => {
		for (const field of ['planPauseDate-1', 'planPauseEndDate-1']) {
			it(`rejects ${field} before 1 January 2000 without a paired answer`, async () => {
				const errors = await runValidator(createValidator(), field, dateBody(field, 31, 12, 1999));

				assert.equal(errors[`${field}_day`]?.msg, 'Date must be the same as or after 1 January 2000');
			});

			it(`accepts ${field} on 1 January 2000`, async () => {
				const errors = await runValidator(createValidator(), field, dateBody(field, 1, 1, 2000));

				assert.deepEqual(errors, {});
			});
		}
	});

	describe('on the end date question', () => {
		it('rejects an end date before the saved start date', async () => {
			const errors = await runValidator(
				createValidator(),
				'planPauseEndDate-1',
				dateBody('planPauseEndDate-1', 1, 2, 2026),
				{
					'planPauseDate-1': new Date(2026, 1, 10)
				}
			);
			assert.equal(errors['planPauseEndDate-1_day']?.msg, END_MESSAGE);
		});

		it('accepts an end date after the saved start date', async () => {
			const errors = await runValidator(
				createValidator(),
				'planPauseEndDate-1',
				dateBody('planPauseEndDate-1', 20, 2, 2026),
				{
					'planPauseDate-1': new Date(2026, 1, 10)
				}
			);
			assert.deepEqual(errors, {});
		});

		it('accepts an end date on the same day as the saved start date', async () => {
			const errors = await runValidator(
				createValidator(),
				'planPauseEndDate-1',
				dateBody('planPauseEndDate-1', 10, 2, 2026),
				{
					'planPauseDate-1': new Date(2026, 1, 10)
				}
			);
			assert.deepEqual(errors, {});
		});

		it('rejects an end date on the same day when allowSameDay is false', async () => {
			const validator = createValidator({ allowSameDay: false });
			const errors = await runValidator(validator, 'planPauseEndDate-1', dateBody('planPauseEndDate-1', 10, 2, 2026), {
				'planPauseDate-1': new Date(2026, 1, 10)
			});
			assert.equal(errors['planPauseEndDate-1_day']?.msg, END_MESSAGE);
		});

		it('compares by calendar day, ignoring the time on the saved start date', async () => {
			const errors = await runValidator(
				createValidator(),
				'planPauseEndDate-1',
				dateBody('planPauseEndDate-1', 10, 2, 2026),
				{
					'planPauseDate-1': new Date(2026, 1, 10, 23, 59)
				}
			);
			assert.deepEqual(errors, {});
		});

		it('accepts a saved start date stored as an ISO string', async () => {
			const errors = await runValidator(
				createValidator(),
				'planPauseEndDate-1',
				dateBody('planPauseEndDate-1', 1, 2, 2026),
				{
					'planPauseDate-1': '2026-02-10T12:00:00.000Z'
				}
			);
			assert.equal(errors['planPauseEndDate-1_day']?.msg, END_MESSAGE);
		});

		it('reads a saved date in UK time, so a British Summer Time date is not a day early', async () => {
			// 19 June 2026 at midnight UK time, as the date question saves it, is 18 June at 23:00 UTC
			const errors = await runValidator(
				createValidator(),
				'planPauseEndDate-1',
				dateBody('planPauseEndDate-1', 18, 6, 2026),
				{
					'planPauseDate-1': new Date('2026-06-18T23:00:00.000Z')
				}
			);
			assert.equal(errors['planPauseEndDate-1_day']?.msg, END_MESSAGE);
		});

		it('accepts a restart on the same UK day as a British Summer Time pause start', async () => {
			const errors = await runValidator(
				createValidator(),
				'planPauseEndDate-1',
				dateBody('planPauseEndDate-1', 19, 6, 2026),
				{
					'planPauseDate-1': new Date('2026-06-18T23:00:00.000Z')
				}
			);
			assert.deepEqual(errors, {});
		});
	});

	describe('on the start date question', () => {
		it('rejects a start date after the saved end date', async () => {
			const errors = await runValidator(
				createValidator(),
				'planPauseDate-2',
				dateBody('planPauseDate-2', 20, 3, 2026),
				{
					'planPauseEndDate-2': new Date(2026, 2, 1)
				}
			);
			assert.equal(errors['planPauseDate-2_day']?.msg, START_MESSAGE);
		});

		it('accepts a start date before the saved end date', async () => {
			const errors = await runValidator(createValidator(), 'planPauseDate-2', dateBody('planPauseDate-2', 1, 2, 2026), {
				'planPauseEndDate-2': new Date(2026, 2, 1)
			});
			assert.deepEqual(errors, {});
		});

		it('accepts a start date on the same day as the saved end date', async () => {
			const errors = await runValidator(createValidator(), 'planPauseDate-2', dateBody('planPauseDate-2', 1, 3, 2026), {
				'planPauseEndDate-2': new Date(2026, 2, 1)
			});
			assert.deepEqual(errors, {});
		});

		it('accepts any start date when no end date has been saved yet', async () => {
			const errors = await runValidator(createValidator(), 'planPauseDate-1', dateBody('planPauseDate-1', 5, 1, 2026), {
				'planPauseEndDate-1': null
			});
			assert.deepEqual(errors, {});
		});
	});

	describe('one instance shared by both questions', () => {
		it('checks the start date and the end date with the same instance', async () => {
			const validator = createValidator();
			const answers = { 'planPauseDate-1': new Date(2026, 1, 10), 'planPauseEndDate-1': new Date(2026, 1, 20) };

			const endErrors = await runValidator(
				validator,
				'planPauseEndDate-1',
				dateBody('planPauseEndDate-1', 5, 2, 2026),
				answers
			);
			assert.equal(endErrors['planPauseEndDate-1_day']?.msg, END_MESSAGE);

			const startErrors = await runValidator(
				validator,
				'planPauseDate-1',
				dateBody('planPauseDate-1', 25, 2, 2026),
				answers
			);
			assert.equal(startErrors['planPauseDate-1_day']?.msg, START_MESSAGE);
		});

		it('only compares dates from the same pause', async () => {
			// Pause 1 starts after pause 2 restarts, but pause 2's own dates are in order
			const errors = await runValidator(
				createValidator(),
				'planPauseEndDate-2',
				dateBody('planPauseEndDate-2', 1, 3, 2026),
				{
					'planPauseDate-1': new Date(2026, 5, 1),
					'planPauseDate-2': new Date(2026, 1, 1)
				}
			);
			assert.deepEqual(errors, {});
		});

		it('works on fields without a repeat suffix', async () => {
			const errors = await runValidator(
				createValidator(),
				'planPauseEndDate',
				dateBody('planPauseEndDate', 1, 2, 2026),
				{
					planPauseDate: new Date(2026, 1, 10)
				}
			);
			assert.equal(errors['planPauseEndDate_day']?.msg, END_MESSAGE);
		});
	});

	describe('leaves other cases to DateValidator', () => {
		it('adds no error when the submitted date is empty', async () => {
			const errors = await runValidator(
				createValidator(),
				'planPauseEndDate-1',
				dateBody('planPauseEndDate-1', '', '', ''),
				{
					'planPauseDate-1': new Date(2026, 1, 10)
				}
			);
			assert.deepEqual(errors, {});
		});

		it('adds no error when the submitted date is incomplete', async () => {
			const errors = await runValidator(
				createValidator(),
				'planPauseEndDate-1',
				dateBody('planPauseEndDate-1', 1, 2, ''),
				{
					'planPauseDate-1': new Date(2026, 1, 10)
				}
			);
			assert.deepEqual(errors, {});
		});

		it('adds no error when the submitted date is not a number', async () => {
			const errors = await runValidator(
				createValidator(),
				'planPauseEndDate-1',
				dateBody('planPauseEndDate-1', 'aa', 2, 2026),
				{
					'planPauseDate-1': new Date(2026, 1, 10)
				}
			);
			assert.deepEqual(errors, {});
		});

		it('adds no error when the saved date cannot be parsed', async () => {
			const errors = await runValidator(
				createValidator(),
				'planPauseEndDate-1',
				dateBody('planPauseEndDate-1', 1, 2, 2026),
				{
					'planPauseDate-1': 'not a date'
				}
			);
			assert.deepEqual(errors, {});
		});

		it('adds no error when there are no journey answers on the request', async () => {
			const errors = await runValidator(
				createValidator(),
				'planPauseEndDate-1',
				dateBody('planPauseEndDate-1', 1, 2, 2026)
			);
			assert.deepEqual(errors, {});
		});
	});

	it('throws when attached to a field that is neither the start nor the end date', () => {
		assert.throws(() => createValidator().validate({ fieldName: 'planPauseStartDetails-1' }), {
			message: "DateRangeValidator attached to unexpected field 'planPauseStartDetails-1'"
		});
	});
});
