// @ts-nocheck

import assert from 'node:assert';
import { describe, it, mock } from 'node:test';
import {
	DOCUMENT_SET_ID,
	gateway2SetIds,
	gateway3SetIds
} from '@pins/local-plans-database/src/seed/static-data/ids/document-set.ts';
import {
	EXAMINATION_STATUS_ID,
	GATEWAY_3_DECISION_ID,
	GATEWAY_3_STATUS
} from '@pins/local-plans-database/src/seed/static-data/ids/index.ts';
import { PortalService, derivePlanProgress } from './service.ts';
import { STAGE, STATUS } from './types.ts';

function buildCase(overrides = {}) {
	return {
		reference: 'PLAN-941623',
		planTitle: 'Real local plan',
		documents: [],
		lpas: [
			{ lpaName: 'Southampton City Council', lpaCode: 'SOTON' },
			{ lpaName: 'Romsey Town Council', lpaCode: 'ROMSEY' }
		],
		gateway1Info: {
			expectedGateway1Date: new Date('2026-05-07T12:00:00.000Z'),
			completedGateway1Date: null
		},
		gateway2Info: {
			expectedDate: new Date('2026-07-21T12:00:00.000Z'),
			actualDate: null,
			reportIssuedDate: null
		},
		gateway3Info: {
			expectedDate: new Date('2026-08-01T12:00:00.000Z'),
			actualDate: null,
			frontOfficeStatus: GATEWAY_3_STATUS.CANNOT_START_YET,
			submissions: [
				{
					decision: null,
					completionDate: null
				}
			]
		},
		examinationInfo: {
			expectedSubmissionForExaminationDate: new Date('2026-09-01T12:00:00.000Z'),
			submissionForExaminationDate: null,
			soundUnsoundDate: null,
			adoptionDate: null,
			status: 'cannot-start-yet',
			statusLookup: { displayName: 'Cannot start yet' },
			planPauseHistory: []
		},
		documents: [],
		...overrides
	};
}

function buildGateway2ReportDocument(dateCreated = new Date('2026-09-02T12:00:00.000Z')) {
	return {
		guid: 'document-guid-1',
		name: 'Gateway 2 report',
		documentSetId: DOCUMENT_SET_ID.G2_REPORT,
		createdAt: new Date('2026-09-01T12:00:00.000Z'),
		isDeleted: false,
		isTemp: false,
		latestDocumentVersion: {
			originalFilename: 'gateway-2-report.pdf',
			fileName: 'stored-gateway-2-report.pdf',
			dateCreated,
			isDeleted: false
		}
	};
}

function buildService(caseRecords = []) {
	return {
		db: {
			case: {
				findMany: mock.fn(async () => caseRecords)
			}
		}
	};
}

