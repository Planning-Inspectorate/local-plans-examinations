import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Request } from 'express';
import type { ManageService } from '#service';
import { buildQaInspectorOverview } from './qa-inspector-helper.ts';

const service = { authDisabled: true } as unknown as ManageService;
const request = { session: {} } as unknown as Request;

describe('buildQaInspectorOverview', () => {
	it('returns the first Add row when no QA inspectors have been added', async () => {
		assert.deepEqual(await buildQaInspectorOverview(service, request, 'PLAN-000001', []), [
			{
				number: 1,
				name: 'Not started',
				actionText: 'Add',
				link: '/case/PLAN-000001/examination/qa-inspector/qa-inspector/who-is-the-qa-inspector?returnTo=overview'
			}
		]);
	});

	it('returns each inspector as a Change row followed by the next Add row', async () => {
		const result = await buildQaInspectorOverview(service, request, 'PLAN-000001', [
			{
				id: 'second',
				name: 'inspector-2',
				appointmentDate: new Date('2026-10-01'),
				createdDate: new Date('2026-10-01')
			},
			{
				id: 'first',
				name: 'inspector-1',
				appointmentDate: new Date('2026-09-01'),
				createdDate: new Date('2026-09-01')
			}
		]);

		assert.deepEqual(result, [
			{
				number: 1,
				name: 'Inspector 1',
				actionText: 'Change',
				link: '/case/PLAN-000001/examination/qa-inspector/qa-inspector/who-is-the-qa-inspector?mode=change&inspectorId=first&returnTo=overview'
			},
			{
				number: 2,
				name: 'Inspector 2',
				actionText: 'Change',
				link: '/case/PLAN-000001/examination/qa-inspector/qa-inspector/who-is-the-qa-inspector?mode=change&inspectorId=second&returnTo=overview'
			},
			{
				number: 3,
				name: 'Not started',
				actionText: 'Add',
				link: '/case/PLAN-000001/examination/qa-inspector/qa-inspector/who-is-the-qa-inspector?returnTo=overview'
			}
		]);
	});

	it('returns an Add row after all existing inspectors', async () => {
		const records = Array.from({ length: 10 }, (_, index) => ({
			id: `inspector-${index + 1}`,
			name: `inspector-${index + 1}`,
			appointmentDate: new Date(`2026-${String(index + 1).padStart(2, '0')}-01`),
			createdDate: new Date(`2026-${String(index + 1).padStart(2, '0')}-01`)
		}));

		const result = await buildQaInspectorOverview(service, request, 'PLAN-000001', records);

		assert.equal(result.length, 11);
		assert.deepEqual(
			result.slice(0, 10).map(({ number, actionText }) => ({ number, actionText })),
			Array.from({ length: 10 }, (_, index) => ({ number: index + 1, actionText: 'Change' }))
		);
		assert.deepEqual(result[10], {
			number: 11,
			name: 'Not started',
			actionText: 'Add',
			link: '/case/PLAN-000001/examination/qa-inspector/qa-inspector/who-is-the-qa-inspector?returnTo=overview'
		});
	});
});
