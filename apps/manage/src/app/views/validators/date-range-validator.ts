import BaseValidator from '@planning-inspectorate/dynamic-forms/src/validator/base-validator.js';
import { body } from 'express-validator';

export interface DateRangeValidatorOptions {
	startField: string;
	endField: string;
	messages: {
		start: string;
		end: string;
	};
	allowSameDay?: boolean;
}

export default class DateRangeValidator extends BaseValidator {
	opts: DateRangeValidatorOptions;

	constructor(opts: DateRangeValidatorOptions) {
		super();
		this.opts = opts;
	}

	validate(questionObj: { fieldName: string }) {
		const fieldName = questionObj.fieldName;
		const { base, suffix } = splitRepeatSuffix(fieldName);

		const isStart = base === this.opts.startField;
		if (!isStart && base !== this.opts.endField) {
			throw new Error(`DateRangeValidator attached to unexpected field '${fieldName}'`);
		}
		const otherField = `${isStart ? this.opts.endField : this.opts.startField}${suffix}`;

		return body(`${fieldName}_day`).custom((_value, { req }) => {
			const submitted = dayKeyFromBody(req.body ?? {}, fieldName);
			if (submitted === undefined) return true;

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

function splitRepeatSuffix(fieldName: string): { base: string; suffix: string } {
	const match = /^(.*?)(-\d+)$/.exec(fieldName);
	return match ? { base: match[1], suffix: match[2] } : { base: fieldName, suffix: '' };
}

function dayKeyFromBody(body: Record<string, unknown>, fieldName: string): number | undefined {
	const day = Number(body[`${fieldName}_day`]);
	const month = Number(body[`${fieldName}_month`]);
	const year = Number(body[`${fieldName}_year`]);
	if (!Number.isInteger(day) || !Number.isInteger(month) || !Number.isInteger(year)) return undefined;
	if (day < 1 || month < 1 || year < 1) return undefined;
	return year * 10000 + month * 100 + day;
}

function dayKeyFromAnswer(value: unknown): number | undefined {
	if (value === null || value === undefined || value === '') return undefined;
	const date = value instanceof Date ? value : new Date(String(value));
	if (isNaN(date.getTime())) return undefined;
	return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}
