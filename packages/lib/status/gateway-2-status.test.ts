import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { GATEWAY_2_STATUS_ID } from '@pins/local-plans-database/src/seed/static-data/ids/index.ts';
import { refreshGateway2StatusIfWorkshopPassed } from './gateway-2-status.ts';

function createDatabase() {
	return {
		gateway1Info: {
			findUnique: mock.fn(async () => ({ slaReceivedDate: null }))
		},
		gateway2Info: {
			findUnique: mock.fn(async () => ({
				workshops: [{ workshopDate: new Date('2026-12-15T12:00:00.000Z') }]
			})),
			update: mock.fn(async () => undefined)
		},
		document: {
			findMany: mock.fn(async () => [])
		}
	};
}

describe('refreshGateway2StatusIfWorkshopPassed', () => {
	it('persists the report status when all workshops have passed', async () => {
		const db = createDatabase();

		const refreshed = await refreshGateway2StatusIfWorkshopPassed(
			db,
			'case-id',
			{
				status: GATEWAY_2_STATUS_ID.WORKSHOP_CONFIRMED,
				workshops: [{ workshopDate: new Date('2026-12-15T12:00:00.000Z') }]
			},
			new Date('2026-12-17T12:00:00.000Z')
		);

		assert.equal(refreshed, true);
		assert.deepEqual(db.gateway2Info.update.mock.calls[0]?.arguments[0], {
			where: { caseId: 'case-id' },
			data: { status: GATEWAY_2_STATUS_ID.REPORT }
		});
	});

	it('does not write while a workshop is still in the future', async () => {
		const db = createDatabase();

		const refreshed = await refreshGateway2StatusIfWorkshopPassed(
			db,
			'case-id',
			{
				status: GATEWAY_2_STATUS_ID.WORKSHOP_CONFIRMED,
				workshops: [{ workshopDate: new Date('2026-12-17T12:00:00.000Z') }]
			},
			new Date('2026-12-16T12:00:00.000Z')
		);

		assert.equal(refreshed, false);
		assert.equal(db.gateway2Info.update.mock.callCount(), 0);
	});
});
