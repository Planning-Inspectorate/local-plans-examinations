import assert from 'node:assert';
import { describe, it, mock } from 'node:test';
import {
	compileExaminationDocumentFiles,
	getExaminationStages,
	isGateway3SubmissionReceived,
	sortByDateColumn,
	sortGateway3Submissions,
	type examinationStatusWithPause
} from './util.ts';
import type { ManageService } from '#service';
import {
	EXAMINATION_OTHER_DOCUMENT_SETS,
	EXAMINATION_REQUIRED_DOCUMENT_SETS
} from '@pins/local-plans-database/src/seed/static-data/ids/document-set.ts';

describe('isGateway3SubmissionReceived', () => {
	const submission = (overrides: Record<string, unknown> = {}) => ({
		id: 'submission',
		decision: null,
		completionDate: null,
		submittedDate: null,
		gateway3InfoId: 'gateway-3-info',
		...overrides
	});

	it('is false when there is no Gateway 3 record', () => {
		assert.strictEqual(isGateway3SubmissionReceived(null, 1), false);
		assert.strictEqual(isGateway3SubmissionReceived(undefined, 1), false);
	});

	it('is false before the LPA has submitted the first submission', () => {
		assert.strictEqual(isGateway3SubmissionReceived({ actualDate: null, submissions: [] }, 1), false);
		assert.strictEqual(isGateway3SubmissionReceived({ actualDate: null, submissions: [submission()] }, 1), false);
	});

	it('is true once the LPA has submitted the submission in the front office', () => {
		const gateway3Info = { actualDate: null, submissions: [submission({ submittedDate: new Date('2026-03-01') })] };

		assert.strictEqual(isGateway3SubmissionReceived(gateway3Info, 1), true);
	});

	it('is true once the submission has been decided', () => {
		const gateway3Info = { actualDate: null, submissions: [submission({ completionDate: new Date('2026-04-01') })] };

		assert.strictEqual(isGateway3SubmissionReceived(gateway3Info, 1), true);
	});

	it('uses the received date only for the first submission', () => {
		const gateway3Info = {
			actualDate: new Date('2026-03-01'),
			submissions: [
				submission({ id: 'first', decision: 'resubmission-required', completionDate: new Date('2026-04-01') }),
				submission({ id: 'second' })
			]
		};

		assert.strictEqual(isGateway3SubmissionReceived({ actualDate: new Date('2026-03-01'), submissions: [] }, 1), true);
		assert.strictEqual(isGateway3SubmissionReceived(gateway3Info, 2), false);
	});

	it('is true for a resubmission once the LPA has submitted it', () => {
		const gateway3Info = {
			actualDate: new Date('2026-03-01'),
			submissions: [
				submission({ id: 'first', decision: 'resubmission-required', completionDate: new Date('2026-04-01') }),
				submission({ id: 'second', submittedDate: new Date('2026-05-01') })
			]
		};

		assert.strictEqual(isGateway3SubmissionReceived(gateway3Info, 2), true);
	});
});

describe('compileExaminationDocumentFiles', () => {
	it("loads only this case's saved examination documents and groups their latest filenames", async () => {
		const findMany = mock.fn(async (_query: unknown) => [
			{
				guid: 'plan-1',
				documentSetId: EXAMINATION_REQUIRED_DOCUMENT_SETS.localPlanSubmission,
				name: 'blob-1',
				latestDocumentVersion: { originalFilename: 'plan.pdf' }
			},
			{
				guid: 'plan-2',
				documentSetId: EXAMINATION_REQUIRED_DOCUMENT_SETS.localPlanSubmission,
				name: 'blob-2',
				latestDocumentVersion: { originalFilename: 'supporting-plan.pdf' }
			},
			{
				guid: 'report',
				documentSetId: EXAMINATION_OTHER_DOCUMENT_SETS.environmentalReport,
				name: 'report.pdf',
				latestDocumentVersion: null
			},
			{ guid: 'unrelated', documentSetId: 'g2-report', name: 'gw2.pdf', latestDocumentVersion: null }
		]);

		const result = await compileExaminationDocumentFiles({ document: { findMany } } as any, 'case-id');

		assert.deepEqual(findMany.mock.calls[0].arguments[0], {
			where: {
				caseId: 'case-id',
				isDeleted: false,
				isTemp: false,
				documentSetId: {
					in: [...Object.values(EXAMINATION_REQUIRED_DOCUMENT_SETS), ...Object.values(EXAMINATION_OTHER_DOCUMENT_SETS)]
				}
			},
			include: { latestDocumentVersion: true },
			orderBy: { createdAt: 'asc' }
		});
		assert.deepEqual(result, {
			localPlanSubmission: [
				{ guid: 'plan-1', fileName: 'plan.pdf' },
				{ guid: 'plan-2', fileName: 'supporting-plan.pdf' }
			],
			environmentalReport: [{ guid: 'report', fileName: 'report.pdf' }]
		});
	});

	it('returns no groups when there are no saved examination documents', async () => {
		const db = { document: { findMany: mock.fn(async () => []) } };
		assert.deepEqual(await compileExaminationDocumentFiles(db as any, 'case-id'), {});
	});
});

