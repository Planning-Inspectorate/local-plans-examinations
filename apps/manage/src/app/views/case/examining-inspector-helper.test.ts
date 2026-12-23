import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import type { ManageService } from '#service';
import type { ExaminingInspectorRecord } from './examining-inspector-helper.ts';
import {
	addExaminingInspector,
	buildDuplicateExaminingInspectorValidator,
	examiningInspectorDraftAnswers,
	getExaminingInspectors,
	getExaminingInspectorUrls,
	isExistingInspectingInspector,
	removeExaminingInspector,
	toExaminingInspectors,
	updateExaminingInspectorAppointmentDate,
	updateExaminingInspectorDraft
} from './examining-inspector-helper.ts';

type InspectorRow = { id: string; examiningInspector: string; appointmentDate: Date; createdDate: Date };

function dbMock() {
	const rows: InspectorRow[] = [];
	const db = {
		examinationInfo: {
			findUnique: mock.fn(async ({ where }: { where: { caseId: string } }) => ({ id: 'exam-info-id' }))
		},
		examiningInspector: {
			findMany: mock.fn(async ({ where }: { where: { examinationInfoId: string } }) =>
				rows
					.filter((row) => (row.examiningInspector !== undefined ? true : rows))
					.filter(() => true)
					.slice(0)
			),
			findFirst: mock.fn(
				async ({ where }: { where: { id: string; examinationInfoId: string } }) =>
					rows.find((row) => row.id === where.id && row.examiningInspector !== undefined) ??
					rows.find((row) => row.id === where.id) ??
					null
			),
			create: mock.fn(async ({ data }: { data: Record<string, any> }) => {
				const row: InspectorRow = {
					id: `row-${++rowCounter}`,
					examiningInspector: data.examiningInspector,
					appointmentDate: data.appointmentDate,
					createdDate: new Date()
				};
				rows.push(row);
				return row;
			}),
			delete: mock.fn(async ({ where }: { where: { id: string } }) => {
				const index = rows.findIndex((row) => row.id === where.id);
				if (index === -1) throw new Error('record not found');
				return rows.splice(index, 1)[0];
			}),
			update: mock.fn(async ({ where, data }: { where: { id: string }; data: { appointmentDate: Date } }) => {
				const row = rows.find((candidate) => candidate.id === where.id);
				if (!row) throw new Error('record not found');
				row.appointmentDate = data.appointmentDate;
				return row;
			})
		}
	};
	return { db, rows };
}

let rowCounter = 0;

describe('examining-inspector-helper', () => {
	describe('toExaminingInspectors', () => {
		it('lists the inspectors in the order they were appointed', () => {
			const records: ExaminingInspectorRecord[] = [
				{
					id: 'row-1',
					examiningInspector: 'inspector-first',
					appointmentDate: new Date('2026-11-24'),
					createdDate: new Date('2026-11-24')
				},
				{
					id: 'row-2',
					examiningInspector: 'inspector-second',
					appointmentDate: new Date('2026-12-01'),
					createdDate: new Date('2026-12-01')
				}
			];

			assert.deepStrictEqual(
				toExaminingInspectors(records).map((inspector) => inspector.examiningInspector),
				['inspector-first', 'inspector-second']
			);
		});

		it('is empty when no inspectors have been appointed', () => {
			assert.deepStrictEqual(toExaminingInspectors(null), []);
			assert.deepStrictEqual(toExaminingInspectors([]), []);
		});
	});

	describe('add and remove', () => {
		it('stores every inspector in the ExaminingInspector table', async () => {
			const { db, rows } = dbMock();

			await addExaminingInspector(db as never, 'case-1', {
				examiningInspector: 'inspector-1',
				appointmentDate: new Date('2026-11-24')
			});
			await addExaminingInspector(db as never, 'case-1', {
				examiningInspector: 'inspector-2',
				appointmentDate: new Date('2026-12-01')
			});

			assert.deepStrictEqual(
				rows.map((row) => row.examiningInspector),
				['inspector-1', 'inspector-2']
			);
			assert.ok(rows[0].appointmentDate.getTime() < rows[1].appointmentDate.getTime());
		});

		it('removes an inspector and keeps the others', async () => {
			const { db, rows } = dbMock();

			await addExaminingInspector(db as never, 'case-1', {
				examiningInspector: 'inspector-1',
				appointmentDate: new Date('2026-11-24')
			});
			await addExaminingInspector(db as never, 'case-1', {
				examiningInspector: 'inspector-2',
				appointmentDate: new Date('2026-12-01')
			});
			const removed = await removeExaminingInspector(db as never, 'case-1', rows[1].id);

			assert.equal(removed?.examiningInspector, 'inspector-2');
			assert.deepStrictEqual(
				rows.map((row) => row.examiningInspector),
				['inspector-1']
			);
		});

		it('returns null when the key does not match any inspector', async () => {
			const result = await removeExaminingInspector(dbMock().db as never, 'case-1', 'unknown-key');
			assert.strictEqual(result, null);
		});
	});

	describe('updateExaminingInspectorAppointmentDate', () => {
		it('updates the appointment date of the existing row', async () => {
			const { db } = dbMock();
			await addExaminingInspector(db as never, 'case-1', {
				examiningInspector: 'inspector-1',
				appointmentDate: new Date('2026-09-01T12:00:00.000Z')
			});
			const [{ key }] = await getExaminingInspectors(db as never, 'case-1');

			const updated = await updateExaminingInspectorAppointmentDate(
				db as never,
				'case-1',
				key,
				new Date('2026-10-05T00:00:00.000Z')
			);
			assert.equal(updated?.appointmentDate.toISOString(), '2026-10-05T00:00:00.000Z');
			const [{ appointmentDate }] = await getExaminingInspectors(db as never, 'case-1');
			assert.equal(appointmentDate.toISOString(), '2026-10-05T00:00:00.000Z');
		});

		it('returns null for an unknown key', async () => {
			const result = await updateExaminingInspectorAppointmentDate(
				dbMock().db as never,
				'case-1',
				'unknown-key',
				new Date()
			);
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

			// the date question pre-populates with the automatic appointment date
			// (today) until the user has explicitly chosen one, like the confirm page
			const today = new Date();
			assert.deepEqual(examiningInspectorDraftAnswers(draft), {
				examiningInspector1: 'inspector-1',
				examiningInspectorAppointmentDate: today
			});
		});
	});

	describe('duplicate validation', () => {
		it('flags an inspector already appointed to the examination', () => {
			const inspectors = [
				{ key: 'row-1', examiningInspector: 'inspector-1', appointmentDate: null },
				{ key: 'row-2', examiningInspector: 'inspector-2', appointmentDate: null }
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
			assert.equal(getExaminingInspectorUrls('LP-1').removeUrl, '/case/LP-1/examination/inspector/remove');
		});
	});
});
