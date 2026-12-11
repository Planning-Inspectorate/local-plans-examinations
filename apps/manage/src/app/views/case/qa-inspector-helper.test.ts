import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Request } from 'express';
import type { ManageService } from '#service';
import { buildQaInspectorOverview } from './qa-inspector-helper.ts';

const service = { authDisabled: true } as unknown as ManageService;
const request = { session: {} } as unknown as Request;

describe('buildQaInspectorOverview', () => {
	it('returns Add when no QA inspectors have been added', async () => {
		assert.deepEqual(await buildQaInspectorOverview(service, request, 'PLAN-000001', []), {
			name: 'Not provided',
			actionText: 'Add',
			link: '/case/PLAN-000001/examination/qa-inspector/qa-inspector/who-is-the-qa-inspector?returnTo=overview'
		});
	});

	it('returns the first inspector and a Change link when multiple inspectors exist', async () => {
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

		assert.deepEqual(result, {
			name: 'Inspector 1',
			actionText: 'Change',
			link: '/case/PLAN-000001/examination/qa-inspector/qa-inspector/who-is-the-qa-inspector?mode=change&inspectorId=first&returnTo=overview'
		});
	});
});
