import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { GATEWAY_2_STATUS_ID } from '@pins/local-plans-database/src/seed/static-data/ids/index.ts';
import { refreshGateway2StatusIfWorkshopPassed, updateGateway2Status } from './gateway-2-status.ts';

function createDatabase() {
	return {
		gateway1Info: {
			findUnique: mock.fn(async () => ({ slaReceivedDate: null }))
		},
		gateway2Info: {
			findUnique: mock.fn(async () => ({
				status: GATEWAY_2_STATUS_ID.AWAITING_SLA,
				workshops: [{ workshopDate: new Date('2026-12-15T12:00:00.000Z') }]
			})),
			updateMany: mock.fn(async () => ({ count: 1 }))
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
		assert.deepEqual(db.gateway2Info.updateMany.mock.calls[0]?.arguments[0], {
			where: { caseId: 'case-id', status: GATEWAY_2_STATUS_ID.AWAITING_SLA },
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
		assert.equal(db.gateway2Info.updateMany.mock.callCount(), 0);
	});
});

describe('updateGateway2Status concurrency', () => {
	it('retries when a newer calculation wins the conditional update', async () => {
		let persistedStatus = GATEWAY_2_STATUS_ID.AWAITING_SLA;
		let documents: Array<{ documentSetId: string; isDeleted: boolean; isTemp: boolean }> = [];
		let releaseFirstDocumentRead!: () => void;
		const firstDocumentReadReleased = new Promise<void>((resolve) => {
			releaseFirstDocumentRead = resolve;
		});
		let firstDocumentRead = true;
		let firstDocumentReadStarted!: () => void;
		const firstDocumentReadStartedPromise = new Promise<void>((resolve) => {
			firstDocumentReadStarted = resolve;
		});

		const db = {
			gateway1Info: {
				findUnique: mock.fn(async () => ({ slaReceivedDate: new Date('2026-12-01T12:00:00.000Z') }))
			},
			gateway2Info: {
				findUnique: mock.fn(async () => ({ status: persistedStatus, workshops: [] })),
				updateMany: mock.fn(async ({ where, data }: { where: { status: string }; data: { status: string } }) => {
					if (where.status !== persistedStatus) return { count: 0 };
					persistedStatus = data.status;
					return { count: 1 };
				})
			},
			document: {
				findMany: mock.fn(async () => {
					if (firstDocumentRead) {
						firstDocumentRead = false;
						firstDocumentReadStarted();
						await firstDocumentReadReleased;
					}
					return documents;
				})
			}
		};

		const olderCalculation = updateGateway2Status(db, 'case-id');
		await firstDocumentReadStartedPromise;

		documents = [{ documentSetId: 'g2-cover-letter', isDeleted: false, isTemp: false }];
		await updateGateway2Status(db, 'case-id');
		releaseFirstDocumentRead();
		await olderCalculation;

		assert.equal(persistedStatus, GATEWAY_2_STATUS_ID.RECEIVED);
		assert.equal(db.gateway2Info.updateMany.mock.callCount(), 3);
	});
});