describe('PortalService', () => {
	it('uses a portal-specific session cookie name', () => {
		assert.deepStrictEqual(PortalService.prototype.otherSessionOptions, { name: 'portal' });
	});

	describe('derivePlanProgress', () => {
		it('returns Gateway 2 ready to start', () => {
			assert.deepStrictEqual(derivePlanProgress(buildCase()), {
				stage: STAGE.Gateway2,
				status: STATUS.ReadyToStart
			});
		});

		it('returns Gateway 2 under review when actualDate is set but report not yet issued', () => {
			assert.deepStrictEqual(
				derivePlanProgress(
					buildCase({
						gateway2Info: {
							expectedDate: new Date('2026-07-21T12:00:00.000Z'),
							actualDate: new Date('2026-08-15T12:00:00.000Z'),
							reportIssuedDate: null
						}
					})
				),
				{
					stage: STAGE.Gateway2,
					status: STATUS.UnderReview
				}
			);
		});

		it('returns Gateway 2 in progress when a submission document has been created', () => {
			assert.deepStrictEqual(
				derivePlanProgress(
					buildCase({
						documents: [{ documentSetId: DOCUMENT_SET_ID.G2_COVER_LETTER }]
					})
				),
				{
					stage: STAGE.Gateway2,
					status: STATUS.InProgress
				}
			);
		});

		it('returns Gateway 2 ready to start when the Gateway 2 report has been issued but not uploaded', () => {
			assert.deepStrictEqual(
				derivePlanProgress(
					buildCase({
						gateway2Info: {
							expectedDate: new Date('2026-07-21T12:00:00.000Z'),
							actualDate: null,
							reportIssuedDate: new Date('2026-09-01T12:00:00.000Z')
						}
					})
				),
				{
					stage: STAGE.Gateway2,
					status: STATUS.ReadyToStart
				}
			);
		});

		it('returns Gateway 2 ready to start when the Gateway 2 report has been uploaded but not issued', () => {
			assert.deepStrictEqual(
				derivePlanProgress(
					buildCase({
						documents: [buildGateway2ReportDocument()]
					})
				),
				{
					stage: STAGE.Gateway2,
					status: STATUS.ReadyToStart
				}
			);
		});

		it('returns Gateway 3 ready to start when the Gateway 2 report has been issued and uploaded', () => {
			assert.deepStrictEqual(
				derivePlanProgress(
					buildCase({
						gateway2Info: {
							expectedDate: new Date('2026-07-21T12:00:00.000Z'),
							actualDate: null,
							reportIssuedDate: new Date('2026-09-01T12:00:00.000Z')
						},
						documents: [buildGateway2ReportDocument()]
					})
				),
				{
					stage: STAGE.Gateway3,
					status: STATUS.ReadyToStart
				}
			);
		});

		it('returns Gateway 3 in progress when the persisted status flag is IN_PROGRESS', () => {
			assert.deepStrictEqual(
				derivePlanProgress(
					buildCase({
						gateway2Info: {
							expectedDate: new Date('2026-07-21T12:00:00.000Z'),
							actualDate: null,
							reportIssuedDate: new Date('2026-09-01T12:00:00.000Z')
						},
						gateway3Info: {
							expectedDate: new Date('2026-08-01T12:00:00.000Z'),
							actualDate: null,
							frontOfficeStatus: GATEWAY_3_STATUS.IN_PROGRESS,
							submissions: [{ decision: null, completionDate: null }]
						},
						documents: [buildGateway2ReportDocument()]
					})
				),
				{
					stage: STAGE.Gateway3,
					status: STATUS.InProgress
				}
			);
		});

		it('returns Gateway 3 under review when actualDate is set but the decision is not complete', () => {
			assert.deepStrictEqual(
				derivePlanProgress(
					buildCase({
						gateway3Info: {
							expectedDate: new Date('2026-08-01T12:00:00.000Z'),
							actualDate: new Date('2026-10-01T12:00:00.000Z'),
							submissions: [{ decision: null, completionDate: null }]
						}
					})
				),
				{
					stage: STAGE.Gateway3,
					status: STATUS.UnderReview
				}
			);
		});

		it('returns Gateway 3 resubmission required when a resubmission has been requested but not sent', () => {
			assert.deepStrictEqual(
				derivePlanProgress(
					buildCase({
						gateway3Info: {
							expectedDate: new Date('2026-08-01T12:00:00.000Z'),
							actualDate: new Date('2026-10-01T12:00:00.000Z'),
							submissions: [
								{
									decision: GATEWAY_3_DECISION_ID.RESUBMISSION_REQUIRED,
									completionDate: new Date('2026-10-15T12:00:00.000Z')
								},
								{ decision: null, completionDate: null }
							]
						}
					})
				),
				{
					stage: STAGE.Gateway3,
					status: STATUS.ResubmissionRequired
				}
			);
		});

		it('returns Gateway 3 under review when a requested resubmission has been sent', () => {
			assert.deepStrictEqual(
				derivePlanProgress(
					buildCase({
						gateway3Info: {
							expectedDate: new Date('2026-08-01T12:00:00.000Z'),
							actualDate: new Date('2026-10-20T12:00:00.000Z'),
							submissions: [
								{
									decision: GATEWAY_3_DECISION_ID.RESUBMISSION_REQUIRED,
									completionDate: new Date('2026-10-15T12:00:00.000Z')
								},
								{ decision: null, completionDate: null }
							]
						}
					})
				),
				{
					stage: STAGE.Gateway3,
					status: STATUS.UnderReview
				}
			);
		});

		it('returns Examination ready to start when Gateway 3 has been completed', () => {
			assert.deepStrictEqual(
				derivePlanProgress(
					buildCase({
						gateway3Info: {
							actualDate: null,
							submissions: [
								{
									decision: GATEWAY_3_DECISION_ID.PROCEED_TO_EXAMINATION,
									completionDate: new Date('2026-12-01T12:00:00.000Z')
								}
							]
						}
					})
				),
				{
					stage: STAGE.Examination,
					status: STATUS.ReadyToStart
				}
			);
		});

		it('returns Gateway 3 under review when resubmission has been submitted but not yet assessed', () => {
			// After the LPA resubmits, actualDate is updated (to after the rejected
			// submission's completionDate) but the pending submission's completionDate
			// stays null — the BO sets completionDate when issuing a decision.
			assert.deepStrictEqual(
				derivePlanProgress(
					buildCase({
						gateway2Info: {
							expectedDate: new Date('2026-07-21T12:00:00.000Z'),
							actualDate: new Date('2026-07-21T12:00:00.000Z'),
							reportIssuedDate: new Date('2026-09-01T12:00:00.000Z')
						},
						gateway3Info: {
							actualDate: new Date('2026-10-05T12:00:00.000Z'),
							submissions: [
								{
									completionDate: new Date('2026-10-01T12:00:00.000Z'),
									decision: GATEWAY_3_DECISION_ID.RESUBMISSION_REQUIRED
								},
								{
									completionDate: null,
									decision: null
								}
							]
						},
						documents: [buildGateway2ReportDocument()]
					})
				),
				{
					stage: STAGE.Gateway3,
					status: STATUS.UnderReview
				}
			);
		});

		it('returns Gateway 3 under review when the LPA resubmission has a submittedDate but no BO decision yet', () => {
			// After the LPA submits a resubmission, the submission record gets a
			// submittedDate (not completionDate — that is set by the BO).
			// The plan must remain at Gateway 3 / Under review, NOT jump to Examination.
			assert.deepStrictEqual(
				derivePlanProgress(
					buildCase({
						gateway2Info: {
							expectedDate: new Date('2026-07-21T12:00:00.000Z'),
							actualDate: new Date('2026-07-21T12:00:00.000Z'),
							reportIssuedDate: new Date('2026-09-01T12:00:00.000Z')
						},
						gateway3Info: {
							actualDate: new Date('2026-10-20T12:00:00.000Z'),
							submissions: [
								{
									completionDate: new Date('2026-10-01T12:00:00.000Z'),
									decision: GATEWAY_3_DECISION_ID.RESUBMISSION_REQUIRED
								},
								{
									submittedDate: new Date('2026-10-20T12:00:00.000Z'),
									completionDate: null,
									decision: null
								}
							]
						},
						documents: [buildGateway2ReportDocument()]
					})
				),
				{
					stage: STAGE.Gateway3,
					status: STATUS.UnderReview
				}
			);
		});

		it('returns Gateway 3 resubmission required when awaiting LPA resubmission', () => {
			assert.deepStrictEqual(
				derivePlanProgress(
					buildCase({
						gateway2Info: {
							expectedDate: new Date('2026-07-21T12:00:00.000Z'),
							actualDate: new Date('2026-07-21T12:00:00.000Z'),
							reportIssuedDate: new Date('2026-09-01T12:00:00.000Z')
						},
						gateway3Info: {
							actualDate: null,
							submissions: [
								{
									decision: GATEWAY_3_DECISION_ID.RESUBMISSION_REQUIRED,
									completionDate: new Date('2026-10-01T12:00:00.000Z')
								},
								{
									decision: null,
									completionDate: null
								}
							]
						},
						documents: [buildGateway2ReportDocument()]
					})
				),
				{
					stage: STAGE.Gateway3,
					status: STATUS.ResubmissionRequired
				}
			);
		});
	});

	describe('getPlans', () => {
		for (const { label, lpas, expected } of [
			{ label: 'no authorities', lpas: [], expected: [] },
			{
				label: 'one authority',
				lpas: [{ lpaName: 'Alpha Council', lpaCode: 'ALPHA' }],
				expected: ['Alpha Council']
			},
			{
				label: 'multiple authorities in database order',
				lpas: [
					{ lpaName: 'Alpha Council', lpaCode: 'ALPHA' },
					{ lpaName: 'Beta Council', lpaCode: 'BETA' },
					{ lpaName: 'Gamma Council', lpaCode: 'GAMMA' }
				],
				expected: ['Alpha Council', 'Beta Council', 'Gamma Council']
			},
			{
				label: 'missing and empty authority names',
				lpas: [
					{ lpaName: null, lpaCode: 'ALPHA' },
					{ lpaName: '', lpaCode: 'BETA' }
				],
				expected: ['ALPHA', 'BETA']
			}
		]) {
			it(`maps lpaNames for ${label}`, async () => {
				const service = buildService([buildCase({ lpas })]);
				const plans = await PortalService.prototype.getPlans.call(service, 'user@example.com');
				assert.strictEqual(plans.length, 1);
				assert.deepStrictEqual(plans[0].lpaNames, expected);
			});
		}

		it('uses the timetabled expected dates even after actual, report and decision dates are set', async () => {
			const service = buildService([
				buildCase({
					gateway2Info: {
						expectedDate: new Date('2026-07-21T12:00:00.000Z'),
						actualDate: new Date('2026-08-15T12:00:00.000Z'),
						reportIssuedDate: new Date('2026-09-01T12:00:00.000Z')
					},
					gateway3Info: {
						expectedDate: new Date('2026-08-01T12:00:00.000Z'),
						actualDate: new Date('2026-10-01T12:00:00.000Z'),
						frontOfficeStatus: GATEWAY_3_STATUS.CANNOT_START_YET,
						submissions: [{ decision: null, completionDate: new Date('2026-10-15T12:00:00.000Z') }]
					},
					examinationInfo: {
						expectedSubmissionForExaminationDate: new Date('2026-09-01T12:00:00.000Z'),
						submissionForExaminationDate: new Date('2026-10-21T12:00:00.000Z'),
						status: 'submitted',
						statusLookup: { displayName: 'Submitted' }
					}
				})
			]);
			const plans = await PortalService.prototype.getPlans.call(service, 'user@example.com');
			assert.strictEqual(plans.length, 1);
			assert.strictEqual(plans[0].dates.G2, '21 July 2026');
			assert.strictEqual(plans[0].dates.G3, '1 August 2026');
			assert.strictEqual(plans[0].dates.E, '1 September 2026');
		});

		it('shows Not set when a timetabled date is missing', async () => {
			const service = buildService([
				buildCase({
					gateway2Info: { expectedDate: null, actualDate: new Date('2026-08-15T12:00:00.000Z'), reportIssuedDate: null }
				})
			]);
			const plans = await PortalService.prototype.getPlans.call(service, 'user@example.com');
			assert.strictEqual(plans[0].dates.G2, 'Not set');
		});

		it('loads plans from the database for the signed-in email', async () => {
			const service = buildService([buildCase()]);

			const plans = await PortalService.prototype.getPlans.call(service, 'user@example.com');

			assert.deepStrictEqual(service.db.case.findMany.mock.calls[0].arguments[0], {
				where: {
					deletedDate: null,
					OR: [{ email: 'user@example.com' }, { contacts: { some: { email: 'user@example.com' } } }]
				},
				include: {
					gateway1Info: {
						select: {
							expectedGateway1Date: true,
							completedGateway1Date: true
						}
					},
					gateway2Info: {
						select: {
							expectedDate: true,
							actualDate: true,
							reportIssuedDate: true
						}
					},
					gateway3Info: {
						select: {
							expectedDate: true,
							actualDate: true,
							frontOfficeStatus: true,
							submissions: true
						}
					},
					examinationInfo: {
						select: {
							expectedSubmissionForExaminationDate: true,
							submissionForExaminationDate: true,
							adoptionDate: true,
							soundUnsoundDate: true,
							status: true,
							examiningInspectors: {
								orderBy: [{ createdDate: 'asc' }, { id: 'asc' }],
								select: { examiningInspector: true }
							},
							planPauseHistory: {
								select: {
									createdAt: true,
									planPauseDate: true,
									planPauseEndDate: true
								},
								orderBy: { createdAt: 'desc' }
							},
							statusLookup: {
								select: { displayName: true }
							}
						}
					},
					lpas: {
						select: { lpaCode: true, lpaName: true },
						orderBy: {
							lpaName: 'asc'
						}
					},
					documents: {
						where: {
							documentSetId: {
								in: [...gateway2SetIds, ...gateway3SetIds]
							}
						},
						orderBy: {
							createdAt: 'asc'
						},
						select: {
							guid: true,
							name: true,
							documentSetId: true,
							createdAt: true,
							isDeleted: true,
							isTemp: true,
							latestDocumentVersion: {
								select: {
									originalFilename: true,
									fileName: true,
									dateCreated: true,
									isDeleted: true
								}
							}
						}
					}
				},
				orderBy: {
					createdAt: 'desc'
				}
			});
			assert.strictEqual(plans.length, 1);
			assert.strictEqual(plans[0].refNum, 'PLAN-941623');
			assert.strictEqual(plans[0].title, 'Real local plan');
			assert.deepStrictEqual(plans[0].lpaNames, ['Southampton City Council', 'Romsey Town Council']);
			assert.strictEqual(plans[0].leadLPA, 'Southampton City Council');
			assert.strictEqual(plans[0].linkedLPA, 'Romsey Town Council');
			assert.strictEqual(plans[0].stage, STAGE.Gateway2);
			assert.strictEqual(plans[0].status, STATUS.ReadyToStart);
			assert.strictEqual(plans[0].dates.G1, '7 May 2026');
			assert.strictEqual(plans[0].dates.G2, '21 July 2026');
			assert.strictEqual(plans[0].dates.G3, '1 August 2026');
			assert.strictEqual(plans[0].dates.E, '1 September 2026');
		});

		it('keeps Gateway 2 report issued-only cases at Gateway 2', async () => {
			const service = buildService([
				buildCase({
					gateway2Info: {
						expectedDate: new Date('2026-07-21T12:00:00.000Z'),
						actualDate: null,
						reportIssuedDate: new Date('2026-09-01T12:00:00.000Z')
					}
				})
			]);

			const plans = await PortalService.prototype.getPlans.call(service, 'user@example.com');

			assert.strictEqual(plans[0].stage, STAGE.Gateway2);
			assert.strictEqual(plans[0].status, STATUS.ReadyToStart);
			assert.strictEqual(plans[0].dates.G2, '21 July 2026');
		});

		it('keeps Gateway 2 report uploaded-only cases at Gateway 2', async () => {
			const service = buildService([
				buildCase({
					documents: [buildGateway2ReportDocument()]
				})
			]);

			const plans = await PortalService.prototype.getPlans.call(service, 'user@example.com');

			assert.strictEqual(plans[0].stage, STAGE.Gateway2);
			assert.strictEqual(plans[0].status, STATUS.ReadyToStart);
			assert.strictEqual(plans[0].dates.G2, '21 July 2026');
		});

		it('maps Gateway 2 report issued and uploaded cases to Gateway 3 plans', async () => {
			const service = buildService([
				buildCase({
					gateway2Info: {
						expectedDate: new Date('2026-07-21T12:00:00.000Z'),
						actualDate: null,
						reportIssuedDate: new Date('2026-09-01T12:00:00.000Z')
					},
					documents: [buildGateway2ReportDocument()]
				})
			]);

			const plans = await PortalService.prototype.getPlans.call(service, 'user@example.com');

			assert.strictEqual(plans[0].stage, STAGE.Gateway3);
			assert.strictEqual(plans[0].status, STATUS.ReadyToStart);
			assert.strictEqual(plans[0].dates.G2, '21 July 2026');
			assert.deepStrictEqual(plans[0].gateway2ReportFiles, [
				{
					fileName: 'gateway-2-report.pdf',
					documentGuid: 'document-guid-1',
					dateCreated: new Date('2026-09-02T12:00:00.000Z')
				}
			]);
		});

		it('does not expose a temporary report or unlock Gateway 3 when only the issue date is saved', async () => {
			const service = buildService([
				buildCase({
					gateway2Info: {
						expectedDate: null,
						actualDate: new Date('2026-09-01T12:00:00.000Z'),
						reportIssuedDate: new Date('2026-09-02T12:00:00.000Z')
					},
					documents: [{ ...buildGateway2ReportDocument(), isTemp: true }]
				})
			]);

			const [plan] = await PortalService.prototype.getPlans.call(service, 'user@example.com');

			assert.strictEqual(plan.stage, STAGE.Gateway2);
			assert.strictEqual(plan.status, STATUS.UnderReview);
			assert.deepStrictEqual(plan.gateway2ReportFiles, []);
		});

		it('keeps the issued report visible but hides an additional report until it is confirmed', async () => {
			const issuedReport = buildGateway2ReportDocument();
			const additionalReport = {
				...buildGateway2ReportDocument(),
				guid: 'additional-report',
				isTemp: true,
				latestDocumentVersion: {
					...issuedReport.latestDocumentVersion,
					originalFilename: 'additional-report.pdf'
				}
			};
			const service = buildService([
				buildCase({
					gateway2Info: { expectedDate: null, actualDate: null, reportIssuedDate: new Date('2026-09-01') },
					documents: [issuedReport, additionalReport]
				})
			]);

			const [before] = await PortalService.prototype.getPlans.call(service, 'user@example.com');
			assert.strictEqual(before.stage, STAGE.Gateway3);
			assert.deepStrictEqual(
				before.gateway2ReportFiles.map((file) => file.fileName),
				['gateway-2-report.pdf']
			);

			additionalReport.isTemp = false;
			const [after] = await PortalService.prototype.getPlans.call(service, 'user@example.com');
			assert.deepStrictEqual(
				after.gateway2ReportFiles.map((file) => file.fileName),
				['gateway-2-report.pdf', 'additional-report.pdf']
			);
		});

		it('maps a submitted Gateway 3 plan to Under review using its timetabled date', async () => {
			const actualDate = new Date('2026-10-01T12:00:00.000Z');
			const service = buildService([
				buildCase({
					gateway3Info: {
						expectedDate: new Date('2026-08-01T12:00:00.000Z'),
						actualDate,
						submissions: [{ decision: null, completionDate: null }]
					}
				})
			]);

			const plans = await PortalService.prototype.getPlans.call(service, 'user@example.com');

			assert.strictEqual(plans[0].stage, STAGE.Gateway3);
			assert.strictEqual(plans[0].status, STATUS.UnderReview);
			assert.strictEqual(plans[0].dates.G3, '1 August 2026');
			assert.strictEqual(plans[0].submittedDates.G3, '1 October 2026');
		});

		it('maps gateway3SubmissionCount from the number of Gateway 3 submission rows', async () => {
			const service = buildService([
				buildCase({
					gateway3Info: {
						expectedDate: new Date('2026-08-01T12:00:00.000Z'),
						actualDate: new Date('2026-07-20T12:00:00.000Z'),
						frontOfficeStatus: GATEWAY_3_STATUS.UNDER_REVIEW,
						submissions: [
							{
								decision: GATEWAY_3_DECISION_ID.RESUBMISSION_REQUIRED,
								completionDate: new Date('2026-06-25T12:00:00.000Z'),
								submittedDate: null
							},
							{
								decision: null,
								completionDate: null,
								submittedDate: new Date('2026-07-20T12:00:00.000Z')
							}
						]
					}
				})
			]);

			const [plan] = await PortalService.prototype.getPlans.call(service, 'user@example.com');

			assert.strictEqual(plan.gateway3SubmissionCount, 2);
			assert.strictEqual(plan.status, STATUS.UnderReview);
		});

		it('maps gateway3SubmissionCount to 0 when there is no Gateway 3 info', async () => {
			const service = buildService([buildCase({ gateway3Info: null })]);

			const [plan] = await PortalService.prototype.getPlans.call(service, 'user@example.com');

			assert.strictEqual(plan.gateway3SubmissionCount, 0);
		});

		it('uses the latest Gateway 3 resubmission date instead of the original submission date', async () => {
			const service = buildService([
				buildCase({
					gateway3Info: {
						expectedDate: new Date('2026-08-01T12:00:00.000Z'),
						actualDate: new Date('2026-10-01T12:00:00.000Z'),
						submissions: [
							{
								decision: GATEWAY_3_DECISION_ID.RESUBMISSION_REQUIRED,
								submittedDate: new Date('2026-10-01T12:00:00.000Z'),
								completionDate: new Date('2026-10-15T12:00:00.000Z')
							},
							{ decision: null, completionDate: null, submittedDate: new Date('2026-10-20T12:00:00.000Z') }
						]
					}
				})
			]);

			const [plan] = await PortalService.prototype.getPlans.call(service, 'user@example.com');

			assert.strictEqual(plan.stage, STAGE.Gateway3);
			assert.strictEqual(plan.status, STATUS.UnderReview);
			assert.strictEqual(plan.submittedDates.G3, '20 October 2026');
			assert.strictEqual(plan.completedDates.G3, null);
		});

		it('maps actual submitted and completed dates for each submitted stage', async () => {
			const service = buildService([
				buildCase({
					gateway2Info: {
						expectedDate: new Date('2026-07-21T12:00:00.000Z'),
						actualDate: new Date('2026-08-15T12:00:00.000Z'),
						reportIssuedDate: new Date('2026-09-02T12:00:00.000Z')
					},
					gateway3Info: {
						expectedDate: new Date('2026-08-01T12:00:00.000Z'),
						actualDate: new Date('2026-09-05T12:00:00.000Z'),
						frontOfficeStatus: GATEWAY_3_STATUS.COMPLETED,
						submissions: [
							{
								decision: GATEWAY_3_DECISION_ID.PROCEED_TO_EXAMINATION,
								submittedDate: new Date('2026-09-05T12:00:00.000Z'),
								completionDate: new Date('2026-09-10T12:00:00.000Z')
							}
						]
					},
					examinationInfo: {
						expectedSubmissionForExaminationDate: new Date('2026-09-15T12:00:00.000Z'),
						submissionForExaminationDate: new Date('2026-09-18T12:00:00.000Z'),
						adoptionDate: null,
						soundUnsoundDate: null,
						status: EXAMINATION_STATUS_ID.SUBMITTED,
						statusLookup: { displayName: 'Submitted' }
					}
				})
			]);

			const [plan] = await PortalService.prototype.getPlans.call(service, 'user@example.com');

			assert.deepStrictEqual(plan.submittedDates, {
				G2: '15 August 2026',
				G3: '5 September 2026',
				E: '18 September 2026'
			});
			assert.deepStrictEqual(plan.completedDates, {
				G2: '2 September 2026',
				G3: '10 September 2026'
			});
		});

		it('maps a stored Report issued examination status using the BO issue date', async () => {
			const reportIssuedDate = new Date('2026-10-20T12:00:00.000Z');
			const service = buildService([
				buildCase({
					gateway3Info: {
						expectedDate: new Date('2026-08-01T12:00:00.000Z'),
						actualDate: new Date('2026-09-01T12:00:00.000Z'),
						frontOfficeStatus: GATEWAY_3_STATUS.COMPLETED,
						submissions: [
							{
								decision: GATEWAY_3_DECISION_ID.PROCEED_TO_EXAMINATION,
								completionDate: new Date('2026-09-10T12:00:00.000Z')
							}
						]
					},
					examinationInfo: {
						expectedSubmissionForExaminationDate: new Date('2026-09-15T12:00:00.000Z'),
						submissionForExaminationDate: new Date('2026-09-18T12:00:00.000Z'),
						soundUnsoundDate: reportIssuedDate,
						status: EXAMINATION_STATUS_ID.REPORT_ISSUED,
						statusLookup: { displayName: 'Report issued' }
					}
				})
			]);

			const plans = await PortalService.prototype.getPlans.call(service, 'user@example.com');

			assert.strictEqual(plans[0].examinationStatus, EXAMINATION_STATUS_ID.REPORT_ISSUED);
			assert.strictEqual(plans[0].examinationStatusLabel, 'Report issued');
			assert.strictEqual(plans[0].dates.E, '20 October 2026');
		});

		it('maps a submitted examination with an assigned inspector to In examination', async () => {
			const service = buildService([
				buildCase({
					gateway3Info: {
						submissions: [
							{ decision: GATEWAY_3_DECISION_ID.PROCEED_TO_EXAMINATION, completionDate: new Date('2026-09-10') }
						]
					},
					examinationInfo: {
						status: EXAMINATION_STATUS_ID.SUBMITTED,
						statusLookup: { displayName: 'Submitted' },
						examiningInspectors: [{ examiningInspector: 'inspector-id' }],
						submissionForExaminationDate: new Date('2026-09-18')
					}
				})
			]);

			const [plan] = await PortalService.prototype.getPlans.call(service, 'user@example.com');

			assert.strictEqual(plan.stage, STAGE.Examination);
			assert.strictEqual(plan.examinationStatus, EXAMINATION_STATUS_ID.IN_EXAMINATION);
			assert.strictEqual(plan.examinationStatusLabel, 'In examination');
			assert.strictEqual(plan.submittedDates.E, '18 September 2026');
		});

		for (const { label, restartDate, expectedStatus, expectedPause } of [
			{
				label: 'without a restart date',
				restartDate: null,
				expectedStatus: EXAMINATION_STATUS_ID.PAUSED,
				expectedPause: { startDate: '15 November 2020', restartDate: null }
			},
			{
				label: 'until a future restart date elapses',
				restartDate: new Date('2999-11-20T00:00:00.000Z'),
				expectedStatus: EXAMINATION_STATUS_ID.PAUSED,
				expectedPause: { startDate: '15 November 2020', restartDate: '20 November 2999' }
			},
			{
				label: 'as its pre-pause status after the restart date has elapsed',
				restartDate: new Date('2020-11-20T00:00:00.000Z'),
				expectedStatus: EXAMINATION_STATUS_ID.IN_EXAMINATION,
				expectedPause: null
			}
		]) {
			it(`maps an examination ${label}`, async () => {
				const service = buildService([
					buildCase({
						examinationInfo: {
							expectedSubmissionForExaminationDate: new Date('2026-09-15T12:00:00.000Z'),
							submissionForExaminationDate: new Date('2026-09-18T12:00:00.000Z'),
							soundUnsoundDate: null,
							adoptionDate: null,
							status: EXAMINATION_STATUS_ID.IN_EXAMINATION,
							statusLookup: { displayName: 'In examination' },
							planPauseHistory: [
								{
									createdAt: new Date('2020-11-15T12:00:00.000Z'),
									planPauseDate: new Date('2020-11-15T00:00:00.000Z'),
									planPauseEndDate: restartDate
								}
							]
						}
					})
				]);

				const [plan] = await PortalService.prototype.getPlans.call(service, 'user@example.com');

				assert.equal(plan.examinationStatus, expectedStatus);
				assert.equal(
					plan.examinationStatusLabel,
					expectedStatus === EXAMINATION_STATUS_ID.PAUSED ? 'Paused' : 'In examination'
				);
				assert.deepEqual(plan.pause, expectedPause);
			});
		}

		it('maps an open Gateway 3 resubmission to Resubmission required using the timetabled date', async () => {
			const service = buildService([
				buildCase({
					gateway3Info: {
						expectedDate: new Date('2026-08-01T12:00:00.000Z'),
						actualDate: new Date('2026-10-01T12:00:00.000Z'),
						submissions: [
							{
								decision: GATEWAY_3_DECISION_ID.RESUBMISSION_REQUIRED,
								completionDate: new Date('2026-10-15T12:00:00.000Z')
							},
							{ decision: null, completionDate: null }
						]
					}
				})
			]);

			const plans = await PortalService.prototype.getPlans.call(service, 'user@example.com');

			assert.strictEqual(plans[0].stage, STAGE.Gateway3);
			assert.strictEqual(plans[0].status, STATUS.ResubmissionRequired);
			assert.strictEqual(plans[0].dates.G3, '1 August 2026');
			assert.strictEqual(plans[0].submittedDates.G3, null);
			assert.strictEqual(plans[0].completedDates.G3, null);
		});

		for (const { status, adoptionDate, soundUnsoundDate, submissionDate, expectedDate } of [
			{
				status: EXAMINATION_STATUS_ID.PLAN_ADOPTED,
				adoptionDate: new Date('2026-10-20'),
				soundUnsoundDate: null,
				submissionDate: new Date('2026-09-05'),
				expectedDate: '20 October 2026'
			},
			{
				status: EXAMINATION_STATUS_ID.PLAN_ADOPTED,
				adoptionDate: new Date('2026-10-27'),
				soundUnsoundDate: null,
				submissionDate: new Date('2026-09-05'),
				expectedDate: '27 October 2026'
			},
			{
				status: EXAMINATION_STATUS_ID.PLAN_ADOPTED,
				adoptionDate: null,
				soundUnsoundDate: null,
				submissionDate: new Date('2026-09-05'),
				expectedDate: 'Not set'
			},
			{
				status: EXAMINATION_STATUS_ID.REPORT_ISSUED,
				adoptionDate: null,
				soundUnsoundDate: new Date('2026-10-20'),
				submissionDate: new Date('2026-09-05'),
				expectedDate: '20 October 2026'
			},
			{
				status: EXAMINATION_STATUS_ID.IN_EXAMINATION,
				adoptionDate: null,
				soundUnsoundDate: null,
				submissionDate: new Date('2026-09-05'),
				expectedDate: '1 September 2026'
			},
			{
				status: EXAMINATION_STATUS_ID.READY_TO_START,
				adoptionDate: null,
				soundUnsoundDate: null,
				submissionDate: null,
				expectedDate: '1 September 2026'
			}
		]) {
			it(`maps ${status} with examination date ${expectedDate}`, async () => {
				const displayName =
					status === EXAMINATION_STATUS_ID.PLAN_ADOPTED
						? 'Plan adopted'
						: status === EXAMINATION_STATUS_ID.REPORT_ISSUED
							? 'Report issued'
							: 'Other status';
				const service = buildService([
					buildCase({
						gateway3Info: {
							submissions: [
								{ decision: GATEWAY_3_DECISION_ID.PROCEED_TO_EXAMINATION, completionDate: new Date('2026-08-01') }
							]
						},
						examinationInfo: {
							status,
							statusLookup: { displayName },
							adoptionDate,
							soundUnsoundDate,
							submissionForExaminationDate: submissionDate,
							expectedSubmissionForExaminationDate: new Date('2026-09-01')
						}
					})
				]);

				const [plan] = await PortalService.prototype.getPlans.call(service);

				assert.strictEqual(plan.stage, STAGE.Examination);
				assert.strictEqual(plan.examinationStatus, status);
				assert.strictEqual(plan.examinationStatusLabel, displayName);
				assert.strictEqual(plan.dates.E, expectedDate);
			});
		}

		it('maps missing info table dates to Not set', async () => {
			const service = buildService([
				buildCase({
					gateway1Info: null,
					gateway2Info: null,
					gateway3Info: null,
					examinationInfo: null
				})
			]);

			const plans = await PortalService.prototype.getPlans.call(service, 'user@example.com');

			assert.deepStrictEqual(plans[0].dates, {
				G1: 'Not set',
				G2: 'Not set',
				G3: 'Not set',
				E: 'Not set'
			});
		});

		it('queries non-deleted plans only when no signed-in email is supplied', async () => {
			const service = buildService([buildCase()]);

			await PortalService.prototype.getPlans.call(service);

			assert.deepStrictEqual(service.db.case.findMany.mock.calls[0].arguments[0].where, {
				deletedDate: null
			});
		});
	});
});
