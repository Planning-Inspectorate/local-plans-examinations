import type { ManageService } from '#service';
import type { Request } from 'express';
import assert from 'node:assert/strict';
import { describe, it, mock, beforeEach, afterEach, type Mock } from 'node:test';
import { SaveController } from './save-controller.ts';
import type { SaveInput } from './save-inputs.ts';
import { ODWServiceBusDataSender } from '@pins/local-plans-lib/odw/odw-service-bus.ts';

class MockSaveController extends SaveController {
	protected async prepareData(answers: Record<string, any>) {
		return this.trimStringValues(answers);
	}

	public saveToDatabase = mock.fn(async (_answers: SaveInput) => true);

	public shouldSaveToSession = mock.fn(async () => true);

	public fireNotifications = mock.fn(async (_answers: SaveInput) => {});

	public resolveCaseIdProxy() {
		return this.resolveCaseId();
	}

	public saveToSessionProxy(answers: SaveInput) {
		return this.saveToSession(answers);
	}
}

class MockSaveControllerWithDataSavedToTheDatabase extends MockSaveController {
	public shouldSaveToSession = mock.fn(async () => false);
}

class MockSaveControllerWithNoDataSavedToTheDatabase extends MockSaveController {
	public saveToDatabase = mock.fn(async () => false);
}

function createController(caseRecord: { id: string } | null = { id: 'someCaseId' }) {
	const findUnique = mock.fn(async () => caseRecord);
	const service = { db: { case: { findUnique } } };
	const req = { session: {} } as Request;
	const controller = new MockSaveController(service as unknown as ManageService, req, 'someRef');

	return { controller, req };
}

describe('SaveController', () => {
	let mockSendServiceBusMessage: ReturnType<typeof mock.method<ODWServiceBusDataSender, 'sendUpdateMessage'>>;
	beforeEach(() => {
		mockSendServiceBusMessage = mock.method(ODWServiceBusDataSender.prototype, 'sendUpdateMessage', async () => {});
	});
	afterEach(() => {
		mock.restoreAll();
	});
	it('resolveCaseId rejects when no case can be found', async () => {
		const mockService = { db: { case: { findUnique: mock.fn(async () => undefined) } } };
		const req = {
			params: {}
		} as Request;
		const mockSaveController = new MockSaveController(mockService as any, req, 'someRef');
		await assert.rejects(mockSaveController.resolveCaseIdProxy());
	});

	it('can save answers to the session', () => {
		const { controller, req } = createController();
		const answers = { someField: 'a', anotherField: 'b' };

		assert.strictEqual(controller.saveToSessionProxy(answers), true);
		assert.deepStrictEqual(req.session.answers, answers);
	});

	it('fires notifications with the prepared answers after a successful database save', async () => {
		const { controller, req } = createController();
		controller.shouldSaveToSession.mock.mockImplementationOnce(async () => false);

		const events: string[] = [];
		controller.saveToDatabase.mock.mockImplementationOnce(async () => {
			await Promise.resolve();
			events.push('database save completed');
			return true;
		});
		controller.fireNotifications.mock.mockImplementationOnce(async () => {
			await Promise.resolve();
			events.push('notifications completed');
		});

		const result = await controller.prepareAndSave({ someField: '  a  ' });
		const preparedAnswers = { someField: 'a' };

		assert.deepStrictEqual(result, { dataWritten: true, writtenToDB: true });
		assert.strictEqual(controller.saveToDatabase.mock.callCount(), 1);
		assert.deepStrictEqual(controller.saveToDatabase.mock.calls[0].arguments, [preparedAnswers]);
		assert.strictEqual(controller.fireNotifications.mock.callCount(), 1);
		assert.deepStrictEqual(controller.fireNotifications.mock.calls[0].arguments, [preparedAnswers]);
		assert.deepStrictEqual(events, ['database save completed', 'notifications completed']);
		assert.strictEqual(req.session.answers, undefined);
	});

	it('skips notifications when the database save returns false', async () => {
		const { controller } = createController();
		controller.shouldSaveToSession.mock.mockImplementationOnce(async () => false);
		controller.saveToDatabase.mock.mockImplementationOnce(async () => false);

		const result = await controller.prepareAndSave({ someField: 'a' });

		assert.deepStrictEqual(result, { dataWritten: false, writtenToDB: true });
		assert.strictEqual(controller.saveToDatabase.mock.callCount(), 1);
		assert.strictEqual(controller.fireNotifications.mock.callCount(), 0);
	});

	it('saves prepared answers to the session and skips the database and notifications', async () => {
		const { controller, req } = createController();

		const result = await controller.prepareAndSave({ someField: '  a  ' });

		assert.deepStrictEqual(result, { dataWritten: true, writtenToDB: false });
		assert.deepStrictEqual(req.session.answers, { someField: 'a' });
		assert.strictEqual(controller.saveToDatabase.mock.callCount(), 0);
		assert.strictEqual(controller.fireNotifications.mock.callCount(), 0);
	});

	it('saves to the database when the subclass does not handle notifications', async () => {
		class SaveControllerWithoutNotifications extends SaveController {
			protected async prepareData(answers: Record<string, any>) {
				return answers;
			}

			public saveToDatabase = mock.fn(async (_answers: SaveInput) => true);

			protected async shouldSaveToSession() {
				return false;
			}
		}
		const service = { db: { case: { findUnique: mock.fn(async () => ({ id: 'someCaseId' })) } } };
		const controller = new SaveControllerWithoutNotifications(
			service as unknown as ManageService,
			{ session: {} } as Request,
			'someRef'
		);

		const result = await controller.prepareAndSave({ someField: 'a' });

		assert.deepStrictEqual(result, { dataWritten: true, writtenToDB: true });
		assert.strictEqual(controller.saveToDatabase.mock.callCount(), 1);
	});

	it('propagates a notification failure after the database save', async () => {
		const { controller } = createController();
		controller.shouldSaveToSession.mock.mockImplementationOnce(async () => false);
		controller.fireNotifications.mock.mockImplementationOnce(async () => {
			throw new Error('Notify failed');
		});

		await assert.rejects(controller.prepareAndSave({ someField: 'a' }), { message: 'Notify failed' });
		assert.strictEqual(controller.saveToDatabase.mock.callCount(), 1);
	});
	it('attempts to send a message to the ODW service bus if data was written to the database', async () => {
		const mockService = { db: { case: { findUnique: mock.fn(async () => undefined) } } };
		const req = {
			params: {},
			session: {}
		} as Request;
		const answers = {
			someField: 'a',
			anotherField: 'b'
		};
		const mockSaveController = new MockSaveControllerWithDataSavedToTheDatabase(mockService as any, req, 'someRef');
		await mockSaveController.prepareAndSave(answers);
		assert.deepEqual(mockSendServiceBusMessage.mock.calls.length, 1);
	});
	it('does not attempt to send a message to the ODW service bus if no data was written to the database', async () => {
		const mockService = { db: { case: { findUnique: mock.fn(async () => undefined) } } };
		const req = {
			params: {},
			session: {}
		} as Request;
		const answers = {
			someField: 'a',
			anotherField: 'b'
		};
		const mockSaveController = new MockSaveControllerWithNoDataSavedToTheDatabase(mockService as any, req, 'someRef');
		await mockSaveController.prepareAndSave(answers);
		assert.deepEqual(mockSendServiceBusMessage.mock.calls.length, 0);
	});
});
