import assert from 'node:assert';
import { describe, it, mock } from 'node:test';
import {
	buildGetJourneyResponseFromCase,
	buildGateway3CheckAnswersList,
	buildGateway3Middleware,
	buildGateway3ReportFilesViewData,
	buildSubmittedGateway3View,
	buildGuardDeclarationPage,
	buildGetDeclarationPage,
	buildPostDeclarationPage,
	buildGetSubmissionCompletePage,
	buildValidateGateway3Submission,
	handleMulterFileSizeError,
	redirectAfterCaseQuestionEdit,
	redirectAfterCyaEdit,
	setAsEditingFromCya,
	setGateway3ViewData,
	setGateway3ViewLocals,
	syncGateway3UploadAnswer,
	buildSaveDataToCase
} from './controller.ts';
import type { PortalService } from '#service';
import { SUBMISSION_FAILURE_VIEW_PATH, type SubmissionFailureViewData } from '../../static/error/submission-failure.ts';
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { GATEWAY_3_DECISION_ID, GATEWAY_3_STATUS } from '@pins/local-plans-database/src/seed/static-data/ids/index.ts';
import { JourneyResponse } from '@planning-inspectorate/dynamic-forms';
import { createJourney, JOURNEY_ID } from './journey.ts';
import { createGateway3Questions } from './questions.ts';

function buildMockDocumentSets() {
	const folderNames = [
		'proposed-local-plan',
		'map-of-policies',
		'statement-of-compliance',
		'statement-of-soundness',
		'consultation-engagement-summary',
		'scoping-consultation-summary',
		'consultation-content-evidence-summary',
		'consultation-proposed-plan-summary',
		'practical-arrangements-statement',
		'copies-of-representations',
		'supplementary-plans-statement',
		'environmental-report',
		'statement-of-reasons-determination',
		'representations-progress-summary',
		'gateway-2-issues-summary',
		'changes-since-consultation-statement',
		'other-documents'
	];
	return folderNames.map((folderName) => ({ id: `ds-${folderName}`, folderName }));
}

function buildMockService(caseRecord: unknown) {
	return {
		db: {
			case: {
				findUnique: mock.fn(async () => caseRecord)
			},
			documentSet: {
				findMany: async () => buildMockDocumentSets()
			},
			document: {
				findMany: async () => []
			}
		}
	} as unknown as PortalService;
}

function buildMockResponse() {
	const calls: { method: string; args: unknown[] }[] = [];
	const res = {
		status(code: number) {
			calls.push({ method: 'status', args: [code] });
			return res;
		},
		render(view: string, data: unknown) {
			calls.push({ method: 'render', args: [view, data] });
		},
		locals: {}
	} as unknown as Response;
	return { res, calls };
}

describe('setGateway3ViewLocals', () => {
	it('sets page title, heading, caption, back link, save link and status tag when case and plan reference exist', () => {
		const req = {
			currentCase: {
				planTitle: 'Test Local Plan',
				// UK midnight during BST falls on the previous UTC day.
				gateway3Info: { expectedDate: new Date('2026-06-11T23:00:00.000Z') }
			},
			params: { planReference: 'PLAN-003' }
		} as any;

		const locals: Record<string, unknown> = {};
		const res = { locals } as unknown as Response;

		setGateway3ViewLocals(req as unknown as Request, res);

		assert.strictEqual(locals.pageTitle, 'Gateway 3 submission');
		assert.strictEqual(locals.pageHeading, 'Gateway 3 submission');
		assert.strictEqual(locals.pageCaption, 'Test Local Plan');
		assert.strictEqual(locals.backLinkUrl, '/manage-local-plans/PLAN-003');
		assert.strictEqual(locals.saveAndComeBackUrl, '/manage-local-plans/PLAN-003');
		assert.strictEqual(locals.targetDate, '12 June 2026');
		assert.deepStrictEqual(locals.statusTag, { label: 'Ready to start', class: 'govuk-tag govuk-tag--green' });
	});

	it('does not set back link or save link when no plan reference', () => {
		const req = {
			currentCase: {
				planTitle: 'Test Local Plan'
			},
			params: {}
		} as any;

		const locals: Record<string, unknown> = {};
		const res = { locals } as unknown as Response;

		setGateway3ViewLocals(req as unknown as Request, res);

		assert.strictEqual(locals.pageTitle, 'Gateway 3 submission');
		assert.strictEqual(locals.backLinkUrl, undefined);
		assert.strictEqual(locals.saveAndComeBackUrl, undefined);
	});

	it('sets the Under review status tag when Gateway 3 has an actual date', () => {
		const req = {
			currentCase: {
				planTitle: 'Test Local Plan',
				gateway3Info: {
					expectedDate: new Date('2026-06-12T00:00:00.000Z'),
					actualDate: new Date('2026-10-01T12:00:00.000Z')
				}
			},
			params: { planReference: 'PLAN-003' }
		} as any;

		const locals: Record<string, unknown> = {};
		const res = { locals } as unknown as Response;

		setGateway3ViewLocals(req as unknown as Request, res);

		assert.deepStrictEqual(locals.statusTag, {
			label: 'Under review',
			class: 'govuk-tag govuk-tag--yellow'
		});
	});

	it('sets the In progress status tag when the persisted Gateway 3 status is IN_PROGRESS', () => {
		const req = {
			currentCase: {
				planTitle: 'Test Local Plan',
				gateway3Info: {
					expectedDate: new Date('2026-06-12T00:00:00.000Z'),
					frontOfficeStatus: GATEWAY_3_STATUS.IN_PROGRESS
				}
			},
			params: { planReference: 'PLAN-003' }
		} as any;

		const locals: Record<string, unknown> = {};
		const res = { locals } as unknown as Response;

		setGateway3ViewLocals(req as unknown as Request, res);

		assert.deepStrictEqual(locals.statusTag, {
			label: 'In progress',
			class: 'govuk-tag govuk-tag--blue'
		});
	});

	it('sets the Ready to start status tag when a Gateway 3 resubmission has been requested but not sent', () => {
		const req = {
			currentCase: {
				planTitle: 'Test Local Plan',
				gateway3Info: {
					expectedDate: new Date('2026-06-12T00:00:00.000Z'),
					actualDate: new Date('2026-10-01T12:00:00.000Z'),
					submissions: [
						{
							decision: GATEWAY_3_DECISION_ID.RESUBMISSION_REQUIRED,
							completionDate: new Date('2026-10-15T12:00:00.000Z')
						},
						{ decision: null, completionDate: null }
					]
				}
			},
			params: { planReference: 'PLAN-003' }
		} as any;

		const locals: Record<string, unknown> = {};
		const res = { locals } as unknown as Response;

		setGateway3ViewLocals(req as unknown as Request, res);

		assert.deepStrictEqual(locals.statusTag, {
			label: 'Ready to start',
			class: 'govuk-tag govuk-tag--green'
		});
	});

	it('does not set targetDate when case has no gateway3Info.expectedDate', () => {
		const req = {
			currentCase: {
				planTitle: 'Test Local Plan',
				gateway3Info: null
			},
			params: { planReference: 'PLAN-003' }
		} as any;

		const locals: Record<string, unknown> = {};
		const res = { locals } as unknown as Response;

		setGateway3ViewLocals(req as unknown as Request, res);

		assert.strictEqual(locals.targetDate, undefined);
	});
});

