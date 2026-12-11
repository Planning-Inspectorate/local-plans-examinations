import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { resolveExaminationWebsite, syncPortalExaminationWebsite } from './examination-website.ts';

describe('resolveExaminationWebsite', () => {
	it('uses the Portal examination submission ahead of everything else', () => {
		const website = resolveExaminationWebsite({
			examinationInfo: { examinationWebsite: 'www.manage.example', examinationWebsiteUrl: 'www.portal-exam.example' },
			gateway3Info: { examinationWebsiteUrl: 'www.portal-gw3.example' }
		});
		assert.equal(website, 'www.portal-exam.example');
	});

	it('uses the Portal Gateway 3 submission when there is no examination submission website', () => {
		const website = resolveExaminationWebsite({
			examinationInfo: { examinationWebsite: 'www.manage.example', examinationWebsiteUrl: null },
			gateway3Info: {
				examinationWebsiteUrl: 'www.portal-gw3.example',
				submissions: [{ submittedDate: new Date('2026-12-01'), completionDate: null }]
			}
		});
		assert.equal(website, 'www.portal-gw3.example');
	});

	it('uses the Portal Gateway 3 website for submissions that only have a completion date', () => {
		const website = resolveExaminationWebsite({
			examinationInfo: null,
			gateway3Info: {
				examinationWebsiteUrl: 'www.portal-gw3.example',
				submissions: [{ submittedDate: null, completionDate: new Date('2026-10-01') }]
			}
		});
		assert.equal(website, 'www.portal-gw3.example');
	});

	it('hides the Portal Gateway 3 website until the LPA has submitted the declaration', () => {
		const notSubmitted = [undefined, null, [], [{ submittedDate: null, completionDate: null }]];
		for (const submissions of notSubmitted) {
			const website = resolveExaminationWebsite({
				examinationInfo: { examinationWebsite: null, examinationWebsiteUrl: null },
				gateway3Info: { examinationWebsiteUrl: 'www.portal-gw3-draft.example', submissions }
			});
			assert.equal(website, null);
		}
	});

	it('hides the Portal Gateway 3 website while a resubmission has not been submitted', () => {
		const website = resolveExaminationWebsite({
			examinationInfo: { examinationWebsite: null, examinationWebsiteUrl: null },
			gateway3Info: {
				examinationWebsiteUrl: 'www.portal-gw3-resubmission-draft.example',
				submissions: [
					{ submittedDate: null, completionDate: null },
					{ submittedDate: new Date('2026-09-01'), completionDate: new Date('2026-10-01') }
				]
			}
		});
		assert.equal(website, null);
	});

	it('shows the address saved in Manage while a Gateway 3 resubmission has not been submitted', () => {
		const website = resolveExaminationWebsite({
			examinationInfo: { examinationWebsite: 'www.manage.example', examinationWebsiteUrl: null },
			gateway3Info: {
				examinationWebsiteUrl: 'www.portal-gw3-resubmission-draft.example',
				submissions: [
					{ submittedDate: new Date('2026-09-01'), completionDate: new Date('2026-10-01') },
					{ submittedDate: null, completionDate: null }
				]
			}
		});
		assert.equal(website, 'www.manage.example');
	});

	it('uses the Portal Gateway 3 website once the resubmission has been submitted', () => {
		const website = resolveExaminationWebsite({
			examinationInfo: null,
			gateway3Info: {
				examinationWebsiteUrl: 'www.portal-gw3-resubmission.example',
				submissions: [
					{ submittedDate: new Date('2026-11-01'), completionDate: null },
					{ submittedDate: null, completionDate: new Date('2026-10-01') }
				]
			}
		});
		assert.equal(website, 'www.portal-gw3-resubmission.example');
	});

	it('shows the address saved in Manage instead of an unsubmitted Portal Gateway 3 website', () => {
		const website = resolveExaminationWebsite({
			examinationInfo: { examinationWebsite: 'www.manage.example', examinationWebsiteUrl: null },
			gateway3Info: {
				examinationWebsiteUrl: 'www.portal-gw3-draft.example',
				submissions: [{ submittedDate: null, completionDate: null }]
			}
		});
		assert.equal(website, 'www.manage.example');
	});

	it('falls back to the address saved in Manage when the Portal has not submitted one', () => {
		const website = resolveExaminationWebsite({
			examinationInfo: { examinationWebsite: 'www.manage.example', examinationWebsiteUrl: null },
			gateway3Info: { examinationWebsiteUrl: null }
		});
		assert.equal(website, 'www.manage.example');
	});

	it('hides the Portal examination website while the LPA is still completing the examination journey', () => {
		for (const status of ['ready-to-start', 'in-progress']) {
			const website = resolveExaminationWebsite({
				examinationInfo: { examinationWebsite: null, examinationWebsiteUrl: 'www.portal-exam-draft.example', status },
				gateway3Info: null
			});
			assert.equal(website, null, status);
		}
	});

	it('shows the Portal examination website once the LPA has submitted the examination', () => {
		for (const status of ['submitted', 'in-examination', 'paused', 'report-issued', 'plan-adopted']) {
			const website = resolveExaminationWebsite({
				examinationInfo: { examinationWebsite: null, examinationWebsiteUrl: 'www.portal-exam.example', status },
				gateway3Info: null
			});
			assert.equal(website, 'www.portal-exam.example', status);
		}
	});

	it('falls back to the submitted Gateway 3 website, then Manage, while the examination is in progress', () => {
		const submittedGateway3 = {
			examinationWebsiteUrl: 'www.portal-gw3.example',
			submissions: [{ submittedDate: new Date('2026-12-01'), completionDate: null }]
		};
		const inProgress = {
			examinationWebsite: 'www.manage.example',
			examinationWebsiteUrl: 'www.portal-exam-draft.example',
			status: 'in-progress'
		};

		assert.equal(
			resolveExaminationWebsite({ examinationInfo: inProgress, gateway3Info: submittedGateway3 }),
			'www.portal-gw3.example'
		);
		assert.equal(resolveExaminationWebsite({ examinationInfo: inProgress, gateway3Info: null }), 'www.manage.example');
	});

	it('ignores blank values and trims the address', () => {
		const website = resolveExaminationWebsite({
			examinationInfo: { examinationWebsite: '  www.manage.example  ', examinationWebsiteUrl: '   ' },
			gateway3Info: { examinationWebsiteUrl: '' }
		});
		assert.equal(website, 'www.manage.example');
	});

	it('returns null when no address has been saved anywhere', () => {
		assert.equal(resolveExaminationWebsite({ examinationInfo: null, gateway3Info: null }), null);
		assert.equal(resolveExaminationWebsite({}), null);
	});
});

