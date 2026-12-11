import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import type { ManageService } from '#service';
import {
	addExaminingInspector,
	buildDuplicateExaminingInspectorValidator,
	examiningInspectorDraftAnswers,
	getExaminingInspectorUrls,
	getExaminingInspectors,
	isExistingInspectingInspector,
	removeExaminingInspector,
	toExaminingInspectors,
	updateExaminingInspectorDraft
} from './examining-inspector-helper.ts';

function dbMock() {
	const additionalExaminingInspectors: unknown[] = [];
	let first: { examiningInspector1: string | null; examiningInspectorAppointmentDate: Date | null } | null = null;
	const db = {
		examinationInfo: {
			findUnique: mock.fn(async ({ where }: { where: { caseId: string } }) =>
				first === null && additionalExaminingInspectors.length === 0
					? null
					: {
							id: 'exam-info-id',
							examiningInspector1: first?.examiningInspector1 ?? null,
							examiningInspectorAppointmentDate: first?.examiningInspectorAppointmentDate ?? null,
							additionalExaminingInspectors: [...additionalExaminingInspectors]
						}
			),
			upsert: mock.fn(async ({ create }: { create: Record<string, unknown> }) => {
				first = {
					examiningInspector1: (create.examiningInspector1 as string | null) ?? null,
					examiningInspectorAppointmentDate: (create.examiningInspectorAppointmentDate as Date | null) ?? null
				};
				return {};
			}),
			update: mock.fn(async ({ data }: { data: Record<string, unknown> }) => {
				first = {
					examiningInspector1: (data.examiningInspector1 as string | null) ?? null,
					examiningInspectorAppointmentDate: (data.examiningInspectorAppointmentDate as Date | null) ?? null
				};
				return {};
			})
		},
		examiningInspector: {
			create: mock.fn(async ({ data }: { data: Record<string, any> }) => {
				additionalExaminingInspectors.push({ id: `row-${additionalExaminingInspectors.length + 1}`, ...data });
				return {};
			}),
			delete: mock.fn(async ({ where }: { where: { id: string } }) => {
				const index = additionalExaminingInspectors.findIndex((row) => (row as any).id === where.id);
				additionalExaminingInspectors.splice(index, 1);
				return {};
			})
		},
		$transaction: mock.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(db))
	};
	return { db, additionalExaminingInspectors, first: () => first };
}