describe('buildGetJourneyResponseFromCase', () => {
	it('loads the case and calls next when a matching reference is found', async () => {
		const currentCase = { id: 'case-1', reference: 'PLAN-001', planTitle: 'Test' };
		const service = buildMockService(currentCase) as any;
		const handler = buildGetJourneyResponseFromCase(service);
		const req = { params: { planReference: 'PLAN-001' }, session: {} } as unknown as Request;
		const { res } = buildMockResponse();
		let called = false;
		const next = () => {
			called = true;
		};

		await handler(req, res, next as NextFunction);

		assert.strictEqual(called, true);
		assert.strictEqual((req as any).currentCase, currentCase);
		assert.ok(res.locals.journeyResponse);
		assert.deepStrictEqual(service.db.case.findUnique.mock.calls[0].arguments[0].where, {
			reference: 'PLAN-001'
		});
		assert.ok(
			service.db.case.findUnique.mock.calls[0].arguments[0].include.gateway3Info,
			'expected gateway3Info to be included'
		);
		assert.ok(
			service.db.case.findUnique.mock.calls[0].arguments[0].include.documents,
			'expected documents to be included'
		);
	});

	it('renders 404 when the plan reference is missing', async () => {
		const handler = buildGetJourneyResponseFromCase(buildMockService(null));
		const req = { params: {}, session: {} } as unknown as Request;
		const { res, calls } = buildMockResponse();

		await handler(req, res, () => {});

		assert.strictEqual(calls[0].method, 'status');
		assert.strictEqual(calls[0].args[0], 404);
		assert.strictEqual(calls[1].method, 'render');
		assert.strictEqual(calls[1].args[0], 'views/static/error/404-error');
	});

	it('renders 404 when no case matches the reference', async () => {
		const handler = buildGetJourneyResponseFromCase(buildMockService(null));
		const req = { params: { planReference: 'PLAN-UNKNOWN' }, session: {} } as unknown as Request;
		const { res, calls } = buildMockResponse();

		await handler(req, res, () => {});

		assert.strictEqual(calls[0].method, 'status');
		assert.strictEqual(calls[0].args[0], 404);
		assert.strictEqual(calls[1].method, 'render');
		assert.strictEqual(calls[1].args[0], 'views/static/error/404-error');
	});
});

describe('setGateway3ViewData', () => {
	it('sets view locals and calls next', () => {
		const req = { currentCase: { planTitle: 'Test Plan' }, params: {} } as unknown as Request;
		const res = { locals: {} } as unknown as Response;
		let called = false;
		const next = () => {
			called = true;
		};

		setGateway3ViewData(req, res, next as NextFunction);

		assert.strictEqual(res.locals.pageTitle, 'Gateway 3 submission');
		assert.strictEqual(called, true);
	});
});

describe('buildSubmittedGateway3View', () => {
	it('sets the submitted template and locals when Gateway 3 has an actual date', () => {
		const middleware = buildSubmittedGateway3View();
		const actualDate = new Date('2026-10-01T12:30:00.000Z');
		const req = {
			currentCase: {
				email: 'user@example.com',
				gateway3Info: { actualDate }
			},
			params: { planReference: 'PLAN-001' }
		} as any;
		const locals: Record<string, unknown> = {
			journey: { taskListTemplate: 'original-template.njk' },
			saveAndComeBackUrl: '/manage-local-plans/PLAN-001'
		};
		const res = { locals } as any;
		let nextCalled = false;

		middleware(req, res, () => {
			nextCalled = true;
		});

		assert.ok(nextCalled, 'expected next() to be called');
		assert.strictEqual(
			(locals.journey as { taskListTemplate: string }).taskListTemplate,
			'views/manage-local-plans/gateway-3-submission/check-your-answers-submitted.njk'
		);
		assert.ok(locals.submissionDate, 'expected submissionDate to be set');
		assert.ok(locals.submissionTime, 'expected submissionTime to be set');
		assert.strictEqual(locals.submitter, 'user@example.com');
		assert.strictEqual(locals.saveAndComeBackUrl, undefined, 'expected saveAndComeBackUrl to be removed');
	});

	it('calls next without changes when Gateway 3 has no actual date', () => {
		const middleware = buildSubmittedGateway3View();
		const req = {
			currentCase: {
				email: 'user@example.com',
				gateway3Info: { actualDate: null }
			}
		} as any;
		const locals: Record<string, unknown> = {
			journey: { taskListTemplate: 'original-template.njk' },
			saveAndComeBackUrl: '/manage-local-plans/PLAN-001'
		};
		const res = { locals } as any;
		let nextCalled = false;

		middleware(req, res, () => {
			nextCalled = true;
		});

		assert.ok(nextCalled, 'expected next() to be called');
		assert.strictEqual((locals.journey as { taskListTemplate: string }).taskListTemplate, 'original-template.njk');
		assert.strictEqual(locals.saveAndComeBackUrl, '/manage-local-plans/PLAN-001');
		assert.strictEqual(locals.submissionDate, undefined);
	});

	it('calls next without showing the submitted view when a Gateway 3 resubmission has been requested but not sent', () => {
		const middleware = buildSubmittedGateway3View();
		const req = {
			currentCase: {
				email: 'user@example.com',
				gateway3Info: {
					actualDate: new Date('2026-10-01T12:00:00.000Z'),
					submissions: [
						{
							decision: GATEWAY_3_DECISION_ID.RESUBMISSION_REQUIRED,
							completionDate: new Date('2026-10-15T12:00:00.000Z')
						},
						{ decision: null, completionDate: null }
					]
				}
			}
		} as any;
		const locals: Record<string, unknown> = {
			journey: { taskListTemplate: 'original-template.njk' },
			saveAndComeBackUrl: '/manage-local-plans/PLAN-001'
		};
		const res = { locals } as any;
		let nextCalled = false;

		middleware(req, res, () => {
			nextCalled = true;
		});

		assert.ok(nextCalled, 'expected next() to be called');
		assert.strictEqual((locals.journey as { taskListTemplate: string }).taskListTemplate, 'original-template.njk');
		assert.strictEqual(locals.saveAndComeBackUrl, '/manage-local-plans/PLAN-001');
		assert.strictEqual(locals.submissionDate, undefined);
	});

	it('sets the submitted template when a requested Gateway 3 resubmission has been sent', () => {
		const middleware = buildSubmittedGateway3View();
		const req = {
			currentCase: {
				email: 'user@example.com',
				gateway3Info: {
					actualDate: new Date('2026-10-20T12:00:00.000Z'),
					submissions: [
						{
							decision: GATEWAY_3_DECISION_ID.RESUBMISSION_REQUIRED,
							completionDate: new Date('2026-10-15T12:00:00.000Z')
						},
						{ decision: null, completionDate: null }
					]
				}
			},
			params: { planReference: 'PLAN-001' }
		} as any;
		const locals: Record<string, unknown> = {
			journey: { taskListTemplate: 'original-template.njk' },
			saveAndComeBackUrl: '/manage-local-plans/PLAN-001'
		};
		const res = { locals } as any;

		middleware(req, res, () => {});

		assert.strictEqual(
			(locals.journey as { taskListTemplate: string }).taskListTemplate,
			'views/manage-local-plans/gateway-3-submission/check-your-answers-submitted.njk'
		);
		assert.ok(locals.submissionDate, 'expected submissionDate to be set');
		assert.strictEqual(locals.saveAndComeBackUrl, undefined, 'expected saveAndComeBackUrl to be removed');
	});
});