describe('syncPortalExaminationWebsite', () => {
	const createDb = () => ({
		examinationInfo: { updateMany: mock.fn(async () => ({ count: 1 })) },
		gateway3Info: { updateMany: mock.fn(async () => ({ count: 1 })) }
	});

	it('updates the website only where the Portal has already submitted one', async () => {
		const db = createDb();

		await syncPortalExaminationWebsite(db as any, 'case-id', '  www.changed-in-manage.example  ');

		const expectedQuery = {
			where: { caseId: 'case-id', examinationWebsiteUrl: { not: null } },
			data: { examinationWebsiteUrl: 'www.changed-in-manage.example' }
		};
		assert.deepEqual(db.examinationInfo.updateMany.mock.calls[0].arguments, [expectedQuery]);
		assert.deepEqual(db.gateway3Info.updateMany.mock.calls[0].arguments, [expectedQuery]);
	});

	it('does not touch the Portal answers when there is no website to save', async () => {
		const db = createDb();

		await syncPortalExaminationWebsite(db as any, 'case-id', '   ');
		await syncPortalExaminationWebsite(db as any, 'case-id', undefined);

		assert.equal(db.examinationInfo.updateMany.mock.callCount(), 0);
		assert.equal(db.gateway3Info.updateMany.mock.callCount(), 0);
	});
});
