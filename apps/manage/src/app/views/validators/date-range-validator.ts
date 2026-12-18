import BaseValidator from '@planning-inspectorate/dynamic-forms/src/validator/base-validator.js';
import { body } from 'express-validator';
import { formatInTimeZone } from 'date-fns-tz';

const DEFAULT_MIN_YEAR = 2000;
/** Saved dates are stored as midnight UK time, so they must be read back in UK time, not server time. */
const UK_TIME_ZONE = 'Europe/London';

export interface DateRangeValidatorOptions {
	startField: string;
	endField: string;
	messages: {
		start: string;
		end: string;
		/** Shown when the submitted date is before 1 January of `minYear`. */
		min?: string;
	};
	allowSameDay?: boolean;
	/** Earliest allowed year. Dates before 1 January of this year are rejected. Defaults to 2000. */
	minYear?: number;
}

export default class DateRangeValidator extends BaseValidator {
	opts: DateRangeValidatorOptions;

	constructor(opts: DateRangeValidatorOptions) {
		super();
		this.opts = opts;
	}

	/**
	 * Validates that a submitted date range field is not before the minimum date (1 January 2000 by default)
	 * and is in the expected order relative to its paired start or end field.
	 *
	 * @param questionObj Object containing the field name to validate.
	 * @return An express-validator validation chain for the submitted day field.
	 */
	validate(questionObj: { fieldName: string }) {
		const fieldName = questionObj.fieldName;
		const { base, suffix } = splitRepeatSuffix(fieldName);

		const isStart = base === this.opts.startField;
		if (!isStart && base !== this.opts.endField) {
			throw new Error(`DateRangeValidator attached to unexpected field '${fieldName}'`);
		}
		const otherField = `${isStart ? this.opts.endField : this.opts.startField}${suffix}`;

		const minYear = this.opts.minYear ?? DEFAULT_MIN_YEAR;
		const minDayKey = minYear * 10000 + 101; // 1 January of minYear, as YYYYMMDD
		const minMessage = this.opts.messages.min ?? `Date must be the same as or after 1 January ${minYear}`;

		return body(`${fieldName}_day`).custom((_value, { req }) => {
			const submitted = dayKeyFromBody(req.body ?? {}, fieldName);
			if (submitted === undefined) return true;

			if (submitted < minDayKey) {
				throw new Error(minMessage);
			}

			const saved = dayKeyFromAnswer(req?.res?.locals?.journeyResponse?.answers?.[otherField]);
			if (saved === undefined) return true;

			const start = isStart ? submitted : saved;
			const end = isStart ? saved : submitted;
			const inOrder = this.opts.allowSameDay === false ? end > start : end >= start;

			if (!inOrder) {
				throw new Error(isStart ? this.opts.messages.start : this.opts.messages.end);
			}
			return true;
		});
	}
}

/**
 * Splits a field name into its base portion and a trailing repeat suffix.
 *
 * @param fieldName - The field name to inspect for a trailing repeat suffix in the form `-number`.
 * @return An object containing the base field name and the extracted suffix, or an empty suffix when none is present.
 */
function splitRepeatSuffix(fieldName: string): { base: string; suffix: string } {
	const match = /^(.*?)(-\d+)$/.exec(fieldName);
	return match ? { base: match[1], suffix: match[2] } : { base: fieldName, suffix: '' };
}

/**
 * Creates a numeric day key from day, month, and year values in a request body.
 *
 * Reads values from properties named using the provided field name prefix:
 * `${fieldName}_day`, `${fieldName}_month`, and `${fieldName}_year`.
 * Returns `undefined` when any value is not an integer or when day, month,
 * or year is less than 1.
 *
 * @param body Object containing the day, month, and year values.
 * @param fieldName Prefix used to locate the date component fields.
 * @return A numeric day key in `YYYYMMDD` format, or `undefined` if the date components are invalid.
 */
function dayKeyFromBody(body: Record<string, unknown>, fieldName: string): number | undefined {
	const day = Number(body[`${fieldName}_day`]);
	const month = Number(body[`${fieldName}_month`]);
	const year = Number(body[`${fieldName}_year`]);
	if (!Number.isInteger(day) || !Number.isInteger(month) || !Number.isInteger(year)) {
		return undefined;
	}
	if (day < 1 || month < 1 || year < 1) {
		return undefined;
	}
	return year * 10000 + month * 100 + day;
}

/**
 * Converts an answer value to a numeric day key in YYYYMMDD format, using the UK calendar day.
 * Reading it in server time would put dates saved during British Summer Time on the previous day
 * on a server running in UTC.
 *
 * @param value - The value to convert, expected to be a Date or a value that can be parsed as a date.
 * @return The numeric day key, or undefined when the value is empty or cannot be parsed as a valid date.
 */
function dayKeyFromAnswer(value: unknown): number | undefined {
	if (value === null || value === undefined || value === '') return undefined;
	const date = value instanceof Date ? value : new Date(String(value));
	if (isNaN(date.getTime())) return undefined;
	return Number(formatInTimeZone(date, UK_TIME_ZONE, 'yyyyMMdd'));
}