describe('buildGateway3ReportFilesViewData', () => {
	it('returns report files when the latest submission has a proceed-to-examination decision', () => {
		const currentCase = {
			gateway3Info: {
				submissions: [
					{
						decision: GATEWAY_3_DECISION_ID.PROCEED_TO_EXAMINATION,
						completionDate: new Date('2026-10-15T12:00:00.000Z')
					}
				]
			},
			documents: [
				{
					guid: 'doc-guid-1',
					name: 'gw3-report.pdf',
					documentSetId: 'g3-document-1',
					latestDocumentVersion: {
						originalFilename: 'Gateway 3 Report.pdf',
						fileName: 'gw3-report.pdf',
						dateCreated: new Date('2026-10-15T12:00:00.000Z'),
						isDeleted: false
					}
				}
			]
		} as any;

		const result = buildGateway3ReportFilesViewData(currentCase, 'PLAN-001');

		assert.strictEqual(result.length, 1);
		assert.strictEqual(result[0].fileName, 'Gateway 3 Report.pdf');
		assert.strictEqual(
			result[0].href,
			'/manage-local-plans/PLAN-001/gateway-3-submission/download-document/doc-guid-1'
		);
		assert.strictEqual(result[0].sharedDate, '15 October 2026');
	});

	it('returns empty array when there is no proceed-to-examination decision', () => {
		const currentCase = {
			gateway3Info: {
				submissions: [
					{
						decision: GATEWAY_3_DECISION_ID.RESUBMISSION_REQUIRED,
						completionDate: new Date('2026-10-15T12:00:00.000Z')
					}
				]
			},
			documents: [
				{
					guid: 'doc-guid-1',
					name: 'gw3-report.pdf',
					documentSetId: 'g3-document-1',
					latestDocumentVersion: {
						originalFilename: 'Gateway 3 Report.pdf',
						fileName: 'gw3-report.pdf',
						dateCreated: new Date('2026-10-15T12:00:00.000Z'),
						isDeleted: false
					}
				}
			]
		} as any;

		const result = buildGateway3ReportFilesViewData(currentCase, 'PLAN-001');

		assert.strictEqual(result.length, 0);
	});

	it('returns empty array when there are no submissions', () => {
		const currentCase = {
			gateway3Info: {
				submissions: []
			},
			documents: []
		} as any;

		const result = buildGateway3ReportFilesViewData(currentCase, 'PLAN-001');

		assert.strictEqual(result.length, 0);
	});

	it('returns empty array when currentCase is undefined', () => {
		const result = buildGateway3ReportFilesViewData(undefined, 'PLAN-001');

		assert.strictEqual(result.length, 0);
	});

	it('excludes documents with deleted latest version', () => {
		const currentCase = {
			gateway3Info: {
				submissions: [
					{
						decision: GATEWAY_3_DECISION_ID.PROCEED_TO_EXAMINATION,
						completionDate: new Date('2026-10-15T12:00:00.000Z')
					}
				]
			},
			documents: [
				{
					guid: 'doc-guid-1',
					name: 'gw3-report.pdf',
					documentSetId: 'g3-document-1',
					latestDocumentVersion: {
						originalFilename: 'Gateway 3 Report.pdf',
						fileName: 'gw3-report.pdf',
						dateCreated: new Date('2026-10-15T12:00:00.000Z'),
						isDeleted: true
					}
				}
			]
		} as any;

		const result = buildGateway3ReportFilesViewData(currentCase, 'PLAN-001');

		assert.strictEqual(result.length, 0);
	});

	it('handles multiple report documents', () => {
		const currentCase = {
			gateway3Info: {
				submissions: [
					{
						decision: GATEWAY_3_DECISION_ID.PROCEED_TO_EXAMINATION,
						completionDate: new Date('2026-10-15T12:00:00.000Z')
					}
				]
			},
			documents: [
				{
					guid: 'doc-guid-1',
					name: 'report1.pdf',
					documentSetId: 'g3-document-1',
					latestDocumentVersion: {
						originalFilename: 'Report Part 1.pdf',
						fileName: 'report1.pdf',
						dateCreated: new Date('2026-10-15T12:00:00.000Z'),
						isDeleted: false
					}
				},
				{
					guid: 'doc-guid-2',
					name: 'report2.pdf',
					documentSetId: 'g3-document-1',
					latestDocumentVersion: {
						originalFilename: 'Report Part 2.pdf',
						fileName: 'report2.pdf',
						dateCreated: new Date('2026-10-15T12:00:00.000Z'),
						isDeleted: false
					}
				}
			]
		} as any;

		const result = buildGateway3ReportFilesViewData(currentCase, 'PLAN-001');

		assert.strictEqual(result.length, 2);
		assert.strictEqual(result[0].fileName, 'Report Part 1.pdf');
		assert.strictEqual(result[1].fileName, 'Report Part 2.pdf');
	});

	it('uses the correct document set for the second submission', () => {
		const currentCase = {
			gateway3Info: {
				submissions: [
					{
						decision: GATEWAY_3_DECISION_ID.RESUBMISSION_REQUIRED,
						completionDate: new Date('2026-10-01T12:00:00.000Z')
					},
					{
						decision: GATEWAY_3_DECISION_ID.PROCEED_TO_EXAMINATION,
						completionDate: new Date('2026-10-20T12:00:00.000Z')
					}
				]
			},
			documents: [
				{
					guid: 'doc-guid-1',
					name: 'first-report.pdf',
					documentSetId: 'g3-document-1',
					latestDocumentVersion: {
						originalFilename: 'First Report.pdf',
						fileName: 'first-report.pdf',
						dateCreated: new Date('2026-10-01T12:00:00.000Z'),
						isDeleted: false
					}
				},
				{
					guid: 'doc-guid-2',
					name: 'second-report.pdf',
					documentSetId: 'g3-document-2',
					latestDocumentVersion: {
						originalFilename: 'Second Report.pdf',
						fileName: 'second-report.pdf',
						dateCreated: new Date('2026-10-20T12:00:00.000Z'),
						isDeleted: false
					}
				}
			]
		} as any;

		const result = buildGateway3ReportFilesViewData(currentCase, 'PLAN-001');

		assert.strictEqual(result.length, 1);
		assert.strictEqual(result[0].fileName, 'Second Report.pdf');
		assert.strictEqual(
			result[0].href,
			'/manage-local-plans/PLAN-001/gateway-3-submission/download-document/doc-guid-2'
		);
	});

	it('decodes URI-encoded filenames', () => {
		const currentCase = {
			gateway3Info: {
				submissions: [
					{
						decision: GATEWAY_3_DECISION_ID.PROCEED_TO_EXAMINATION,
						completionDate: new Date('2026-10-15T12:00:00.000Z')
					}
				]
			},
			documents: [
				{
					guid: 'doc-guid-1',
					name: 'report.pdf',
					documentSetId: 'g3-document-1',
					latestDocumentVersion: {
						originalFilename: 'Gateway%203%20Report.pdf',
						fileName: 'report.pdf',
						dateCreated: new Date('2026-10-15T12:00:00.000Z'),
						isDeleted: false
					}
				}
			]
		} as any;

		const result = buildGateway3ReportFilesViewData(currentCase, 'PLAN-001');

		assert.strictEqual(result[0].fileName, 'Gateway 3 Report.pdf');
	});
});

