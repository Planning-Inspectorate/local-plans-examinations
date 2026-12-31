import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import type { Request } from 'express';
import type { ManageService } from '#service';
import { ODWServiceBusDataSender } from '@pins/local-plans-lib/odw/odw-service-bus.ts';
import { OverviewSaveController } from './overview-save-controller.ts';

function createController() {
	let saved: Record<string, unknown> | null = null;
	const tx = {
		case: { update: mock.fn(async ({ data }: { data: Record<string, unknown> }) => (saved = data)) },
		lPA: { findUnique: mock.fn(async () => null) }
	};
	const getUserDisplayName = mock.fn(async (_id: string) => 'Another Officer');
	const service = {
		authDisabled: true,
		getEntraClient: mock.fn(() => ({ getUserDisplayName })),
		logger: { warn: mock.fn(), info: mock.fn(), error: mock.fn() },
		db: {
			$transaction: mock.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(tx))
		}
	};
	const req = { session: {} } as Request;
	const controller = new OverviewSaveController(service as unknown as ManageService, req, 'PLAN-001', 'overview');
	return { controller, tx, service, getUserDisplayName, saved: () => saved };
}

describe('OverviewSaveController', () => {
	it('saves the appointed case officer with its display name so the case lists stay in sync (LPBO-532)', async () => {
		const { controller, tx, service, saved } = createController();
		service.authDisabled = false;

		await controller.saveToDatabase({ caseOfficer: 'officer-2' });

		const update = tx.case.update.mock.calls[0].arguments[0];
		assert.equal(update.where.reference, 'PLAN-001');
		assert.equal(update.data.caseOfficer, 'officer-2');
		assert.equal(update.data.caseOfficerName, 'Case Officer 2');
		assert.equal(service.getEntraClient.mock.callCount(), 0);
		assert.ok(saved());
	});

	it('trims the officer ID before saving the ID and display name', async (t) => {
		const { controller, tx } = createController();
		t.mock.method(ODWServiceBusDataSender.prototype, 'sendUpdateMessageSafe', () => {});

		await controller.prepareAndSave({ caseOfficer: '  officer-2  ' });

		const { data } = tx.case.update.mock.calls[0].arguments[0];
		assert.equal(data.caseOfficer, 'officer-2');
		assert.equal(data.caseOfficerName, 'Case Officer 2');
	});

	it('looks up the display name in Entra when the officer is not in the loaded options', async () => {
		const { controller, tx, service, getUserDisplayName } = createController();
		service.authDisabled = false;

		await controller.saveToDatabase({ caseOfficer: 'another-officer' });

		assert.equal(getUserDisplayName.mock.calls[0].arguments[0], 'another-officer');
		const { data } = tx.case.update.mock.calls[0].arguments[0];
		assert.equal(data.caseOfficer, 'another-officer');
		assert.equal(data.caseOfficerName, 'Another Officer');
	});

	it('does not retain a stale display name if the Entra lookup fails', async () => {
		const { controller, tx, service, getUserDisplayName } = createController();
		service.authDisabled = false;
		getUserDisplayName.mock.mockImplementation(async () => {
			throw new Error('Entra unavailable');
		});

		await controller.saveToDatabase({ caseOfficer: 'another-officer' });

		const { data } = tx.case.update.mock.calls[0].arguments[0];
		assert.equal(data.caseOfficer, 'another-officer');
		assert.equal(data.caseOfficerName, '');
	});

	it('does not call Entra for an unresolved officer when authentication is disabled', async () => {
		const { controller, tx, service } = createController();

		await controller.saveToDatabase({ caseOfficer: 'another-officer' });

		assert.equal(tx.case.update.mock.calls[0].arguments[0].data.caseOfficerName, '');
		assert.equal(service.getEntraClient.mock.callCount(), 0);
	});

	it('leaves the officer ID and display name untouched when saving an unrelated answer', async () => {
		const { controller, tx, service } = createController();
		service.authDisabled = false;

		await controller.saveToDatabase({ planTitle: 'Updated plan' });

		assert.deepEqual(tx.case.update.mock.calls[0].arguments[0].data, { planTitle: 'Updated plan' });
		assert.equal(service.getEntraClient.mock.callCount(), 0);
	});

	it('clears the case officer name when the officer is removed', async () => {
		const { controller, tx } = createController();

		await controller.saveToDatabase({ caseOfficer: '' });

		const update = tx.case.update.mock.calls[0].arguments[0];
		assert.equal(update.data.caseOfficer, '');
		assert.equal(update.data.caseOfficerName, '');
	});
});