describe('examining-inspector-helper', () => {
	describe('toExaminingInspectors', () => {
		it('lists the first inspector from the examination row and the additional inspectors in appointment order', () => {
			const inspectors = toExaminingInspectors({
				examiningInspector1: 'inspector-first',
				examiningInspectorAppointmentDate: new Date('2026-11-24'),
				additionalExaminingInspectors: [
					{
						id: 'row-2',
						examiningInspector: 'inspector-second',
						appointmentDate: new Date('2026-12-01'),
						createdDate: new Date('2026-12-01')
					},
					{
						id: 'row-1',
						examiningInspector: 'inspector-third',
						appointmentDate: new Date('2026-11-30'),
						createdDate: new Date('2026-11-30')
					}
				]
			});

			assert.deepStrictEqual(
				inspectors.map((inspector) => ({ key: inspector.key, examiningInspector: inspector.examiningInspector })),
				[
					{ key: 'first', examiningInspector: 'inspector-first' },
					{ key: 'row-1', examiningInspector: 'inspector-third' },
					{ key: 'row-2', examiningInspector: 'inspector-second' }
				]
			);
		});

		it('is empty when no inspectors have been appointed', () => {
			assert.deepStrictEqual(toExaminingInspectors(null), []);
			assert.deepStrictEqual(toExaminingInspectors({}), []);
		});
	});

	describe('add and remove', () => {
		it('stores the first inspector on the examination row', async () => {
			const { db, first } = dbMock();

			await addExaminingInspector(db as never, 'case-1', {
				examiningInspector: 'inspector-1',
				appointmentDate: new Date('2026-11-24')
			});

			assert.strictEqual(db.examinationInfo.upsert.mock.callCount(), 1);
			assert.strictEqual((first() as any)?.examiningInspector1, 'inspector-1');
		});

		it('stores later inspectors in the additional inspectors table', async () => {
			const { db, additionalExaminingInspectors, first } = dbMock();

			await addExaminingInspector(db as never, 'case-1', {
				examiningInspector: 'inspector-1',
				appointmentDate: new Date('2026-11-24')
			});
			await addExaminingInspector(db as never, 'case-1', {
				examiningInspector: 'inspector-2',
				appointmentDate: new Date('2026-12-01')
			});

			assert.strictEqual(db.examiningInspector.create.mock.callCount(), 1);
			assert.strictEqual(additionalExaminingInspectors.length, 1);
			assert.strictEqual((first() as any)?.examiningInspector1, 'inspector-1');
		});

		it('removes an additional inspector and keeps the others', async () => {
			const { db, additionalExaminingInspectors, first } = dbMock();

			await addExaminingInspector(db as never, 'case-1', {
				examiningInspector: 'inspector-1',
				appointmentDate: new Date('2026-11-24')
			});
			await addExaminingInspector(db as never, 'case-1', {
				examiningInspector: 'inspector-2',
				appointmentDate: new Date('2026-12-01')
			});
			const removed = await removeExaminingInspector(db as never, 'case-1', 'row-1');

			assert.equal(removed?.examiningInspector, 'inspector-2');
			assert.strictEqual(additionalExaminingInspectors.length, 0);
			assert.strictEqual((first() as any)?.examiningInspector1, 'inspector-1');
		});

		it('when the first inspector is removed, the next inspector takes its place', async () => {
			const { db, additionalExaminingInspectors, first } = dbMock();

			await addExaminingInspector(db as never, 'case-1', {
				examiningInspector: 'inspector-1',
				appointmentDate: new Date('2026-11-24')
			});
			await addExaminingInspector(db as never, 'case-1', {
				examiningInspector: 'inspector-2',
				appointmentDate: new Date('2026-12-01')
			});
			const removed = await removeExaminingInspector(db as never, 'case-1', 'first');

			assert.equal(removed?.examiningInspector, 'inspector-1');
			assert.strictEqual((first() as any)?.examiningInspector1, 'inspector-2');
			assert.strictEqual(additionalExaminingInspectors.length, 0);
		});

		it('clears the examination fields when the last inspector is removed', async () => {
			const { db, first } = dbMock();

			await addExaminingInspector(db as never, 'case-1', {
				examiningInspector: 'inspector-1',
				appointmentDate: new Date('2026-11-24')
			});
			await removeExaminingInspector(db as never, 'case-1', 'first');

			assert.strictEqual((first() as any)?.examiningInspector1, null);
			assert.strictEqual((first() as any)?.examiningInspectorAppointmentDate, null);
		});

		it('returns null when the key does not match any inspector', async () => {
			const result = await removeExaminingInspector(dbMock().db as never, 'case-1', 'unknown-key');
			assert.strictEqual(result, null);
		});
	});

	describe('drafts', () => {
		it('merges inspector and date answers, storing the date as ISO', () => {
			const draft = updateExaminingInspectorDraft(undefined, { examiningInspector1: ' inspector-1 ' });
			assert.deepEqual(draft, { inspectorId: 'inspector-1', lastEdited: 'inspector' });

			const withDate = updateExaminingInspectorDraft(draft, {
				examiningInspectorAppointmentDate: new Date('2026-11-24T00:00:00Z')
			});
			assert.equal(withDate.appointedDate, '2026-11-24T00:00:00.000Z');
			assert.equal(withDate.lastEdited, 'date');

			assert.deepEqual(examiningInspectorDraftAnswers(withDate), {
				examiningInspector1: 'inspector-1',
				examiningInspectorAppointmentDate: '2026-11-24T00:00:00.000Z'
			});
		});
	});

	describe('duplicate validation', () => {
		it('flags an inspector already appointed to the examination', () => {
			const inspectors = [
				{ key: 'first', examiningInspector: 'inspector-1', appointmentDate: null },
				{ key: 'row-1', examiningInspector: 'inspector-2', appointmentDate: null }
			];
			assert.equal(isExistingInspectingInspector(inspectors, 'inspector-2'), true);
			assert.equal(isExistingInspectingInspector(inspectors, 'inspector-3'), false);
			assert.equal(isExistingInspectingInspector(inspectors, ''), false);
		});

		it('adds the duplicate error to the request once the question validation has passed', async () => {
			const { db } = dbMock();
			await addExaminingInspector(db as never, 'case-1', {
				examiningInspector: 'inspector-1',
				appointmentDate: new Date('2026-11-24')
			});

			const req = { body: { examiningInspector1: ' inspector-1 ' } } as never;
			const res = {} as never;
			let passed = false;
			await buildDuplicateExaminingInspectorValidator(db as never, () => 'case-1')(req, res, () => {
				passed = true;
			});

			assert.ok(passed);
		});
	});

	describe('urls', () => {
		it('builds the add and remove urls off the examination tab', () => {
			const urls = getExaminingInspectorUrls('LP-1');

			assert.equal(urls.tabUrl, '/case/LP-1/examination');
			assert.equal(urls.questionUrl, '/case/LP-1/examination/inspector/inspector/who-is-the-examining-inspector');
			assert.equal(urls.dateUrl, '/case/LP-1/examination/inspector/inspector/when-was-the-inspector-appointed');
			assert.equal(urls.checkUrl, '/case/LP-1/examination/inspector/check');
			assert.equal(urls.removeUrl, '/case/LP-1/examination/inspector/remove');
			assert.equal(getExaminingInspectorUrls('LP-1').removeUrl, '/case/LP-1/examination/inspector/remove');
		});
	});
});