describe('buildSubmittedGateway3View gateway 3 report', () => {
	it('sets gateway3ReportFiles in locals when there are report documents', () => {
		const middleware = buildSubmittedGateway3View();
		const req = {
			currentCase: {
				email: 'user@example.com',
				gateway3Info: {
					actualDate: new Date('2026-10-01T12:30:00.000Z'),
					submissions: [
						{
							decision: GATEWAY_3_DECISION_ID.PROCEED_TO_EXAMINATION,
							completionDate: new Date('2026-10-15T12:00:00.000Z')
						}
					]
				},
				documents: [
					{
						guid: 'report-guid',
						name: 'gw3-report.pdf',
						documentSetId: 'g3-document-1',
						latestDocumentVersion: {
							originalFilename: 'Gateway 3 Report.pdf',
							fileName: 'gw3-report.pdf',
							dateCreated: new Date('2026-10-15T12:00:00.000Z'),
							isDeleted: false
						}
					}
				]
			},
			params: { planReference: 'PLAN-001' }
		} as any;
		const locals: Record<string, unknown> = {
			journey: { taskListTemplate: 'original-template.njk' },
			saveAndComeBackUrl: '/manage-local-plans/PLAN-001'
		};
		const res = { locals } as any;

		middleware(req, res, () => {});

		const reportFiles = locals.gateway3ReportFiles as Array<{ fileName: string; href: string; sharedDate: string }>;
		assert.strictEqual(reportFiles.length, 1);
		assert.strictEqual(reportFiles[0].fileName, 'Gateway 3 Report.pdf');
		assert.strictEqual(
			reportFiles[0].href,
			'/manage-local-plans/PLAN-001/gateway-3-submission/download-document/report-guid'
		);
		assert.strictEqual(reportFiles[0].sharedDate, '15 October 2026');
	});

	it('sets empty gateway3ReportFiles when no report documents exist', () => {
		const middleware = buildSubmittedGateway3View();
		const req = {
			currentCase: {
				email: 'user@example.com',
				gateway3Info: {
					actualDate: new Date('2026-10-01T12:30:00.000Z')
				}
			},
			params: { planReference: 'PLAN-001' }
		} as any;
		const locals: Record<string, unknown> = {
			journey: { taskListTemplate: 'original-template.njk' },
			saveAndComeBackUrl: '/manage-local-plans/PLAN-001'
		};
		const res = { locals } as any;

		middleware(req, res, () => {});

		const reportFiles = locals.gateway3ReportFiles as unknown[];
		assert.ok(Array.isArray(reportFiles), 'expected gateway3ReportFiles to be an array');
		assert.strictEqual(reportFiles.length, 0);
	});
});

describe('buildGateway3CheckAnswersList', () => {
	it('returns a request handler', () => {
		const handler = buildGateway3CheckAnswersList();
		assert.strictEqual(typeof handler, 'function');
	});
});

describe('buildValidateGateway3Submission', () => {
	async function validateMissingAnswers(answers: Record<string, unknown>) {
		const handler = buildValidateGateway3Submission();
		let statusCode: number | undefined;
		const req = {
			baseUrl: '/manage-local-plans',
			params: { planReference: 'PLAN-001' },
			session: {}
		} as unknown as Request;
		const journeyResponse = new JourneyResponse(JOURNEY_ID, 'case-id', answers);
		const res = {
			status(code: number) {
				statusCode = code;
				return res;
			},
			render: () => {},
			locals: {
				journey: createJourney(req, journeyResponse, createGateway3Questions('PLAN-001')),
				journeyResponse
			}
		} as unknown as Response;

		await handler(req, res, (() => {}) as NextFunction);

		return { statusCode, locals: res.locals };
	}

	it('calls next when all required answers are present', () => {
		const handler = buildValidateGateway3Submission();
		const req = { params: { planReference: 'PLAN-001' } } as unknown as Request;
		const res = {
			locals: {
				journeyResponse: {
					answers: {
						examinationWebsite: 'https://example.com',
						proposedLocalPlan: [{ fileName: 'plan.pdf' }],
						mapOfPolicies: [{ fileName: 'map.pdf' }],
						statementOfCompliance: [{ fileName: 'compliance.pdf' }],
						statementOfSoundness: [{ fileName: 'soundness.pdf' }],
						consultationEngagementSummary: [{ fileName: 'engage.pdf' }],
						scopingConsultationSummary: [{ fileName: 'scoping.pdf' }],
						consultationContentEvidenceSummary: [{ fileName: 'content.pdf' }],
						consultationProposedPlanSummary: [{ fileName: 'consultation.pdf' }],
						practicalArrangementsStatement: [{ fileName: 'practical.pdf' }]
					}
				}
			}
		} as unknown as Response;
		let called = false;
		const next = () => {
			called = true;
		};

		handler(req, res, next as NextFunction);

		assert.strictEqual(called, true);
	});

	it('renders the check your answers page with an error when required answers are missing', async () => {
		const { statusCode, locals } = await validateMissingAnswers({});

		assert.strictEqual(statusCode, 400);
		assert.strictEqual(locals.errors?.submit?.text, 'Add all required documents before submitting');
		assert.deepStrictEqual(locals.errorSummary, [
			{ text: 'Add all required documents before submitting', href: '#procedural-documents' }
		]);
	});

	it('links the error to the first section with a missing required answer', async () => {
		const { locals: consultationLocals } = await validateMissingAnswers({
			statementOfCompliance: [{}],
			statementOfSoundness: [{}],
			consultationProposedPlanSummary: [{}]
		});

		assert.strictEqual(consultationLocals.errorSummary?.[0]?.href, '#consultation-documents');

		const { locals: planContentLocals } = await validateMissingAnswers({
			statementOfCompliance: [{}],
			statementOfSoundness: [{}],
			consultationProposedPlanSummary: [{}],
			consultationEngagementSummary: [{}],
			scopingConsultationSummary: [{}],
			consultationContentEvidenceSummary: [{}]
		});

		assert.strictEqual(planContentLocals.errorSummary?.[0]?.href, '#plan-content-evidence-and-background');
	});
});

