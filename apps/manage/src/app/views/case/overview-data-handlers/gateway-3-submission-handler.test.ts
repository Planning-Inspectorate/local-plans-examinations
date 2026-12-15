import { Gateway3SubmissionHandler, getGateway3Decision } from './gateway-3-submission-handler.ts';
import { type PageLoadContext } from './overview-page-load-handler.ts';
import { Gateway3SaveController } from '../save/gateway-3-save-controller.ts';
import { DocumentUtil } from '@pins/local-plans-lib/util/documents.ts';
import type { Gateway3SubmissionModel } from '@pins/local-plans-database/src/client/models.ts';
import type { Request } from 'express';
import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

describe('Test Gateway3SubmissionHandler', () => {
	describe('test handle', () => {
		const handler = new Gateway3SubmissionHandler();
		it('redirects if question is undefined', async () => {
			const context = {
				req: {
					params: {},
					session: {}
				} as Request,
				res: new Response(),
				service: {
					db: {}
				}
			} as any as PageLoadContext;
			context.res.redirect = mock.fn(async () => {});
			await handler.handle(context);
			assert.equal((context.res.redirect as any).mock?.calls?.length, 1);
		});

		it('creates submission 1 when the first decision is saved and no submission row exists', async (t) => {
			t.mock.method(DocumentUtil, 'loadUploadedDocuments', async () => []);
			const prepareAndSave = t.mock.method(Gateway3SaveController.prototype, 'prepareAndSave', async () => true);
			const redirect = mock.fn();
			const context = {
				req: {
					method: 'POST',
					params: { reference: 'PLAN-123456', section: 'gateway-3-submission-1', question: 'gateway-3-decision-1' },
					originalUrl: '/case/PLAN-123456/gateway-3-report/gateway-3-submission-1/gateway-3-decision-1',
					url: '/gateway-3-report/gateway-3-submission-1/gateway-3-decision-1',
					body: { 'decision-1': '1' },
					session: {}
				},
				res: { locals: {}, redirect },
				next: mock.fn(),
				journeyId: 'gateway-3-report',
				caseRecord: { id: 'case-id' },
				service: {
					db: {
						gateway3Info: { findUnique: async () => ({ id: 'gateway-3-info-id', caseId: 'case-id', submissions: [] }) },
						examinationInfo: { findUnique: async () => null },
						documentSet: {
							findMany: async ({ where }: { where: { folderName: { in: string[] } } }) =>
								where.folderName.in.map((folderName) => ({ id: folderName, folderName }))
						}
					}
				}
			} as unknown as PageLoadContext;

			await handler.handle(context);

			assert.equal(prepareAndSave.mock.callCount(), 1);
			const [{ submissions }] = prepareAndSave.mock.calls[0].arguments as [{ submissions: any[] }];
			assert.equal(submissions.length, 1);
			assert.equal(submissions[0].decision, '1');
			assert.equal(submissions[0].completionDate, null);
			assert.equal(submissions[0].gateway3InfoId, 'gateway-3-info-id');
			assert.deepEqual(redirect.mock.calls[0].arguments, [303, 'gateway-3-document-1']);
		});

		const createDecisionPostContext = (
			body: Record<string, unknown>,
			submissionNumber = 1,
			submissions: Gateway3SubmissionModel[] = []
		) =>
			({
				req: {
					method: 'POST',
					params: {
						reference: 'PLAN-123456',
						section: `gateway-3-submission-${submissionNumber}`,
						question: `gateway-3-decision-${submissionNumber}`
					},
					originalUrl: `/case/PLAN-123456/gateway-3-report/gateway-3-submission-${submissionNumber}/gateway-3-decision-${submissionNumber}`,
					url: `/gateway-3-report/gateway-3-submission-${submissionNumber}/gateway-3-decision-${submissionNumber}`,
					body,
					session: {}
				},
				res: { locals: {}, redirect: mock.fn() },
				next: mock.fn(),
				journeyId: 'gateway-3-report',
				caseRecord: { id: 'case-id' },
				service: {
					db: {
						gateway3Info: { findUnique: async () => ({ id: 'gateway-3-info-id', caseId: 'case-id', submissions }) },
						examinationInfo: { findUnique: async () => null },
						documentSet: {
							findMany: async ({ where }: { where: { folderName: { in: string[] } } }) =>
								where.folderName.in.map((folderName) => ({ id: folderName, folderName }))
						}
					}
				}
			}) as unknown as PageLoadContext;

		it('leaves the decision to validation when no decision is selected', async (t) => {
			t.mock.method(DocumentUtil, 'loadUploadedDocuments', async () => []);
			const prepareAndSave = t.mock.method(Gateway3SaveController.prototype, 'prepareAndSave', async () => true);

			for (const body of [{}, { 'decision-1': '' }, { 'decision-1': '   ' }]) {
				const context = createDecisionPostContext(body);

				await handler.handle(context);

				assert.equal((context.res.redirect as any).mock.callCount(), 0, JSON.stringify(body));
				assert.equal((context.next as any).mock.callCount(), 1, JSON.stringify(body));
			}
			assert.equal(prepareAndSave.mock.callCount(), 0);
		});

		it('preserves the previous decision when a resubmission outcome is left blank', async (t) => {
			t.mock.method(DocumentUtil, 'loadUploadedDocuments', async () => []);
			const prepareAndSave = t.mock.method(Gateway3SaveController.prototype, 'prepareAndSave', async () => true);
			const submissions: Gateway3SubmissionModel[] = [
				{
					id: 'submission-1',
					gateway3InfoId: 'gateway-3-info-id',
					decision: '2',
					completionDate: new Date('2026-09-01'),
					submittedDate: new Date('2026-08-01')
				},
				{
					id: 'submission-2',
					gateway3InfoId: 'gateway-3-info-id',
					decision: null,
					completionDate: null,
					submittedDate: new Date('2026-10-01')
				}
			];
			const originalSubmissions = structuredClone(submissions);
			const context = createDecisionPostContext({}, 2, submissions);

			await handler.handle(context);

			assert.equal(prepareAndSave.mock.callCount(), 0);
			assert.equal((context.res.redirect as any).mock.callCount(), 0);
			assert.equal((context.next as any).mock.callCount(), 1);
			assert.deepEqual(submissions, originalSubmissions);
		});

		it('rejects a decision that is not one of the options', async (t) => {
			t.mock.method(DocumentUtil, 'loadUploadedDocuments', async () => []);
			const prepareAndSave = t.mock.method(Gateway3SaveController.prototype, 'prepareAndSave', async () => true);
			const context = createDecisionPostContext({ 'decision-1': 'not-a-decision' });

			await assert.rejects(handler.handle(context), /Invalid Gateway 3 decision/);

			assert.equal(prepareAndSave.mock.callCount(), 0);
			assert.equal((context.res.redirect as any).mock.callCount(), 0);
		});
	});
});

describe('getGateway3Decision', () => {
	it('returns null when no decision is selected, so the required validator shows its error', () => {
		assert.equal(getGateway3Decision({}, '1'), null);
		assert.equal(getGateway3Decision({ 'decision-1': '' }, '1'), null);
		assert.equal(getGateway3Decision({ 'decision-1': '   ' }, '1'), null);
	});

	it('returns the selected decision for the submission', () => {
		assert.equal(getGateway3Decision({ 'decision-1': '1' }, '1'), '1');
		assert.equal(getGateway3Decision({ 'decision-1': '1', 'decision-2': ' 2 ' }, '2'), '2');
	});

	it('ignores a decision posted for a different submission', () => {
		assert.equal(getGateway3Decision({ 'decision-1': '1' }, '2'), null);
	});

	it('rejects a decision that is not one of the options', () => {
		assert.throws(() => getGateway3Decision({ 'decision-1': 'not-a-decision' }, '1'), /Invalid Gateway 3 decision/);
	});
});
