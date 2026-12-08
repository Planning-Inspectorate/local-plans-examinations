import assert from 'node:assert/strict';
import test from 'node:test';
import { buildQaInspectorTabLocals } from './qa-inspector-helper.ts';

test('buildQaInspectorTabLocals labels migrated inspectors without an appointment date', async () => {
	const db = {
		case: {
			findUnique: async () => ({ id: 'case-id' })
		},
		examinationInfo: {
			findUnique: async () => ({
				id: 'examination-info-id',
				qaInspectors: [
					{
						id: 'inspector-id',
						name: 'inspector-1',
						appointmentDate: null,
						createdDate: new Date('2026-12-08T00:00:00.000Z')
					}
				]
			})
		}
	} as any;

	const locals = await buildQaInspectorTabLocals(db, 'PLAN-123456');

	assert.deepEqual(locals.qaInspectors, [
		{
			number: 1,
			name: 'inspector-1',
			appointedDate: 'Not provided',
			removeLink: '/case/PLAN-123456/examination/qa-inspector/remove/inspector-id'
		}
	]);
});