describe('syncGateway3UploadAnswer', () => {
	it('sets the upload answer into the session forms for a case-scoped request', () => {
		const session: Record<string, unknown> = { forms: {} };
		const req = {
			params: { planReference: 'PLAN-001' },
			session
		} as unknown as Request;

		const uploadedFiles = [{ id: 'file-1', fileName: 'test.pdf' }] as any[];
		syncGateway3UploadAnswer(req, 'proposedLocalPlan', uploadedFiles);

		const forms = session.forms as Record<string, any>;
		assert.deepStrictEqual(forms['PLAN-001']['gateway-3-submission']['proposedLocalPlan'], uploadedFiles);
	});

	it('deletes the answer when uploaded files is empty', () => {
		const session: Record<string, unknown> = {
			forms: {
				'PLAN-001': {
					'gateway-3-submission': {
						proposedLocalPlan: [{ id: 'file-1' }]
					}
				}
			}
		};
		const req = {
			params: { planReference: 'PLAN-001' },
			session
		} as unknown as Request;

		syncGateway3UploadAnswer(req, 'proposedLocalPlan', []);

		const forms = session.forms as Record<string, any>;
		assert.strictEqual(forms['PLAN-001']['gateway-3-submission']['proposedLocalPlan'], undefined);
	});

	it('does nothing when session is missing', () => {
		const req = { params: {} } as unknown as Request;
		assert.doesNotThrow(() => syncGateway3UploadAnswer(req, 'proposedLocalPlan', []));
	});
});

describe('handleMulterFileSizeError', () => {
	it('redirects with error when multer file size limit is exceeded', () => {
		const err = new multer.MulterError('LIMIT_FILE_SIZE');
		const req = {
			params: {
				planReference: 'PLAN-001',
				section: 'plan-content-evidence-and-background',
				question: 'proposed-local-plan'
			},
			baseUrl: '/manage-local-plans',
			session: {}
		} as unknown as Request;
		let redirectUrl = '';
		const res = { redirect: (url: string) => (redirectUrl = url) } as unknown as Response;
		const next = mock.fn();

		handleMulterFileSizeError(err, req, res, next);

		assert.ok(redirectUrl.includes('gateway-3-submission'));
		assert.strictEqual(next.mock.callCount(), 0);
		const session = req.session as any;
		assert.ok(session.errorSummary);
		assert.ok(session.errorSummary[0].text.includes('smaller than'));
	});

	it('calls next for non-multer errors', () => {
		const err = new Error('something else');
		const req = { params: {}, session: {} } as unknown as Request;
		const res = {} as unknown as Response;
		const next = mock.fn();

		handleMulterFileSizeError(err, req, res, next);

		assert.strictEqual(next.mock.callCount(), 1);
		assert.strictEqual(next.mock.calls[0].arguments[0], err);
	});
});

describe('setAsEditingFromCya', () => {
	it('sets editingFromCheckAnswers flag on session and calls next', () => {
		const session: Record<string, unknown> = {};
		const req = { session } as unknown as Request;
		const res = {} as unknown as Response;
		const next = mock.fn();

		setAsEditingFromCya(req, res, next);

		assert.strictEqual(session.editingFromCheckAnswers, true);
		assert.strictEqual(next.mock.callCount(), 1);
	});
});

describe('redirectAfterCyaEdit', () => {
	it('is an express middleware function', () => {
		assert.strictEqual(typeof redirectAfterCyaEdit, 'function');
		assert.strictEqual(redirectAfterCyaEdit.length, 3);
	});
});

describe('redirectAfterCaseQuestionEdit', () => {
	it('returns a middleware function when given a save function', () => {
		const saveDataFn = async () => {};
		const middleware = redirectAfterCaseQuestionEdit(saveDataFn);
		assert.strictEqual(typeof middleware, 'function');
	});
});

describe('buildSaveDataToCase', () => {
	function buildStatusService() {
		const update = mock.fn(async () => ({}));
		const service = {
			db: {
				gateway3Info: { update }
			},
			logger: { error: mock.fn() }
		} as unknown as PortalService;
		return { service, update };
	}

	function buildSaveParams(answers: Record<string, unknown>, gateway3Info?: Record<string, unknown>) {
		return {
			req: {
				params: { planReference: 'PLAN-001' },
				session: {},
				currentCase: { id: 'case-1', gateway3Info }
			},
			res: {},
			journeyId: 'gateway-3-submission',
			referenceId: 'case-1',
			isManageListItem: false,
			data: { answers }
		} as any;
	}

	function getUpdateData(update: ReturnType<typeof mock.fn>) {
		return update.mock.calls.map((call) => (call.arguments[0] as { data: Record<string, unknown> }).data);
	}

	function statusUpdates(update: ReturnType<typeof mock.fn>) {
		return getUpdateData(update).filter((data) => 'frontOfficeStatus' in data);
	}

	function websiteUpdates(update: ReturnType<typeof mock.fn>) {
		return getUpdateData(update).filter((data) => 'examinationWebsiteUrl' in data);
	}

	it('persists the examination website URL to the database', async () => {
		const { service, update } = buildStatusService();
		const save = buildSaveDataToCase(service);

		await save(
			buildSaveParams(
				{ examinationWebsite: 'https://example.com' },
				{ frontOfficeStatus: GATEWAY_3_STATUS.CANNOT_START_YET }
			)
		);

		assert.deepStrictEqual(websiteUpdates(update), [{ examinationWebsiteUrl: 'https://example.com' }]);
	});

	it('clears the examination website URL in the database when the answer is removed', async () => {
		const { service, update } = buildStatusService();
		const save = buildSaveDataToCase(service);

		await save(buildSaveParams({ examinationWebsite: '' }, { frontOfficeStatus: GATEWAY_3_STATUS.CANNOT_START_YET }));

		assert.deepStrictEqual(websiteUpdates(update), [{ examinationWebsiteUrl: null }]);
	});

	it('does not persist the examination website URL when the question is not part of the answers', async () => {
		const { service, update } = buildStatusService();
		const save = buildSaveDataToCase(service);

		await save(
			buildSaveParams(
				{ proposedLocalPlan: [{ fileName: 'plan.pdf' }] },
				{ frontOfficeStatus: GATEWAY_3_STATUS.CANNOT_START_YET }
			)
		);

		assert.deepStrictEqual(websiteUpdates(update), []);
	});

	it('sets the Gateway 3 status to IN_PROGRESS when a non-empty answer is saved', async () => {
		const { service, update } = buildStatusService();
		const save = buildSaveDataToCase(service);

		await save(
			buildSaveParams(
				{ examinationWebsite: 'https://example.com' },
				{ frontOfficeStatus: GATEWAY_3_STATUS.CANNOT_START_YET }
			)
		);

		assert.deepStrictEqual(statusUpdates(update), [{ frontOfficeStatus: GATEWAY_3_STATUS.IN_PROGRESS }]);
	});

	it('does not change the status when an answer is cleared/removed', async () => {
		const { service, update } = buildStatusService();
		const save = buildSaveDataToCase(service);

		await save(buildSaveParams({ examinationWebsite: '' }, { frontOfficeStatus: GATEWAY_3_STATUS.CANNOT_START_YET }));

		assert.deepStrictEqual(statusUpdates(update), []);
	});

	it('does not update the status when it is already IN_PROGRESS', async () => {
		const { service, update } = buildStatusService();
		const save = buildSaveDataToCase(service);

		await save(
			buildSaveParams(
				{ examinationWebsite: 'https://example.com' },
				{ frontOfficeStatus: GATEWAY_3_STATUS.IN_PROGRESS }
			)
		);

		assert.deepStrictEqual(statusUpdates(update), []);
	});

	it('still saves the answer to the session when the answer is non-empty', async () => {
		const { service } = buildStatusService();
		const save = buildSaveDataToCase(service);
		const params = buildSaveParams(
			{ examinationWebsite: 'https://example.com' },
			{ frontOfficeStatus: GATEWAY_3_STATUS.CANNOT_START_YET }
		);

		await save(params);

		assert.strictEqual(
			params.req.session.forms['PLAN-001']['gateway-3-submission'].examinationWebsite,
			'https://example.com'
		);
	});
});