describe('test manage utilities', () => {
	it('sortGateway3Submissions returns the correct output', () => {
		const submissions = [
			{
				id: 'someId-1',
				decision: '1',
				completionDate: new Date(2025, 1, 1),
				gateway3InfoId: 'someId'
			},
			{
				id: 'someId-4',
				decision: '1',
				completionDate: null,
				gateway3InfoId: 'someId'
			},
			{
				id: 'someId-3',
				decision: '1',
				completionDate: new Date(2025, 3, 1),
				gateway3InfoId: 'someId'
			},
			{
				id: 'someId-2',
				decision: '1',
				completionDate: new Date(2025, 2, 1),
				gateway3InfoId: 'someId'
			}
		];
		const expectedSortedSubmissions = submissions.sort((a, b) => (a.id < b.id ? -1 : 1));
		const actualSortedSubmissions = sortGateway3Submissions(submissions);
		assert.deepEqual(actualSortedSubmissions, expectedSortedSubmissions);
	});

	it('sortByDateColumn sorts dates without changing the input', () => {
		const workshops = [
			{ id: 'later', createdDate: '2026-02-01T00:00:00.000Z' },
			{ id: 'missing', createdDate: null },
			{ id: 'earlier', createdDate: new Date('2026-01-01T00:00:00.000Z') }
		];

		const sorted = sortByDateColumn(workshops as any, 'createdDate');

		assert.deepEqual(
			sorted.map(({ id }) => id),
			['earlier', 'later', 'missing']
		);
		assert.deepEqual(
			workshops.map(({ id }) => id),
			['later', 'missing', 'earlier']
		);
	});
});

describe('getExaminationStages', () => {
	const CASE_ID = 'case-123';

	const buildRecord = (overrides: Partial<examinationStatusWithPause> = {}): examinationStatusWithPause => ({
		id: 'exam-1',
		submissionForExaminationDate: null,
		examiningInspector1: 'inspector-1',
		examiningInspector2: null,
		examiningInspector3: null,
		QADate: null,
		qaInspector1: 'qa-1',
		qaInspector2: null,
		qaInspector3: null,
		panelResponseToInspectorDate: null,
		finalReportIssueDate: null,
		adoptionDate: null,
		planPauseHistory: [],
		...overrides
	});

	const mockService = (result: examinationStatusWithPause | null) => {
		const findFirst = mock.fn(async (_args: unknown) => result);
		const service = { db: { examinationInfo: { findFirst } } } as unknown as ManageService;
		return { service, findFirst };
	};

	it('queries examinationInfo by caseId with the expected select', async () => {
		const { service, findFirst } = mockService(buildRecord());

		await getExaminationStages(service, CASE_ID);

		assert.strictEqual(findFirst.mock.callCount(), 1);
		assert.deepStrictEqual(findFirst.mock.calls[0].arguments[0], {
			where: { caseId: CASE_ID },
			select: {
				id: true,
				submissionForExaminationDate: true,
				examiningInspector1: true,
				examiningInspector2: true,
				examiningInspector3: true,
				QADate: true,
				qaInspector1: true,
				qaInspector2: true,
				qaInspector3: true,
				panelResponseToInspectorDate: true,
				finalReportIssueDate: true,
				adoptionDate: true,
				planPauseHistory: {
					orderBy: { createdAt: 'desc' },
					take: 1,
					select: { planPauseDate: true, planPauseEndDate: true }
				}
			}
		});
	});

	it('returns undefined when no examination record exists', async () => {
		const { service } = mockService(null);

		const result = await getExaminationStages(service, CASE_ID);

		assert.strictEqual(result, undefined);
	});

	it('returns the record with its original fields preserved', async () => {
		const record = buildRecord({
			submissionForExaminationDate: new Date('2025-12-01'),
			adoptionDate: new Date('2026-01-01')
		});
		const { service } = mockService(record);

		const result = await getExaminationStages(service, CASE_ID);

		assert.strictEqual(result, record);
		assert.strictEqual(result?.id, 'exam-1');
		assert.deepStrictEqual(result?.submissionForExaminationDate, new Date('2025-12-01'));
		assert.strictEqual(result?.examiningInspector1, 'inspector-1');
		assert.deepStrictEqual(result?.adoptionDate, new Date('2026-01-01'));
	});

	describe('shouldPause', () => {
		it('is false when there is no pause history', async () => {
			const { service } = mockService(buildRecord({ planPauseHistory: [] }));

			const result = await getExaminationStages(service, CASE_ID);

			assert.strictEqual(result?.shouldPause, false);
		});
	});

	it('propagates errors from the database', async () => {
		const findFirst = mock.fn(async () => {
			throw new Error('db down');
		});
		const service = { db: { examinationInfo: { findFirst } } } as unknown as ManageService;

		await assert.rejects(() => getExaminationStages(service, CASE_ID), { message: 'db down' });
	});
});