describe('buildGuardDeclarationPage', () => {
	const allRequiredAnswers = {
		examinationWebsite: 'https://example.com',
		proposedLocalPlan: [{ fileName: 'plan.pdf' }],
		mapOfPolicies: [{ fileName: 'map.pdf' }],
		statementOfCompliance: [{ fileName: 'compliance.pdf' }],
		statementOfSoundness: [{ fileName: 'soundness.pdf' }],
		consultationEngagementSummary: [{ fileName: 'engage.pdf' }],
		scopingConsultationSummary: [{ fileName: 'scoping.pdf' }],
		consultationContentEvidenceSummary: [{ fileName: 'content.pdf' }],
		consultationProposedPlanSummary: [{ fileName: 'consultation.pdf' }],
		practicalArrangementsStatement: [{ fileName: 'practical.pdf' }]
	};

	it('calls next when all required answers are present', () => {
		const handler = buildGuardDeclarationPage();
		const req = { params: { planReference: 'PLAN-001' } } as unknown as Request;
		const res = {
			locals: { journeyResponse: { answers: allRequiredAnswers } },
			redirect: mock.fn()
		} as unknown as Response;
		let called = false;
		const next = () => {
			called = true;
		};

		handler(req, res, next as NextFunction);

		assert.strictEqual(called, true);
		assert.strictEqual((res.redirect as ReturnType<typeof mock.fn>).mock.callCount(), 0);
	});

	it('redirects to the submission page when required answers are missing', () => {
		const handler = buildGuardDeclarationPage();
		const req = { params: { planReference: 'PLAN-001' } } as unknown as Request;
		let redirectUrl = '';
		const res = {
			locals: { journeyResponse: { answers: {} } },
			redirect: (url: string) => {
				redirectUrl = url;
			}
		} as unknown as Response;
		let called = false;
		const next = () => {
			called = true;
		};

		handler(req, res, next as NextFunction);

		assert.strictEqual(called, false);
		assert.strictEqual(redirectUrl, '/manage-local-plans/PLAN-001/gateway-3-submission');
	});

	it('redirects to the submission page when journeyResponse is missing', () => {
		const handler = buildGuardDeclarationPage();
		const req = { params: { planReference: 'PLAN-001' } } as unknown as Request;
		let redirectUrl = '';
		const res = {
			locals: {},
			redirect: (url: string) => {
				redirectUrl = url;
			}
		} as unknown as Response;

		handler(req, res, (() => {}) as NextFunction);

		assert.strictEqual(redirectUrl, '/manage-local-plans/PLAN-001/gateway-3-submission');
	});
});

describe('buildGetDeclarationPage', () => {
	it('renders the declaration page with correct title and back link', () => {
		const handler = buildGetDeclarationPage();
		const req = { params: { planReference: 'PLAN-001' }, query: {} } as unknown as Request;
		const { res, calls } = buildMockResponse();

		handler(req, res, () => {});

		assert.strictEqual(calls[0].method, 'render');
		const [view, data] = calls[0].args as [string, Record<string, unknown>];
		assert.ok(view.includes('declaration/declaration.njk'));
		assert.strictEqual(data.pageTitle, "Are you sure you're ready to submit?");
		assert.strictEqual(data.pageHeading, "Are you sure you're ready to submit?");
		assert.strictEqual(data.backLinkUrl, '/manage-local-plans/PLAN-001/gateway-3-submission');
		assert.strictEqual(data.goBackUrl, '/manage-local-plans/PLAN-001/gateway-3-submission');
	});

	it('sets back links to gateway-3-resubmission when from=resubmission query param is present', () => {
		const handler = buildGetDeclarationPage();
		const req = { params: { planReference: 'PLAN-001' }, query: { from: 'resubmission' } } as unknown as Request;
		const { res, calls } = buildMockResponse();

		handler(req, res, () => {});

		const [, data] = calls[0].args as [string, Record<string, unknown>];
		assert.strictEqual(data.backLinkUrl, '/manage-local-plans/PLAN-001/gateway-3-resubmission');
		assert.strictEqual(data.goBackUrl, '/manage-local-plans/PLAN-001/gateway-3-resubmission');
	});

	it('sets backLinkUrl and goBackUrl to undefined when no plan reference', () => {
		const handler = buildGetDeclarationPage();
		const req = { params: {}, query: {} } as unknown as Request;
		const { res, calls } = buildMockResponse();

		handler(req, res, () => {});

		const [, data] = calls[0].args as [string, Record<string, unknown>];
		assert.strictEqual(data.backLinkUrl, undefined);
		assert.strictEqual(data.goBackUrl, undefined);
	});
});

describe('buildPostDeclarationPage', () => {
	function buildDeclarationService() {
		return {
			db: {
				$transaction: mock.fn(async (updates: unknown[]) => Promise.all(updates)),
				case: { update: mock.fn(async () => ({})) },
				gateway3Info: { update: mock.fn(async () => ({})) },
				documentSet: {
					findMany: mock.fn(async ({ where }: { where: { folderName: { in: string[] } } }) =>
						where.folderName.in.map((folderName) => ({ id: `ds-${folderName}`, folderName }))
					)
				},
				document: { updateMany: mock.fn(async () => ({ count: 0 })) }
			},
			logger: {
				error: mock.fn(),
				warn: mock.fn()
			}
		};
	}

	function withGateway3NotifyEnv() {
		const env: Record<string, string> = {
			GOV_NOTIFY_DISABLED: 'false',
			GOV_NOTIFY_GW3_SUBMISSION_TEMPLATE_ID: 'gw3-submission-template',
			GOV_NOTIFY_GW3_SUBMISSION_CO_TEMPLATE_ID: 'gw3-submission-co-template'
		};
		const previous = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
		Object.assign(process.env, env);
		return () => {
			for (const [key, value] of Object.entries(previous)) {
				if (value === undefined) delete process.env[key];
				else process.env[key] = value;
			}
		};
	}

	function withNotify<T extends { db: object; logger: object }>(declarationService: T) {
		const sendEmail = mock.fn(async () => ({}));
		const service = {
			...declarationService,
			db: {
				...declarationService.db,
				case: {
					...(declarationService.db as { case?: object }).case,
					// Case.email is the primary LPA contact; Case.caseOfficer is the officer's Entra object ID
					findUnique: mock.fn(async () => ({
						email: 'jane.smith@norfolk.gov.uk',
						caseOfficer: 'officer-entra-id',
						planType: 'local-plan',
						lpas: [{ lpaName: 'Bristol' }],
						contacts: [{ email: 'contact@lpa.gov.uk' }]
					}))
				}
			},
			logger: { ...declarationService.logger, warn: mock.fn(), info: mock.fn() },
			notifyClient: { sendEmail },
			entraClient: { getUserEmail: mock.fn(async () => 'jane.officer@planninginspectorate.gov.uk') }
		};
		return { service, sendEmail };
	}

	it('emails the submitting LPA user and the case officer once the submission is recorded', async () => {
		const restoreEnv = withGateway3NotifyEnv();
		try {
			const { service, sendEmail } = withNotify(buildDeclarationService());
			const handler = buildPostDeclarationPage(service as unknown as PortalService);
			const req = {
				currentCase: { id: 'case-1' },
				params: { planReference: 'PLAN-001' },
				session: { isAuthenticated: true, authenticatedEmail: 'submitter@lpa.gov.uk' }
			} as unknown as Request;
			let redirectUrl = '';
			const res = { locals: {}, redirect: (url: string) => (redirectUrl = url) } as Response;

			await handler(req, res, () => {});

			assert.deepStrictEqual(
				sendEmail.mock.calls.map((call) => {
					const [templateId, email, options] = call.arguments as unknown as [string, string, { reference: string }];
					return [templateId, email, options.reference];
				}),
				[
					['gw3-submission-template', 'submitter@lpa.gov.uk', 'gateway-3-submission:PLAN-001'],
					['gw3-submission-co-template', 'jane.officer@planninginspectorate.gov.uk', 'gateway-3-submission:PLAN-001']
				]
			);
			assert.strictEqual(redirectUrl, '/manage-local-plans/PLAN-001/gateway-3-submission/submission-complete');
		} finally {
			restoreEnv();
		}
	});

	it('does not send emails when the submission cannot be recorded', async () => {
		const restoreEnv = withGateway3NotifyEnv();
		try {
			const { service, sendEmail } = withNotify(buildDeclarationService());
			service.db.$transaction.mock.mockImplementation(async () => {
				throw new Error('database unavailable');
			});
			const handler = buildPostDeclarationPage(service as unknown as PortalService);
			const req = {
				currentCase: { id: 'case-1' },
				params: { planReference: 'PLAN-001' },
				session: { isAuthenticated: true, authenticatedEmail: 'submitter@lpa.gov.uk' }
			} as unknown as Request;
			const res = {
				locals: {},
				redirect: () => {},
				status() {
					return this;
				},
				render() {
					return this;
				}
			} as unknown as Response;

			await handler(req, res, () => {});

			assert.strictEqual(sendEmail.mock.callCount(), 0);
		} finally {
			restoreEnv();
		}
	});

	it('records a Gateway 3 submission and redirects to the submission-complete page', async () => {
		const declarationService = buildDeclarationService();
		const transaction = declarationService.db.$transaction;
		const caseUpdate = declarationService.db.case.update;
		const gateway3InfoUpdate = declarationService.db.gateway3Info.update;
		const service = declarationService as unknown as PortalService;
		const handler = buildPostDeclarationPage(service);
		const req = {
			currentCase: { id: 'case-1' },
			params: { planReference: 'PLAN-001' }
		} as unknown as Request;
		let redirectUrl = '';
		const res = { locals: {}, redirect: (url: string) => (redirectUrl = url) } as Response;

		await handler(req, res, () => {});

		assert.strictEqual(transaction.mock.callCount(), 1);
		assert.strictEqual(caseUpdate.mock.callCount(), 1);
		assert.strictEqual(gateway3InfoUpdate.mock.callCount(), 1);

		const caseUpdateArgs = caseUpdate.mock.calls[0].arguments[0];
		assert.deepStrictEqual(caseUpdateArgs.where, { id: 'case-1' });
		assert.ok(caseUpdateArgs.data.submissionDate instanceof Date);

		const gateway3InfoUpdateArgs = gateway3InfoUpdate.mock.calls[0].arguments[0];
		assert.deepStrictEqual(gateway3InfoUpdateArgs.where, { caseId: 'case-1' });
		assert.strictEqual(gateway3InfoUpdateArgs.data.actualDate, caseUpdateArgs.data.submissionDate);
		assert.strictEqual(
			gateway3InfoUpdateArgs.data.submissions.create.submittedDate,
			caseUpdateArgs.data.submissionDate
		);

		assert.strictEqual(redirectUrl, '/manage-local-plans/PLAN-001/gateway-3-submission/submission-complete');
		assert.strictEqual(res.locals.submissionCompleted, true);
	});

	it('renders the failed submission page when the submission cannot be recorded', async () => {
		const declarationService = buildDeclarationService();
		declarationService.db.$transaction.mock.mockImplementation(async () => {
			throw new Error('database unavailable');
		});
		const handler = buildPostDeclarationPage(declarationService as unknown as PortalService);
		const req = {
			currentCase: { id: 'case-1' },
			params: { planReference: 'PLAN-001' }
		} as unknown as Request;

		const renderCalls: Array<[string, SubmissionFailureViewData]> = [];
		const statusCalls: number[] = [];
		let redirectUrl = '';
		const res = {
			locals: {},
			redirect: (url: string) => (redirectUrl = url),
			status(code: number) {
				statusCalls.push(code);
				return this;
			},
			render(view: string, model: SubmissionFailureViewData) {
				renderCalls.push([view, model]);
				return this;
			}
		} as unknown as Response;

		await handler(req, res, () => {});

		assert.strictEqual(declarationService.db.$transaction.mock.callCount(), 1);
		assert.strictEqual(redirectUrl, '');
		assert.deepStrictEqual(statusCalls, [500]);
		assert.strictEqual(renderCalls.length, 1);
		assert.strictEqual(renderCalls[0][0], SUBMISSION_FAILURE_VIEW_PATH);
		assert.strictEqual(renderCalls[0][1].pageHeading, 'Sorry, there is a problem with the service');
		assert.strictEqual(renderCalls[0][1].planOverviewUrl, '/manage-local-plans/PLAN-001');
		assert.strictEqual(res.locals.submissionCompleted, undefined);
	});

	it('renders the failed submission page when the case could not be loaded', async () => {
		const service = {
			db: {
				$transaction: mock.fn(async () => []),
				case: { update: mock.fn(async () => ({})) },
				gateway3Info: { update: mock.fn(async () => ({})) }
			},
			logger: { error: mock.fn() }
		} as unknown as PortalService;
		const handler = buildPostDeclarationPage(service);
		const req = { params: { planReference: 'PLAN-001' } } as unknown as Request;

		const renderCalls: Array<[string, SubmissionFailureViewData]> = [];
		const statusCalls: number[] = [];
		const res = {
			redirect: () => {},
			status(code: number) {
				statusCalls.push(code);
				return this;
			},
			render(view: string, model: SubmissionFailureViewData) {
				renderCalls.push([view, model]);
				return this;
			}
		} as unknown as Response;

		await handler(req, res, () => {});

		assert.deepStrictEqual(statusCalls, [500]);
		assert.strictEqual(renderCalls[0][0], SUBMISSION_FAILURE_VIEW_PATH);
		assert.strictEqual(renderCalls[0][1].planOverviewUrl, '/manage-local-plans/PLAN-001');
	});

	it('marks an existing open Gateway 3 submission as submitted', async () => {
		const declarationService = buildDeclarationService();
		const handler = buildPostDeclarationPage(declarationService as unknown as PortalService);
		const req = {
			currentCase: {
				id: 'case-1',
				gateway3Info: {
					submissions: [
						{
							id: 'gateway-3-submission-1',
							decision: null,
							completionDate: null,
							submittedDate: null
						}
					]
				}
			},
			params: { planReference: 'PLAN-001' }
		} as unknown as Request;
		const res = { locals: {}, redirect: () => {} } as unknown as Response;

		await handler(req, res, () => {});

		const caseUpdateArgs = declarationService.db.case.update.mock.calls[0].arguments[0];
		const gateway3InfoUpdateArgs = declarationService.db.gateway3Info.update.mock.calls[0].arguments[0];
		assert.deepStrictEqual(gateway3InfoUpdateArgs.data.submissions.update.where, {
			id: 'gateway-3-submission-1'
		});
		assert.strictEqual(
			gateway3InfoUpdateArgs.data.submissions.update.data.submittedDate,
			caseUpdateArgs.data.submissionDate
		);
	});

	it('commits the temporary Gateway 3 documents in the same transaction as the submission', async () => {
		const declarationService = buildDeclarationService();
		const handler = buildPostDeclarationPage(declarationService as unknown as PortalService);
		const req = {
			currentCase: { id: 'case-1' },
			params: { planReference: 'PLAN-001' }
		} as unknown as Request;
		const res = { locals: {}, redirect: () => {} } as unknown as Response;

		await handler(req, res, () => {});

		const { db } = declarationService;
		const folderNames = db.documentSet.findMany.mock.calls[0].arguments[0].where.folderName.in;
		assert.ok(folderNames.length > 0);
		assert.strictEqual(db.$transaction.mock.calls[0].arguments[0].length, 3);
		assert.deepStrictEqual(db.document.updateMany.mock.calls[0].arguments[0], {
			where: {
				caseId: 'case-1',
				documentSetId: { in: folderNames.map((folderName: string) => `ds-${folderName}`) },
				isTemp: true,
				isDeleted: false
			},
			data: { isTemp: false }
		});
	});

	it('renders the submission failure page without submitting when the document set lookup fails', async () => {
		const declarationService = buildDeclarationService();
		declarationService.db.documentSet.findMany.mock.mockImplementation(async () => []);
		const handler = buildPostDeclarationPage(declarationService as unknown as PortalService);
		const req = {
			currentCase: { id: 'case-1' },
			params: { planReference: 'PLAN-001' }
		} as unknown as Request;
		const { res, calls } = buildMockResponse();

		await handler(req, res, () => {});

		assert.strictEqual(calls.find((c) => c.method === 'status')?.args[0], 500);
		const renderCall = calls.find((call) => call.method === 'render');
		assert.strictEqual(renderCall?.args[0], SUBMISSION_FAILURE_VIEW_PATH);
		assert.strictEqual(
			(renderCall?.args[1] as SubmissionFailureViewData).planOverviewUrl,
			'/manage-local-plans/PLAN-001'
		);
		assert.strictEqual(declarationService.db.$transaction.mock.callCount(), 0);
		assert.strictEqual(declarationService.logger.error.mock.callCount(), 1);
	});
});

describe('buildGetSubmissionCompletePage', () => {
	it('renders the submission complete page with plan overview link', () => {
		const handler = buildGetSubmissionCompletePage();
		const req = { params: { planReference: 'PLAN-001' } } as unknown as Request;
		const { res, calls } = buildMockResponse();

		handler(req, res, () => {});

		assert.strictEqual(calls[0].method, 'render');
		const [view, data] = calls[0].args as [string, Record<string, unknown>];
		assert.ok(view.includes('submission-complete.njk'));
		assert.strictEqual(data.pageTitle, 'Gateway 3 submission complete');
		assert.strictEqual(data.pageHeading, 'Gateway 3 submission complete');
		assert.strictEqual(data.planOverviewUrl, '/manage-local-plans/PLAN-001');
	});

	it('falls back to /manage-local-plans when no plan reference', () => {
		const handler = buildGetSubmissionCompletePage();
		const req = { params: {} } as unknown as Request;
		const { res, calls } = buildMockResponse();

		handler(req, res, () => {});

		const [, data] = calls[0].args as [string, Record<string, unknown>];
		assert.strictEqual(data.planOverviewUrl, '/manage-local-plans');
	});
});

describe('buildGateway3Middleware', () => {
	it('returns all expected middleware handlers', () => {
		const mockService = {
			db: {
				case: { findUnique: async () => null },
				documentSet: { findMany: async () => [] },
				document: { findMany: async () => [] }
			},
			logger: {
				info: () => {},
				warn: () => {},
				error: () => {}
			},
			createFileStorage: () => ({
				upload: async () => ({ id: 'file-1' }),
				delete: async () => {},
				list: async () => []
			})
		} as unknown as PortalService;

		const middleware = buildGateway3Middleware(mockService);

		assert.strictEqual(typeof middleware.getJourneyResponse, 'function');
		assert.strictEqual(typeof middleware.getJourney, 'function');
		assert.strictEqual(typeof middleware.getJourneyResponseFromCase, 'function');
		assert.strictEqual(typeof middleware.saveDataToCase, 'function');
		assert.ok(middleware.upload);
		assert.strictEqual(typeof middleware.uploadGateway3DocumentForCase, 'function');
		assert.strictEqual(typeof middleware.deleteGateway3DocumentForCase, 'function');
		assert.strictEqual(typeof middleware.fileUploaderMiddlewareForCase, 'function');
		assert.strictEqual(typeof middleware.downloadGateway3Document, 'function');
		assert.strictEqual(typeof middleware.validate, 'function');
		assert.strictEqual(typeof middleware.validationErrorHandler, 'function');
		assert.strictEqual(typeof middleware.question, 'function');
		assert.strictEqual(typeof middleware.redirectAfterCaseQuestionEdit, 'function');
		assert.strictEqual(typeof middleware.guardDeclarationPage, 'function');
		assert.strictEqual(typeof middleware.postDeclarationPage, 'function');
		assert.strictEqual(typeof middleware.getSubmissionCompletePage, 'function');
	});

	it('uploadGateway3DocumentForCase returns 404 for unknown question URL', () => {
		const mockService = {
			db: {
				case: { findUnique: async () => null },
				documentSet: { findMany: async () => [] },
				document: { findMany: async () => [] }
			},
			logger: { info: () => {}, warn: () => {}, error: () => {} },
			createFileStorage: () => ({})
		} as unknown as PortalService;

		const middleware = buildGateway3Middleware(mockService);
		const req = { params: { question: 'unknown-question' } } as unknown as Request;
		const { res, calls } = buildMockResponse();

		middleware.uploadGateway3DocumentForCase(req, res, () => {});

		assert.strictEqual(calls[0]?.method, 'status');
		assert.strictEqual(calls[0]?.args[0], 404);
	});

	it('deleteGateway3DocumentForCase returns 404 for unknown question URL', () => {
		const mockService = {
			db: {
				case: { findUnique: async () => null },
				documentSet: { findMany: async () => [] },
				document: { findMany: async () => [] }
			},
			logger: { info: () => {}, warn: () => {}, error: () => {} },
			createFileStorage: () => ({})
		} as unknown as PortalService;

		const middleware = buildGateway3Middleware(mockService);
		const req = { params: { question: 'nonexistent' } } as unknown as Request;
		const { res, calls } = buildMockResponse();

		middleware.deleteGateway3DocumentForCase(req, res, () => {});

		assert.strictEqual(calls[0]?.method, 'status');
		assert.strictEqual(calls[0]?.args[0], 404);
	});
});
