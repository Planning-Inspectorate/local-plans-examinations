import { after, before, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import {
	updateCaseField,
	trimStringValues,
	buildGetJourneyMiddleware,
	updateCaseHistory,
	getDeleteCase,
	postMarkAsDeleteCase,
	downloadDocument,
	buildCheckReportMiddleware,
	preprocessQuestionProperties,
	issueGateway3Document,
	issueGateway2WorkshopDocuments,
	issueExaminationReport,
	confirmExaminationInspectorAppointment,
	issueMiqs,
	fileUploaderCaseSessionKeyForField,
	redirectToFileUploaderQuestion,
	redirectToChecks,
	buildRemoveDocumentConfirmMiddleware,
	getDeleteReason
} from './controller.ts';
import { DocumentUtil } from '@pins/local-plans-lib/util/documents.ts';
import { OverviewTabHandler } from './overview-data-handlers/overview-tab-handler.ts';
import { Gateway1TabHandler } from './overview-data-handlers/gateway-1-tab-handler.ts';
import { Gateway2TabHandler } from './overview-data-handlers/gateway-2-tab-handler.ts';
import {
	compileGateway3Data,
	Gateway3TabHandler,
	getMissingRequiredDocuments
} from './overview-data-handlers/gateway-3-tab-handler.ts';
import { ExaminationTabHandler } from './overview-data-handlers/examination-tab-handler.ts';
import type { OverviewPageLoadHandler } from './overview-data-handlers/overview-page-load-handler.ts';
import { addUploadedDocumentDetailsToAnswers } from './overview-data-handlers/overview-page-helper.ts';
import { COMMON_CONSTS } from '../../classes/common-consts.ts';
import { gateway2SetIds, gateway3SetIds } from '@pins/local-plans-database/src/seed/static-data/ids/document-set.ts';
import { questions } from './questions.ts';
import {
	EXAMINATION_STATUS_ID,
	GATEWAY_3_DECISION_ID
} from '@pins/local-plans-database/src/seed/static-data/ids/index.ts';
import {
	OPTIONAL_DOCUMENT_SETS,
	REQUIRED_DOCUMENT_SETS,
	PROCEDURAL_DOCUMENTS_SET,
	CONSULTATION_DOCUMENTS_SET,
	PLAN_CONTENT_EVIDENCE_BACKGROUND_DOCUMENTS_SET
} from '@pins/local-plans-database/src/seed/static-data/ids/document-set.ts';
import CustomDocumentsQuestion from '../layouts/custom-documents-viewer/question.ts';
import { CUSTOM_COMPONENTS, CUSTOM_COMPONENT_CLASSES } from '../layouts/index.ts';
import { resetGovNotifyConfig } from '../../config.ts';

const REFERENCE = 'PLAN-123456';
const JOURNEY_ID = 'edit-case-overview';
const CASE_ID = '11111111-1111-1111-1111-111111111111';
const CURRENT_USER = 'Joe Bloggs';
const MOCK_DOCUMENT_SETS = [
	{ id: '1', folderName: 'covering-letter' },
	{ id: '2', folderName: 'local-plan-timetable' },
	{ id: '3', folderName: 'project-initiation-document' },
	{ id: '4', folderName: 'draft-stat-compliance' },
	{ id: '5', folderName: 'draft-stat-soundness' },
	{ id: '6', folderName: 'notice-of-intent' },
	{ id: '7', folderName: 'scoping-cons' },
	{ id: '8', folderName: 'cons-summ' },
	{ id: '9', folderName: 'g1-self-assess' },
	{ id: '10', folderName: 'cons-of-proposed' },
	{ id: '11', folderName: 'summary-of-consultation' },
	{ id: '12', folderName: 'evidence-on-engagement' },
	{ id: '13', folderName: 'gateway-2-report' },
	{ id: '14', folderName: 'signed-sla' },
	{ id: '15', folderName: 'gateway-3-document' },
	{ id: '16', folderName: 'plan-content' },
	{ id: '17', folderName: 'evidence-and-progress' },
	{ id: '18', folderName: 'latest-policies-map' },
	{ id: '16', folderName: 'gateway-3-document-1' },
	{ id: '17', folderName: 'gateway-2-workshop-documents' },
	{ id: '18', folderName: 'examination-report' },
	{ id: '19', folderName: 'miqs' }
];

process.env.GOV_NOTIFY_DISABLED = 'true';

function createService(): any {
	const db: any = {
		case: {
			update: mock.fn(async () => ({ id: CASE_ID })),
			findUnique: mock.fn(async () => ({
				id: CASE_ID,
				gateway2Info: {
					workshops: []
				},
				gateway3Info: {
					submissions: [
						{
							id: 'someId',
							decision: undefined,
							completionDate: undefined,
							gateway3InfoId: undefined
						}
					]
				},
				examinationInfo: {
					hearings: [],
					planPauseHistory: []
				}
			}))
		},
		caseHistory: {
			findFirst: mock.fn(async () => null)
		},
		contact: {
			update: mock.fn(async () => ({})),
			delete: mock.fn(async () => ({})),
			upsert: mock.fn(async () => ({})),
			findUnique: mock.fn(async () => null),
			count: mock.fn(async () => null)
		},
		lPA: {
			findUnique: mock.fn(async () => null)
		},
		lPA: {
			findUnique: mock.fn(async () => null)
		},
		lPA: {
			findUnique: mock.fn(async () => null)
		},
		gateway1Info: {
			upsert: mock.fn(async () => ({})),
			findUnique: mock.fn(async () => null)
		},
		gateway2Info: {
			upsert: mock.fn(async () => ({})),
			findUnique: mock.fn(async () => null)
		},
		gateway3Info: {
			upsert: mock.fn(async () => ({})),
			updateMany: mock.fn(async () => ({ count: 1 })),
			findUnique: mock.fn(async () => null)
		},
		examinationInfo: {
			upsert: mock.fn(async () => ({})),
			updateMany: mock.fn(async () => ({ count: 1 })),
			findUnique: mock.fn(async () => null),
			findFirst: mock.fn(async () => null)
		},
		documentSet: {
			upsert: mock.fn(async () => ({})),
			findMany: mock.fn(async () => [])
		},
		document: {
			upsert: mock.fn(async () => ({})),
			findMany: mock.fn(async () => [])
		},
		authority: {
			findMany: mock.fn(async () => [])
		},
		gateway3Submission: {
			findMany: mock.fn(async () => [])
		}
	};
	db.$transaction = mock.fn(async (fn: (tx: any) => Promise<unknown>) => fn(db));

	return {
		db,
		logger: {
			info: mock.fn(),
			error: mock.fn(),
			warn: mock.fn()
		},
		getEntraClient: mock.fn(() => null)
	};
}

function createResponse(): any {
	const res: any = {
		locals: {}
	};

	res.status = mock.fn(() => res);
	res.render = mock.fn(() => res);

	return res;
}

function createSaveContext({
	url = '/overview',
	params = {},
	body = {}
}: {
	url?: string;
	params?: Record<string, unknown>;
	body?: Record<string, unknown>;
} = {}) {
	const req: any = {
		url,
		params: {
			reference: REFERENCE,
			...params
		},
		body,
		session: {
			authEnabled: false
		}
	};

	return {
		req: req as Request,
		res: createResponse(),
		data: {
			answers: body
		}
	};
}

async function save(handler: ReturnType<typeof updateCaseField>, context: ReturnType<typeof createSaveContext>) {
	await handler({
		req: context.req,
		res: context.res,
		data: context.data,
		journeyId: JOURNEY_ID,
		referenceId: '',
		isManageListItem: false
	} as any);
}

describe('updateCaseField', () => {
	it('does not write the form-only LPA list when continuing without changes', async () => {
		const service = createService();
		const context = createSaveContext({
			params: { section: 'case-details', question: 'check-lpas' },
			body: {
				checkLpas: [
					{ id: 'lpa-1', lpa: 'lpa-1' },
					{ id: 'lpa-2', lpa: 'lpa-2' }
				]
			}
		});

		await save(updateCaseField(service), context);

		assert.equal(service.db.case.update.mock.callCount(), 0);
	});

	it('ignores the LPA list while saving an ordinary case field', async () => {
		const service = createService();
		const context = createSaveContext({
			params: { section: 'case-details', question: 'plan-title' },
			body: { planTitle: 'Updated plan', checkLpas: [{ id: 'lpa-1', lpa: 'lpa-1' }] }
		});

		await save(updateCaseField(service), context);

		assert.deepEqual(service.db.case.update.mock.calls[0].arguments[0], {
			where: { reference: REFERENCE },
			data: { planTitle: 'Updated plan' }
		});
	});

	it('preserves the individual LPA edit while ignoring the form-only list', async () => {
		const service = createService();
		const context = createSaveContext({
			params: {
				section: 'case-details',
				question: 'select-lpa',
				manageListAction: 'edit',
				manageListItemId: 'lpa-2'
			},
			body: { lpa: 'lpa-3', checkLpas: [{ id: 'lpa-2', lpa: 'lpa-2' }] }
		});

		await save(updateCaseField(service), context);

		assert.deepEqual(service.db.case.update.mock.calls[0].arguments[0], {
			where: { reference: REFERENCE },
			data: {
				lpas: {
					connectOrCreate: {
						where: { lpaCode: 'lpa-3' },
						create: { lpaCode: 'lpa-3', lpaName: 'Local Planning Authority 3' }
					},
					disconnect: [{ lpaCode: 'lpa-2' }]
				}
			}
		});
	});

	it('removes a contact from the contacts section', async () => {
		const service = createService();
		const handler = updateCaseField(service);
		const context = createSaveContext({
			params: {
				section: 'contacts',
				manageListAction: 'remove',
				manageListItemId: 'contact-1'
			}
		});

		await save(handler, context);

		assert.equal(service.db.contact.delete.mock.callCount(), 1);
		assert.deepEqual(service.db.contact.delete.mock.calls[0].arguments[0], {
			where: {
				id: 'contact-1'
			}
		});

		assert.equal(service.db.case.update.mock.callCount(), 1);
	});

	it('disconnects an LPA and records its removal in case history', async () => {
		const service = createService();
		const handler = updateCaseField(service);
		const context = createSaveContext({
			params: {
				section: 'case-details',
				manageListAction: 'remove',
				manageListItemId: 'E60000001'
			}
		});

		await save(handler, context);

		assert.equal(service.db.case.update.mock.callCount(), 2);
		assert.deepEqual(service.db.case.update.mock.calls[0].arguments[0], {
			where: {
				reference: REFERENCE
			},
			data: {
				lpas: {
					disconnect: {
						lpaCode: 'E60000001'
					}
				}
			}
		});

		const caseHistory = service.db.case.update.mock.calls[1].arguments[0];
		assert.deepEqual(caseHistory.data.caseHistories.create[0].event, 'E60000001 removed');

		assert.equal(service.db.contact.delete.mock.callCount(), 0);
	});

	it('updates a contact when editing an existing contact row', async () => {
		const service = createService();
		const handler = updateCaseField(service);
		const context = createSaveContext({
			params: {
				section: 'contacts',
				manageListAction: 'edit',
				manageListItemId: 'contact-1'
			},
			body: {
				firstName: 'Jane',
				lastName: 'Smith',
				email: 'jane@example.com',
				phone: '01234567890',
				lpaContact: 'E60000001'
			}
		});

		await save(handler, context);

		assert.equal(service.db.contact.update.mock.callCount(), 1);
		assert.deepEqual(service.db.contact.update.mock.calls[0].arguments[0], {
			where: {
				id: 'contact-1'
			},
			data: {
				displayOrder: undefined,
				firstName: 'Jane',
				lastName: 'Smith',
				email: 'jane@example.com',
				phoneNumber: '01234567890',
				lpa: {
					connectOrCreate: {
						where: {
							lpaCode: 'E60000001'
						},
						create: {
							lpaCode: 'E60000001',
							lpaName: ''
						}
					}
				}
			}
		});
	});

	it('prefers lpaCode over lpaContact when saving contact LPA data', async () => {
		const service = createService();
		const handler = updateCaseField(service);
		const context = createSaveContext({
			params: {
				section: 'contacts',
				manageListAction: 'edit',
				manageListItemId: 'contact-1'
			},
			body: {
				firstName: 'Jane',
				lpaCode: 'E60000002',
				lpaContact: 'E60000001'
			}
		});

		await save(handler, context);

		const update = service.db.contact.update.mock.calls[0].arguments[0];

		assert.deepEqual(update.data.lpa.connectOrCreate, {
			where: {
				lpaCode: 'E60000002'
			},
			create: {
				lpaCode: 'E60000002',
				lpaName: ''
			}
		});
	});

	describe('case update (default action)', () => {
		it('updates overview fields by answer key across Case and related models', async () => {
			const service = createService();
			const handler = updateCaseField(service);
			const context = createSaveContext({
				url: '/overview',
				params: { question: 'an-unrelated-question-name' },
				body: {
					planTitle: '  Southshire Local Plan  ',
					planType: 'Local Plan',
					caseOfficer: '  John Doe  ',
					assessorGateway3: '  Legacy assessor field  ',
					assessorName: '  Alex Assessor  ',
					gateway3AssessorName: '  Alex Inspector  ',
					programmeOfficerFirstName: 'Pat',
					examinationWebsite: 'https://example.com',
					examiningInspector1: 'Insp One',
					qaInspector1: 'QA One'
				}
			});

			await save(handler, context);

			assert.equal(service.db.case.update.mock.callCount(), 2);
			const args = service.db.case.update.mock.calls[0].arguments[0] as any;
			assert.deepEqual(args.where, { reference: 'PLAN-123456' });
			assert.equal(args.data.planTitle, 'Southshire Local Plan');
			assert.equal(args.data.planType, 'Local Plan');
			assert.equal(args.data.caseOfficer, 'John Doe');
			assert.equal(args.data.assessorGateway3, 'Legacy assessor field');
			assert.deepEqual(args.data.gateway2Info.upsert.create.assessorName, 'Alex Assessor');
			assert.ok(args.data.gateway2Info.upsert.create.assessorAppointmentDate instanceof Date);
			assert.equal(args.data.gateway3Info.upsert.create.assessorName, 'Alex Inspector');
			assert.equal(args.data.gateway3Info.upsert.create.programmeOfficerFirstName, 'Pat');
			assert.equal(args.data.examinationInfo.upsert.create.examinationWebsite, 'https://example.com');
			assert.equal(args.data.examinationInfo.upsert.create.examiningInspector1, 'Insp One');
			assert.equal(args.data.examinationInfo.upsert.create.qaInspector1, 'QA One');
			assert.ok(args.data.examinationInfo.upsert.create.examiningInspectorAppointmentDate instanceof Date);
			assert.deepEqual(service.db.examinationInfo.updateMany.mock.calls[0].arguments[0], {
				where: {
					caseId: CASE_ID,
					status: EXAMINATION_STATUS_ID.SUBMITTED
				},
				data: { status: EXAMINATION_STATUS_ID.IN_EXAMINATION }
			});
			// The website is also updated wherever the Portal submitted it, as that is where Manage reads it from
			const portalWebsiteUpdate = {
				where: { caseId: CASE_ID, examinationWebsiteUrl: { not: null } },
				data: { examinationWebsiteUrl: 'https://example.com' }
			};
			assert.deepEqual(service.db.examinationInfo.updateMany.mock.calls[1].arguments[0], portalWebsiteUpdate);
			assert.deepEqual(service.db.gateway3Info.updateMany.mock.calls[0].arguments[0], portalWebsiteUpdate);
		});
	});

	it('upserts contact details on the check-contact-details overview question', async () => {
		const service = createService();
		const handler = updateCaseField(service);
		const context = createSaveContext({
			url: '/overview',
			params: {
				question: 'check-contact-details',
				manageListItemId: 'contact-1'
			},
			body: {
				firstName: 'Jane',
				lastName: 'Smith',
				email: 'jane@example.com',
				phone: '01234567890',
				lpaContact: 'E60000001'
			}
		});

		await save(handler, context);

		assert.equal(service.db.contact.upsert.mock.callCount(), 1);
		assert.deepEqual(service.db.contact.upsert.mock.calls[0].arguments[0], {
			where: {
				id: 'contact-1'
			},
			create: {
				firstName: 'Jane',
				id: 'contact-1',
				lastName: 'Smith',
				displayOrder: 1,
				email: 'jane@example.com',
				phoneNumber: '01234567890',
				lpa: {
					connectOrCreate: {
						where: {
							lpaCode: 'E60000001'
						},
						create: {
							lpaCode: 'E60000001',
							lpaName: ''
						}
					}
				},
				cases: {
					connect: {
						reference: REFERENCE
					}
				}
			},
			update: {
				firstName: 'Jane',
				lastName: 'Smith',
				displayOrder: 1,
				email: 'jane@example.com',
				phoneNumber: '01234567890',
				lpa: {
					connectOrCreate: {
						where: {
							lpaCode: 'E60000001'
						},
						create: {
							lpaCode: 'E60000001',
							lpaName: ''
						}
					}
				}
			}
		});
	});

	it('upserts programme officer details based on their answer keys', async () => {
		const service = createService();
		const handler = updateCaseField(service);
		const context = createSaveContext({
			url: '/overview',
			params: { question: 'not-the-programme-officer-question' },
			body: {
				programmeOfficerFirstName: 'Pat',
				programmeOfficerLastName: 'Officer',
				programmeOfficerEmail: 'pat.officer@example.com'
			}
		});

		await save(handler, context);

		assert.equal(service.db.case.update.mock.callCount(), 2);
		assert.deepEqual(service.db.case.update.mock.calls[0].arguments[0].data.gateway3Info, {
			upsert: {
				create: {
					programmeOfficerFirstName: 'Pat',
					programmeOfficerLastName: 'Officer',
					programmeOfficerEmail: 'pat.officer@example.com'
				},
				update: {
					programmeOfficerFirstName: 'Pat',
					programmeOfficerLastName: 'Officer',
					programmeOfficerEmail: 'pat.officer@example.com'
				}
			}
		});
	});

	it('does not upsert contact details when the current item id is empty', async () => {
		const service = createService();
		const handler = updateCaseField(service);
		const context = createSaveContext({
			url: '/overview',
			params: {
				question: 'check-contact-details',
				manageListItemId: ''
			},
			body: {
				firstName: 'Jane'
			}
		});

		await save(handler, context);

		assert.equal(service.db.contact.upsert.mock.callCount(), 0);
		assert.equal(service.db.case.update.mock.callCount(), 0);
	});

	it('upserts gateway 1 data', async () => {
		const service = createService();
		const handler = updateCaseField(service);
		const date = new Date('2026-01-01T00:00:00.000Z');
		const context = createSaveContext({
			url: '/gateway-1',
			body: {
				noticeOfIntention: date,
				dsaChecked: '  yes  '
			}
		});

		await save(handler, context);

		assert.equal(service.db.gateway1Info.upsert.mock.callCount(), 1);
		assert.deepEqual(service.db.gateway1Info.upsert.mock.calls[0].arguments[0], {
			where: {
				caseId: CASE_ID
			},
			update: {
				noticeOfIntention: date,
				dsaChecked: 'yes'
			},
			create: {
				caseId: CASE_ID,
				noticeOfIntention: date,
				dsaChecked: 'yes'
			}
		});
	});

	it('upserts gateway 2 data and sets appointment date for the assessor question', async () => {
		const service = createService();
		const handler = updateCaseField(service);
		const context = createSaveContext({
			url: '/gateway-2',
			params: {
				question: 'assessor-gateway-2'
			},
			body: {
				assessorName: '  Alex Assessor  '
			}
		});

		await save(handler, context);

		assert.equal(service.db.gateway2Info.upsert.mock.callCount(), 1);

		const upsert = service.db.gateway2Info.upsert.mock.calls[0].arguments[0];

		assert.equal(upsert.where.caseId, CASE_ID);
		assert.equal(upsert.update.assessorName, 'Alex Assessor');
		assert.equal(upsert.create.assessorName, 'Alex Assessor');
		assert.ok(upsert.update.assessorAppointmentDate instanceof Date);
		assert.ok(upsert.create.assessorAppointmentDate instanceof Date);
	});

	it('upserts gateway 3 data and sets appointment date for the assessor question', async () => {
		const service = createService();
		// Just mock the first call, which fetches the submission details
		service.db.case.findUnique.mock.mockImplementationOnce(
			async () => ({
				gateway3Info: {
					submissions: [
						{
							id: 'someId',
							decision: undefined,
							completionDate: undefined,
							gateway3InfoId: undefined
						}
					]
				}
			}),
			0
		);
		const handler = updateCaseField(service);
		const context = createSaveContext({
			url: '/gateway-3',
			params: {
				question: 'assessor-gateway-3'
			},
			body: {
				assessorName: '  Alex Assessor  '
			}
		});

		await save(handler, context);
		assert.equal(service.db.gateway3Info.upsert.mock.callCount(), 1);

		const upsert = service.db.gateway3Info.upsert.mock.calls[0].arguments[0];

		assert.equal(upsert.where.caseId, CASE_ID);
		assert.equal(upsert.update.assessorName, 'Alex Assessor');
		assert.equal(upsert.create.caseId, CASE_ID);
		assert.equal(upsert.create.assessorName, 'Alex Assessor');
		assert.ok(upsert.update.assessorAppointmentDate instanceof Date);
		assert.ok(upsert.create.assessorAppointmentDate instanceof Date);
	});

	it('upserts examination letter date data', async () => {
		const service = createService();
		const handler = updateCaseField(service);
		const letterSentToMHCLGDate = new Date('2026-12-15T00:00:00.000Z');
		const letterIssueDate = new Date('2026-12-16T00:00:00.000Z');
		const context = createSaveContext({
			url: '/examination',
			body: {
				letterSentToMHCLGDate,
				letterIssueDate
			}
		});

		await save(handler, context);

		assert.equal(service.db.examinationInfo.upsert.mock.callCount(), 1);
		assert.deepEqual(service.db.examinationInfo.upsert.mock.calls[0].arguments[0], {
			where: {
				caseId: CASE_ID
			},
			update: {
				letterSentToMHCLGDate,
				letterIssueDate
			},
			create: {
				caseId: CASE_ID,
				letterSentToMHCLGDate,
				letterIssueDate
			}
		});
	});

	it('upserts examination Fact Check date data', async () => {
		const service = createService();
		const handler = updateCaseField(service);
		const factCheckDateReceivedFromInspector = new Date('2026-01-06T12:00:00.000Z');
		const factCheckDueDate = new Date('2026-01-07T12:00:00.000Z');
		const factCheckActualDate = new Date('2026-01-08T12:00:00.000Z');
		const factCheckReceivedBackFromLPADate = new Date('2026-01-09T12:00:00.000Z');
		const finalReportIssueDate = new Date('2026-01-10T12:00:00.000Z');
		const context = createSaveContext({
			url: '/examination',
			body: {
				factCheckDateReceivedFromInspector,
				factCheckDueDate,
				factCheckActualDate,
				factCheckReceivedBackFromLPADate,
				finalReportIssueDate
			}
		});

		await save(handler, context);

		assert.equal(service.db.examinationInfo.upsert.mock.callCount(), 1);
		assert.deepEqual(service.db.examinationInfo.upsert.mock.calls[0].arguments[0], {
			where: {
				caseId: CASE_ID
			},
			update: {
				factCheckDateReceivedFromInspector,
				factCheckDueDate,
				factCheckActualDate,
				factCheckReceivedBackFromLPADate,
				finalReportIssueDate
			},
			create: {
				caseId: CASE_ID,
				factCheckDateReceivedFromInspector,
				factCheckDueDate,
				factCheckActualDate,
				factCheckReceivedBackFromLPADate,
				finalReportIssueDate
			}
		});
	});

	it('renders 404 when saving an unknown case page', async () => {
		const service = createService();
		const handler = updateCaseField(service);
		const context = createSaveContext({
			url: '/unknown-page'
		});

		await save(handler, context);

		assert.equal(service.logger.info.mock.callCount(), 1);
		assert.match(service.logger.info.mock.calls[0].arguments[0], /unknown-page/);

		assert.equal(context.res.status.mock.callCount(), 1);
		assert.equal(context.res.status.mock.calls[0].arguments[0], 404);

		assert.equal(context.res.render.mock.callCount(), 1);
		assert.equal(context.res.render.mock.calls[0].arguments[0], 'views/errors/404.njk');
	});
});

describe('updateCaseHistory', () => {
	const service = createService();
	const context = createSaveContext({
		url: '/case'
	});

	it('uses question and multi-field titles for case history labels', async () => {
		const service = createService();

		await updateCaseHistory(
			service,
			context.req,
			service.db,
			{ planTitle: 'Old plan', firstName: 'Jane', email: null },
			{ planTitle: 'New plan', firstName: 'Joan', email: 'joan@example.com' },
			REFERENCE,
			CURRENT_USER
		);

		const entries = service.db.case.update.mock.calls[0].arguments[0].data.caseHistories.create;
		assert.deepEqual(entries, [
			{ event: 'Title updated from Old plan to New plan', username: CURRENT_USER },
			{ event: 'First name updated from Jane to Joan', username: CURRENT_USER },
			{ event: 'Email address joan@example.com added', username: CURRENT_USER }
		]);
	});

	it('uses a defined label for every configured question and multi-field input', async () => {
		const service = createService();

		const questionList = Object.values(questions);
		const inputFields = questionList
			.filter((question) => question instanceof CUSTOM_COMPONENT_CLASSES[CUSTOM_COMPONENTS.CUSTOM_MULTI_FIELD_INPUT])
			.flatMap((question) => question.inputFields);
		const configuredFields = [...questionList, ...inputFields];
		const fieldNames = new Set(
			configuredFields.map((question) => question.fieldName).filter((fieldName) => !!fieldName)
		);
		const previousValues = Object.fromEntries([...fieldNames].map((fieldName) => [fieldName, 'old value']));
		const newValues = Object.fromEntries([...fieldNames].map((fieldName) => [fieldName, 'new value']));

		await updateCaseHistory(service, context.req, service.db, previousValues, newValues, REFERENCE, CURRENT_USER);

		const entries = service.db.case.update.mock.calls[0].arguments[0].data.caseHistories.create;
		for (const [index, fieldName] of [...fieldNames].entries()) {
			const label = entries[index].event.split(' updated from ')[0];
			const question = configuredFields.findLast((question) => question.fieldName === fieldName);
			assert.equal(label, question?.title ?? fieldName, `Incorrect label for ${fieldName}`);
			assert.notEqual(label, 'undefined', `Missing label for ${fieldName}`);
		}
	});

	it('falls back to the field name when no question title provided', async () => {
		const service = createService();

		await updateCaseHistory(
			service,
			context.req,
			service.db,
			{ exampleFieldName: 'old value' },
			{ exampleFieldName: 'new value' },
			REFERENCE,
			CURRENT_USER
		);

		const entries = service.db.case.update.mock.calls[0].arguments[0].data.caseHistories.create;
		assert.equal(entries[0].event, 'exampleFieldName updated from old value to new value');
	});

	it('uses an override event when provided', async () => {
		const service = createService();

		await updateCaseHistory(
			service,
			context.req,
			service.db,
			{ firstName: 'Jane' },
			{ firstName: 'Joan' },
			REFERENCE,
			CURRENT_USER,
			{ firstName: 'Contact updated' }
		);

		const entries = service.db.case.update.mock.calls[0].arguments[0].data.caseHistories.create;
		assert.equal(entries[0].event, 'Contact updated');
	});

	it('uses readable copy for Examination letter date updates', async () => {
		const db = {
			case: {
				update: mock.fn(async () => ({}))
			}
		};

		await updateCaseHistory(
			service,
			context.req,
			db as any,
			{
				letterSentToMHCLGDate: null,
				letterIssueDate: null
			},
			{
				letterSentToMHCLGDate: new Date('2026-10-03T23:00:00.000Z'),
				letterIssueDate: new Date('2026-10-04T23:00:00.000Z')
			},
			REFERENCE,
			CURRENT_USER
		);

		const entries = db.case.update.mock.calls[0].arguments[0].data.caseHistories.create;

		assert.equal(entries[0].event, 'Letter sent to MHCLG date updated to 4 October 2026');
		assert.equal(entries[1].event, 'Letter issue date updated to 5 October 2026');
	});

	it('uses readable copy for Fact Check date updates', async () => {
		const service = createService();

		await updateCaseHistory(
			service,
			context.req,
			service.db,
			{
				factCheckDateReceivedFromInspector: null,
				factCheckDueDate: null,
				factCheckActualDate: null,
				factCheckReceivedBackFromLPADate: null,
				finalReportIssueDate: null
			},
			{
				factCheckDateReceivedFromInspector: new Date('2026-01-06T12:00:00.000Z'),
				factCheckDueDate: new Date('2026-01-07T12:00:00.000Z'),
				factCheckActualDate: new Date('2026-01-08T12:00:00.000Z'),
				factCheckReceivedBackFromLPADate: new Date('2026-01-09T12:00:00.000Z'),
				finalReportIssueDate: new Date('2026-01-10T12:00:00.000Z')
			},
			REFERENCE,
			CURRENT_USER
		);

		const entries = service.db.case.update.mock.calls[0].arguments[0].data.caseHistories.create;

		// the case history labels follow the row headings shown on the Examination tab (LPBO-478),
		// which for the examination journey's QA/fact-check questions are the simplified titles
		assert.equal(entries[0].event, 'Report sent to QA for fact-check updated to 6 January 2026');
		assert.equal(entries[1].event, 'LPA response due updated to 7 January 2026');
		assert.equal(entries[2].event, 'Fact Check actual date updated to 8 January 2026');
		assert.equal(entries[3].event, 'LPA response received updated to 9 January 2026');
		assert.equal(entries[4].event, 'Final report issue date updated to 10 January 2026');
	});

	it('uses readable copy for Important Dates updates', async () => {
		const service = createService();

		await updateCaseHistory(
			service,
			context.req,
			service.db,
			{
				withdrawnDate: null,
				isSound: null,
				soundUnsoundDate: null,
				adoptionDate: null,
				approvedForCILDate: null
			},
			{
				withdrawnDate: new Date('2026-01-08T12:00:00.000Z'),
				isSound: 'unsound',
				soundUnsoundDate: new Date('2026-01-09T12:00:00.000Z'),
				adoptionDate: new Date('2026-01-10T12:00:00.000Z'),
				approvedForCILDate: new Date('2026-01-11T12:00:00.000Z')
			},
			REFERENCE,
			CURRENT_USER
		);

		const entries = service.db.case.update.mock.calls[0].arguments[0].data.caseHistories.create;

		assert.equal(entries[0].event, 'Withdrawn date updated to 8 January 2026');
		assert.equal(entries[1].event, 'Outcome updated to Unsound');
		assert.equal(entries[2].event, 'Report issued updated to 9 January 2026');
		assert.equal(entries[3].event, 'Adoption date updated to 10 January 2026');
		assert.equal(entries[4].event, 'Approved for CIL date updated to 11 January 2026');
	});
});

describe('trimStringValues', () => {
	it('trims string values', () => {
		assert.deepEqual(
			trimStringValues({
				planTitle: '  Southshire Local Plan  ',
				caseOfficer: '  John Doe  '
			}),
			{
				planTitle: 'Southshire Local Plan',
				caseOfficer: 'John Doe'
			}
		);
	});

	it('does not mutate the input object', () => {
		const input = {
			planTitle: '  Southshire Local Plan  '
		};

		const output = trimStringValues(input);

		assert.notEqual(output, input);
		assert.equal(input.planTitle, '  Southshire Local Plan  ');
		assert.equal(output.planTitle, 'Southshire Local Plan');
	});

	it('leaves non-string values unchanged', () => {
		const date = new Date('2026-01-01T00:00:00.000Z');

		assert.deepEqual(
			trimStringValues({
				name: '  value  ',
				count: 1,
				enabled: true,
				date,
				missing: undefined
			}),
			{
				name: 'value',
				count: 1,
				enabled: true,
				date,
				missing: undefined
			}
		);
	});
});

describe('buildGetJourneyMiddleware', () => {
	function createMiddlewareContext({
		url = '/overview',
		reference = REFERENCE,
		pageLoadHandler = OverviewTabHandler
	}: {
		url?: string;
		reference?: unknown;
		pageLoadHandler?: new () => OverviewPageLoadHandler;
	} = {}) {
		const service = createService();
		service.db.documentSet.findMany.mock.mockImplementation(async () => MOCK_DOCUMENT_SETS);
		const req: any = {
			url,
			params: {
				reference
			},
			session: {
				fileUploader: null
			}
		};
		const res = createResponse();
		const next = mock.fn();

		return {
			service,
			req,
			res,
			next,
			handler: buildGetJourneyMiddleware(service, JOURNEY_ID, pageLoadHandler)
		};
	}

	it('excludes draft and deleted documents from the case header status', async () => {
		const ctx = createMiddlewareContext({
			pageLoadHandler: class {
				handle = mock.fn(async () => {});
			}
		});

		await ctx.handler(ctx.req, ctx.res, ctx.next);

		assert.deepEqual(
			ctx.service.db.document.findMany.mock.calls.map(({ arguments: [query] }) => query),
			[gateway2SetIds, gateway3SetIds].map((documentSetIds) => ({
				where: { caseId: CASE_ID, documentSetId: { in: documentSetIds }, isDeleted: false, isTemp: false }
			}))
		);
	});

	it('renders 404 when the case title cannot be found', async () => {
		const ctx = createMiddlewareContext();

		ctx.service.db.case.findUnique.mock.mockImplementation(async () => null);

		await ctx.handler(ctx.req, ctx.res, ctx.next);

		assert.equal(ctx.service.db.case.findUnique.mock.callCount(), 1);
		assert.deepEqual(ctx.service.db.case.findUnique.mock.calls[0].arguments[0], {
			where: {
				reference: REFERENCE
			},
			select: {
				id: true,
				planTitle: true,
				deletedDate: true
			}
		});

		assert.equal(ctx.res.status.mock.callCount(), 1);
		assert.equal(ctx.res.status.mock.calls[0].arguments[0], 404);

		assert.equal(ctx.res.render.mock.callCount(), 1);
		assert.equal(ctx.res.render.mock.calls[0].arguments[0], 'views/errors/404.njk');

		assert.equal(ctx.next.mock.callCount(), 0);
	});

	it('renders a 404 when the case has been deleted', async () => {
		const ctx = createMiddlewareContext();

		ctx.service.db.case.findUnique.mock.mockImplementation(async () => {
			return {
				deletedDate: new Date(2026, 0, 1)
			};
		});
		await ctx.handler(ctx.req, ctx.res, ctx.next);
		assert.equal(ctx.res.status.mock.callCount(), 1);
		assert.equal(ctx.res.status.mock.calls[0].arguments[0], 404);

		assert.equal(ctx.res.render.mock.callCount(), 1);
		assert.equal(ctx.res.render.mock.calls[0].arguments[0], 'views/errors/404.njk');

		assert.equal(ctx.next.mock.callCount(), 0);
	});
	it('loads overview journey data and maps list answers', async () => {
		const ctx = createMiddlewareContext({
			url: '/overview'
		});
		const noteCreatedDate = new Date();

		const overviewData = {
			reference: REFERENCE,
			planTitle: 'Southshire Local Plan',
			planType: 'Local Plan',
			gateway2Info: {
				assessorName: 'Alex Assessor'
			},
			lpas: [
				{
					lpaCode: 'E60000001'
				},
				{
					lpaCode: 'E60000002'
				}
			],
			contacts: [
				{
					id: 'contact-1',
					firstName: 'Jane',
					lastName: 'Smith',
					email: 'jane@example.com',
					phoneNumber: '01234567890',
					lpaCode: 'E60000001'
				}
			],
			examinationInfo: [
				{
					examiningInspector1: 'Inspector Goole',
					examiningInspector2: 'Inspector gadget',
					examiningInspector3: null,
					examinationWebsite: 'some website',
					qaInspector1: 'Inspector Goole',
					qaInspector2: 'Inspector Goolish',
					qaInspector3: 'Inspector Goolishish'
				}
			],
			notes: [
				{
					text: 'some note',
					createdTime: noteCreatedDate,
					createdBy: 'Some person'
				}
			]
		};

		let caseFindCount = 0;
		ctx.service.db.case.findUnique.mock.mockImplementation(async () => {
			caseFindCount += 1;
			return caseFindCount === 1 ? { id: CASE_ID, planTitle: 'Southshire Local Plan' } : overviewData;
		});

		await ctx.handler(ctx.req, ctx.res, ctx.next);

		assert.equal(ctx.service.db.case.findUnique.mock.callCount(), 2);

		assert.deepEqual(ctx.service.db.case.findUnique.mock.calls[0].arguments[0], {
			where: { reference: 'PLAN-123456' },
			select: { id: true, planTitle: true, deletedDate: true }
		});

		assert.deepEqual(ctx.service.db.case.findUnique.mock.calls[1].arguments[0], {
			where: {
				reference: REFERENCE
			},
			include: {
				caseHistories: {
					orderBy: {
						date: 'desc'
					}
				},
				lpas: true,
				contacts: true,
				gateway2Info: {
					select: {
						assessorName: true
					}
				},
				gateway3Info: {
					select: {
						programmeOfficerFirstName: true,
						programmeOfficerLastName: true,
						programmeOfficerEmail: true,
						assessorName: true,
						examinationWebsiteUrl: true,
						submissions: { select: { submittedDate: true, completionDate: true } }
					}
				},
				examinationInfo: {
					select: {
						examiningInspector1: true,
						examiningInspector2: true,
						examiningInspector3: true,
						examinationWebsite: true,
						examinationWebsiteUrl: true,
						status: true,
						qaInspector1: true,
						qaInspector2: true,
						qaInspector3: true
					}
				},
				notes: true
			}
		});

		assert.equal(ctx.res.locals.planTitle, 'Southshire Local Plan');
		assert.equal(ctx.res.locals.reference, REFERENCE);
		assert.equal(ctx.res.locals.journeyResponse.answers.assessorName, 'Alex Assessor');

		assert.deepEqual(ctx.res.locals.journeyResponse.answers.checkLpas, [
			{
				id: 'E60000001',
				lpa: 'E60000001'
			},
			{
				id: 'E60000002',
				lpa: 'E60000002'
			}
		]);

		assert.deepEqual(ctx.res.locals.journeyResponse.answers.contactDetails, [
			{
				id: 'contact-1',
				firstName: 'Jane',
				lastName: 'Smith',
				email: 'jane@example.com',
				phoneNumber: '01234567890',
				lpaCode: 'E60000001',
				phone: '01234567890',
				lpaContact: 'E60000001'
			}
		]);

		assert.deepEqual(ctx.res.locals.journeyResponse.answers.examinationInfo, [
			{
				examiningInspector1: 'Inspector Goole',
				examiningInspector2: 'Inspector gadget',
				examiningInspector3: null,
				examinationWebsite: 'some website',
				qaInspector1: 'Inspector Goole',
				qaInspector2: 'Inspector Goolish',
				qaInspector3: 'Inspector Goolishish'
			}
		]);
		assert.deepEqual(ctx.res.locals.journeyResponse.answers.notes, [
			{
				text: 'some note',
				createdTime: noteCreatedDate,
				createdBy: 'Some person'
			}
		]);

		assert.equal(ctx.next.mock.callCount(), 1);
	});

	it('renders 404 when overview data cannot be found', async () => {
		const ctx = createMiddlewareContext({
			url: '/overview'
		});

		let caseFindCount = 0;
		ctx.service.db.case.findUnique.mock.mockImplementation(async () => {
			caseFindCount += 1;
			return caseFindCount === 1 ? { planTitle: 'Southshire Local Plan' } : null;
		});

		await ctx.handler(ctx.req, ctx.res, ctx.next);

		assert.equal(ctx.service.db.case.findUnique.mock.callCount(), 2);

		assert.equal(ctx.res.status.mock.callCount(), 1);
		assert.equal(ctx.res.status.mock.calls[0].arguments[0], 404);

		assert.equal(ctx.res.render.mock.callCount(), 1);
		assert.equal(ctx.res.render.mock.calls[0].arguments[0], 'views/errors/404.njk');

		assert.equal(ctx.next.mock.callCount(), 0);
	});

	it('loads gateway 1 journey data', async () => {
		const ctx = createMiddlewareContext({
			url: '/gateway-1',
			pageLoadHandler: Gateway1TabHandler
		});

		ctx.service.db.case.findUnique.mock.mockImplementation(async () => ({
			id: CASE_ID,
			planTitle: 'Southshire Local Plan'
		}));

		ctx.service.db.gateway1Info.findUnique.mock.mockImplementation(async () => ({
			caseId: CASE_ID,
			dsaChecked: 'yes'
		}));

		ctx.service.db.documentSet.findMany.mock.mockImplementation(async () => MOCK_DOCUMENT_SETS);
		ctx.service.db.document.findMany.mock.mockImplementation(async () => MOCK_DOCUMENT_SETS);

		await ctx.handler(ctx.req, ctx.res, ctx.next);

		assert.deepEqual(ctx.service.db.gateway1Info.findUnique.mock.calls[0].arguments[0], {
			where: {
				caseId: CASE_ID
			}
		});

		assert.equal(ctx.res.locals.planTitle, 'Southshire Local Plan');
		assert.equal(ctx.res.locals.reference, REFERENCE);
		assert.equal(ctx.res.locals.journeyResponse.answers.dsaChecked, 'yes');
		assert.equal(ctx.next.mock.callCount(), 1);
	});

	it('loads gateway 2 journey data', async () => {
		const ctx = createMiddlewareContext({
			url: '/gateway-2',
			pageLoadHandler: Gateway2TabHandler
		});

		ctx.service.db.case.findUnique.mock.mockImplementation(async () => ({
			id: CASE_ID,
			reference: 'some reference',
			planTitle: 'Southshire Local Plan'
		}));

		ctx.service.db.gateway2Info.findUnique.mock.mockImplementation(async () => ({
			caseId: CASE_ID,
			assessorName: 'Alex Assessor',
			workshops: []
		}));

		ctx.service.db.documentSet.findMany.mock.mockImplementation(async () => MOCK_DOCUMENT_SETS);
		ctx.service.db.document.findMany.mock.mockImplementation(async () => MOCK_DOCUMENT_SETS);

		await ctx.handler(ctx.req, ctx.res, ctx.next);

		assert.deepEqual(ctx.service.db.gateway2Info.findUnique.mock.calls[0].arguments[0], {
			include: {
				workshops: true,
				statusLookup: {
					select: {
						id: true,
						displayName: true
					}
				}
			},
			where: {
				caseId: CASE_ID
			}
		});

		assert.equal(ctx.res.locals.planTitle, 'Southshire Local Plan');
		assert.equal(ctx.res.locals.reference, REFERENCE);
		assert.equal(ctx.res.locals.journeyResponse.answers.assessorName, 'Alex Assessor');
		assert.equal(ctx.next.mock.callCount(), 1);
	});

	it('loads gateway 3 journey data', async () => {
		const ctx = createMiddlewareContext({
			url: '/gateway-3',
			pageLoadHandler: Gateway3TabHandler
		});

		ctx.service.db.case.findUnique.mock.mockImplementation(async () => ({
			id: CASE_ID,
			planTitle: 'Southshire Local Plan'
		}));

		ctx.service.db.gateway3Info.findUnique.mock.mockImplementation(async () => ({
			caseId: CASE_ID,
			assessorName: 'Alex Assessor',
			submissions: [
				{
					id: 'someId',
					decision: undefined,
					completionDate: undefined,
					gateway3InfoId: undefined
				}
			]
		}));
		ctx.service.db.documentSet.findMany.mock.mockImplementation(async () => MOCK_DOCUMENT_SETS);

		await ctx.handler(ctx.req, ctx.res, ctx.next);

		assert.deepEqual(ctx.service.db.gateway3Info.findUnique.mock.calls[0].arguments[0], {
			where: {
				caseId: CASE_ID
			},
			include: { submissions: true }
		});

		assert.equal(ctx.res.locals.planTitle, 'Southshire Local Plan');
		assert.equal(ctx.res.locals.reference, REFERENCE);
		assert.equal(ctx.res.locals.journeyResponse.answers.assessorName, 'Alex Assessor');
		assert.equal(ctx.next.mock.callCount(), 1);
	});

	it('uses the examination website the LPA submitted for Gateway 3', async () => {
		const ctx = createMiddlewareContext({
			url: '/gateway-3',
			pageLoadHandler: Gateway3TabHandler
		});

		ctx.service.db.case.findUnique.mock.mockImplementation(async () => ({
			id: CASE_ID,
			planTitle: 'Southshire Local Plan'
		}));
		ctx.service.db.gateway3Info.findUnique.mock.mockImplementation(async () => ({
			caseId: CASE_ID,
			examinationWebsiteUrl: 'www.lpa-example.com',
			submissions: [
				{
					id: 'someId',
					decision: undefined,
					submittedDate: new Date('2026-12-01'),
					completionDate: undefined,
					gateway3InfoId: undefined
				}
			]
		}));
		ctx.service.db.examinationInfo.findUnique.mock.mockImplementation(async () => ({ examinationWebsite: null }));
		ctx.service.db.documentSet.findMany.mock.mockImplementation(async () => MOCK_DOCUMENT_SETS);

		await ctx.handler(ctx.req, ctx.res, ctx.next);

		assert.equal(ctx.res.locals.journeyResponse.answers.examinationWebsite, 'www.lpa-example.com');
		assert.equal(ctx.next.mock.callCount(), 1);
	});

	it('does not show the Gateway 3 examination website before the LPA has submitted the declaration', async () => {
		const ctx = createMiddlewareContext({
			url: '/gateway-3',
			pageLoadHandler: Gateway3TabHandler
		});

		ctx.service.db.case.findUnique.mock.mockImplementation(async () => ({
			id: CASE_ID,
			planTitle: 'Southshire Local Plan'
		}));
		ctx.service.db.gateway3Info.findUnique.mock.mockImplementation(async () => ({
			caseId: CASE_ID,
			examinationWebsiteUrl: 'www.lpa-draft-example.com',
			submissions: [
				{ id: 'someId', decision: undefined, submittedDate: null, completionDate: null, gateway3InfoId: undefined }
			]
		}));
		ctx.service.db.examinationInfo.findUnique.mock.mockImplementation(async () => ({ examinationWebsite: null }));
		ctx.service.db.documentSet.findMany.mock.mockImplementation(async () => MOCK_DOCUMENT_SETS);

		await ctx.handler(ctx.req, ctx.res, ctx.next);

		assert.equal(ctx.res.locals.journeyResponse.answers.examinationWebsite, null);
		assert.equal(ctx.next.mock.callCount(), 1);
	});

	it('shows the Portal examination submission website on Gateway 3 ahead of the other saved addresses', async () => {
		const ctx = createMiddlewareContext({
			url: '/gateway-3',
			pageLoadHandler: Gateway3TabHandler
		});

		ctx.service.db.case.findUnique.mock.mockImplementation(async () => ({
			id: CASE_ID,
			planTitle: 'Southshire Local Plan'
		}));
		ctx.service.db.gateway3Info.findUnique.mock.mockImplementation(async () => ({
			caseId: CASE_ID,
			examinationWebsiteUrl: 'www.lpa-example.com',
			submissions: [{ id: 'someId', decision: undefined, completionDate: undefined, gateway3InfoId: undefined }]
		}));
		ctx.service.db.examinationInfo.findUnique.mock.mockImplementation(async () => ({
			examinationWebsite: 'www.manage-example.com',
			examinationWebsiteUrl: 'www.lpa-examination-example.com'
		}));
		ctx.service.db.documentSet.findMany.mock.mockImplementation(async () => MOCK_DOCUMENT_SETS);

		await ctx.handler(ctx.req, ctx.res, ctx.next);

		assert.equal(ctx.res.locals.journeyResponse.answers.examinationWebsite, 'www.lpa-examination-example.com');
	});

	it('continues the Gateway 3 document page when no files have been uploaded', async () => {
		const ctx = createMiddlewareContext({
			url: '/gateway-3/gateway-3-submission/gateway-3-document',
			pageLoadHandler: Gateway3TabHandler
		});

		Object.assign(ctx.req, {
			method: 'POST',
			params: {
				reference: REFERENCE,
				section: 'gateway-3-submission-1',
				question: 'gateway-3-document-1'
			},
			originalUrl: `/case/${REFERENCE}/gateway-3/gateway-3-submission/gateway-3-document`
		});

		ctx.service.db.case.findUnique.mock.mockImplementation(async () => ({
			id: CASE_ID,
			planTitle: 'Southshire Local Plan'
		}));
		ctx.service.db.gateway3Info.findUnique.mock.mockImplementation(async () => ({
			caseId: CASE_ID,
			submissions: [
				{
					id: 'someId',
					decision: undefined,
					completionDate: undefined,
					gateway3InfoId: undefined
				}
			]
		}));
		ctx.service.db.documentSet.findMany.mock.mockImplementation(async () => MOCK_DOCUMENT_SETS);

		await ctx.handler(ctx.req, ctx.res, ctx.next);

		assert.equal(ctx.next.mock.callCount(), 1);
	});

	describe('Gateway 3 submission documents', () => {
		const SUBMISSION_SECTION = 'gateway-3-submission-1';
		const reviewDocumentsUrl = `/case/${REFERENCE}/gateway-3/${SUBMISSION_SECTION}/gateway-3-review-documents-1`;
		const allRequiredDocumentSetIds = Object.values(REQUIRED_DOCUMENT_SETS);
		const missingDocumentErrors = [
			{
				text: 'Proposed local plan intended for submission for examination document is required.',
				href: '#document-proposed-local-plan-intended-for-submission-for-examination'
			},
			{
				text: 'Map of proposed local plan policies document is required.',
				href: '#document-map-of-proposed-local-plan-policies'
			}
		];

		function createGateway3PageContext({
			question,
			addedDocumentSetIds = [],
			session = {}
		}: {
			question: string;
			addedDocumentSetIds?: string[];
			session?: Record<string, unknown>;
		}) {
			const ctx = createMiddlewareContext({
				url: `/gateway-3/${SUBMISSION_SECTION}/${question}`,
				pageLoadHandler: Gateway3TabHandler
			});
			Object.assign(ctx.req, {
				method: 'GET',
				params: { reference: REFERENCE, section: SUBMISSION_SECTION, question },
				originalUrl: `/case/${REFERENCE}/gateway-3/${SUBMISSION_SECTION}/${question}`,
				session: { fileUploader: null, ...session }
			});
			ctx.res.redirect = mock.fn();

			ctx.service.db.case.findUnique.mock.mockImplementation(async () => ({
				id: CASE_ID,
				planTitle: 'Southshire Local Plan'
			}));
			ctx.service.db.gateway3Info.findUnique.mock.mockImplementation(async () => ({
				caseId: CASE_ID,
				submissions: [{ id: 'someId', decision: undefined, completionDate: undefined, gateway3InfoId: undefined }]
			}));
			const addedDocuments = addedDocumentSetIds.map((documentSetId) => ({
				documentSetId,
				name: `${documentSetId}-guid`,
				latestDocumentVersion: { originalFilename: `${documentSetId}.pdf` }
			}));
			// Only compileGateway3Data asks for the latest version of a set of documents
			ctx.service.db.document.findMany.mock.mockImplementation(async (args: any) =>
				args?.where?.documentSetId?.in && args?.include?.latestDocumentVersion ? addedDocuments : []
			);

			return ctx;
		}

		it('redirects a decision request to review documents with an error for each missing document', async () => {
			const ctx = createGateway3PageContext({
				question: 'gateway-3-decision-1',
				addedDocumentSetIds: allRequiredDocumentSetIds.filter(
					(documentSetId) =>
						documentSetId !== REQUIRED_DOCUMENT_SETS.proposedLocalPlan &&
						documentSetId !== REQUIRED_DOCUMENT_SETS.mapOfPolicies
				)
			});

			await ctx.handler(ctx.req, ctx.res, ctx.next);

			assert.deepEqual(ctx.req.session.gateway3DocumentErrors, missingDocumentErrors);
			assert.equal(ctx.res.redirect.mock.callCount(), 1);
			assert.equal(ctx.res.redirect.mock.calls[0].arguments[0], reviewDocumentsUrl);
			assert.equal(ctx.next.mock.callCount(), 0);
		});

		it('lists every required document as missing when none have been added', async () => {
			const ctx = createGateway3PageContext({ question: 'gateway-3-decision-1' });

			await ctx.handler(ctx.req, ctx.res, ctx.next);

			assert.equal(ctx.req.session.gateway3DocumentErrors.length, allRequiredDocumentSetIds.length);
			assert.deepEqual(ctx.req.session.gateway3DocumentErrors.at(-1), {
				text: 'Practical arrangements demonstrating readiness for examination document is required.',
				href: '#document-practical-arrangements-demonstrating-readiness-for-examination'
			});
			assert.equal(ctx.res.redirect.mock.calls[0].arguments[0], reviewDocumentsUrl);
		});

		it('redirects a decision request to the Gateway 3 decision when every required document is added', async () => {
			const ctx = createGateway3PageContext({
				question: 'gateway-3-decision-1',
				addedDocumentSetIds: allRequiredDocumentSetIds
			});

			await ctx.handler(ctx.req, ctx.res, ctx.next);

			assert.equal(ctx.req.session.gateway3DocumentErrors, undefined);
			assert.equal(ctx.res.redirect.mock.callCount(), 1);
			assert.equal(
				ctx.res.redirect.mock.calls[0].arguments[0],
				`/case/${REFERENCE}/gateway-3-report/${SUBMISSION_SECTION}/gateway-3-decision-1`
			);
			assert.equal(ctx.next.mock.callCount(), 0);
		});

		it('shows the missing document errors once on the review documents page', async () => {
			const ctx = createGateway3PageContext({
				question: 'gateway-3-review-documents-1',
				session: { gateway3DocumentErrors: missingDocumentErrors }
			});

			await ctx.handler(ctx.req, ctx.res, ctx.next);

			assert.deepEqual(ctx.res.locals.errorSummary, missingDocumentErrors);
			assert.equal(ctx.req.session.gateway3DocumentErrors, undefined);
			assert.equal(ctx.next.mock.callCount(), 1);
		});

		it('keeps the missing document errors when a different Gateway 3 page loads', async () => {
			const ctx = createGateway3PageContext({
				question: 'gateway-3-assessor-name',
				session: { gateway3DocumentErrors: missingDocumentErrors }
			});

			await ctx.handler(ctx.req, ctx.res, ctx.next);

			assert.equal(ctx.res.locals.errorSummary, undefined);
			assert.deepEqual(ctx.req.session.gateway3DocumentErrors, missingDocumentErrors);
			assert.equal(ctx.next.mock.callCount(), 1);
		});

		it('adds the submission document names to the Gateway 3 answers', async () => {
			const ctx = createGateway3PageContext({
				question: 'gateway-3-review-documents-1',
				addedDocumentSetIds: [REQUIRED_DOCUMENT_SETS.proposedLocalPlan, OPTIONAL_DOCUMENT_SETS.otherDocuments]
			});

			await ctx.handler(ctx.req, ctx.res, ctx.next);

			const { answers } = ctx.res.locals.journeyResponse;
			assert.equal(answers.planContentData.proposedLocalPlan, `${REQUIRED_DOCUMENT_SETS.proposedLocalPlan}.pdf`);
			assert.equal(answers.planContentData.mapOfPolicies, '');
			assert.equal(answers.planContentData.otherDocuments, `${OPTIONAL_DOCUMENT_SETS.otherDocuments}.pdf`);
		});
	});

	it('loads examination journey data', async () => {
		const ctx = createMiddlewareContext({
			url: '/examination',
			pageLoadHandler: ExaminationTabHandler
		});
		const letterSentToMHCLGDate = new Date('2026-10-01T12:00:00.000Z');
		const factCheckDueDate = new Date('2026-01-07T12:00:00.000Z');

		ctx.service.db.case.findUnique.mock.mockImplementation(async () => ({
			id: CASE_ID,
			planTitle: 'Southshire Local Plan'
		}));

		ctx.service.db.examinationInfo.findUnique.mock.mockImplementation(async () => ({
			caseId: CASE_ID,
			letterSentToMHCLGDate,
			factCheckDueDate
		}));

		await ctx.handler(ctx.req, ctx.res, ctx.next);

		assert.deepEqual(ctx.service.db.examinationInfo.findUnique.mock.calls[0].arguments[0], {
			where: {
				caseId: CASE_ID
			},
			include: {
				planPauseHistory: true,
				hearings: true
			}
		});

		assert.equal(ctx.res.locals.planTitle, 'Southshire Local Plan');
		assert.equal(ctx.res.locals.reference, REFERENCE);
		assert.equal(ctx.res.locals.journeyResponse.answers.letterSentToMHCLGDate, letterSentToMHCLGDate);
		assert.equal(ctx.res.locals.journeyResponse.answers.factCheckDueDate, factCheckDueDate);
		assert.equal(ctx.next.mock.callCount(), 1);
	});

	describe('examination website on the Examination tab', () => {
		async function loadExaminationAnswers(
			examinationInfo: Record<string, unknown>,
			gateway3Info: Record<string, unknown> | null,
			url = '/examination'
		) {
			const ctx = createMiddlewareContext({ url, pageLoadHandler: ExaminationTabHandler });
			ctx.service.db.case.findUnique.mock.mockImplementation(async () => ({
				id: CASE_ID,
				planTitle: 'Southshire Local Plan'
			}));
			ctx.service.db.examinationInfo.findUnique.mock.mockImplementation(async () => ({
				caseId: CASE_ID,
				...examinationInfo
			}));
			ctx.service.db.gateway3Info.findUnique.mock.mockImplementation(async () => gateway3Info);

			await ctx.handler(ctx.req, ctx.res, ctx.next);

			return ctx.res.locals.journeyResponse.answers;
		}

		it('uses the website the LPA submitted in the Portal Gateway 3 submission instead of showing not started', async () => {
			const answers = await loadExaminationAnswers(
				{ examinationWebsite: null, examinationWebsiteUrl: null },
				{
					examinationWebsiteUrl: 'www.lpa-gateway-3.example',
					submissions: [{ submittedDate: new Date('2026-12-01'), completionDate: null }]
				}
			);

			assert.equal(answers.examinationWebsite, 'www.lpa-gateway-3.example');
		});

		it('does not use the Portal Gateway 3 website before the LPA has submitted the declaration', async () => {
			const answers = await loadExaminationAnswers(
				{ examinationWebsite: null, examinationWebsiteUrl: null },
				{
					examinationWebsiteUrl: 'www.lpa-gateway-3-draft.example',
					submissions: [{ submittedDate: null, completionDate: null }]
				}
			);

			assert.equal(answers.examinationWebsite, null);
		});

		it('uses the Portal examination submission website ahead of the Gateway 3 one', async () => {
			const answers = await loadExaminationAnswers(
				{ examinationWebsite: null, examinationWebsiteUrl: 'www.lpa-examination.example' },
				{ examinationWebsiteUrl: 'www.lpa-gateway-3.example' }
			);

			assert.equal(answers.examinationWebsite, 'www.lpa-examination.example');
		});

		it('does not show the Portal examination website before the LPA has submitted the examination', async () => {
			const answers = await loadExaminationAnswers(
				{ examinationWebsite: null, examinationWebsiteUrl: 'https://test.com', status: 'in-progress' },
				null
			);

			assert.equal(answers.examinationWebsite, null);
		});

		it('shows the Portal examination website once the LPA has submitted the examination', async () => {
			const answers = await loadExaminationAnswers(
				{ examinationWebsite: null, examinationWebsiteUrl: 'https://test.com', status: 'submitted' },
				null
			);

			assert.equal(answers.examinationWebsite, 'https://test.com');
		});

		it('reads the Portal website even when a different address is saved in Manage', async () => {
			const answers = await loadExaminationAnswers(
				{ examinationWebsite: 'www.manage.example', examinationWebsiteUrl: 'www.lpa-examination.example' },
				{ examinationWebsiteUrl: 'www.lpa-gateway-3.example' }
			);

			assert.equal(answers.examinationWebsite, 'www.lpa-examination.example');
		});

		it('uses the website saved in Manage when the Portal has not submitted one', async () => {
			const answers = await loadExaminationAnswers(
				{ examinationWebsite: 'www.manage.example', examinationWebsiteUrl: null },
				{ examinationWebsiteUrl: null }
			);

			assert.equal(answers.examinationWebsite, 'www.manage.example');
		});

		it('leaves the website empty when it has not been provided anywhere', async () => {
			const answers = await loadExaminationAnswers({ examinationWebsite: null, examinationWebsiteUrl: null }, null);

			assert.equal(answers.examinationWebsite, null);
		});

		it('adds the programme officer saved against Gateway 3, including the phone number', async () => {
			const answers = await loadExaminationAnswers(
				{ examinationWebsiteUrl: 'www.lpa-examination.example' },
				{
					programmeOfficerFirstName: 'Pat',
					programmeOfficerLastName: 'Officer',
					programmeOfficerEmail: 'pat@example.com',
					programmeOfficerPhone: '01234 567890',
					examinationWebsiteUrl: 'www.lpa-gateway-3.example'
				}
			);

			assert.equal(answers.programmeOfficerFirstName, 'Pat');
			assert.equal(answers.programmeOfficerLastName, 'Officer');
			assert.equal(answers.programmeOfficerEmail, 'pat@example.com');
			assert.equal(answers.programmeOfficerPhone, '01234 567890');
			// The Gateway 3 website must not replace the examination row's own Portal answer
			assert.equal(answers.examinationWebsiteUrl, 'www.lpa-examination.example');
		});
	});

	it('marks Manage-page uploads as returning to Manage after confirmation', async () => {
		const ctx = createMiddlewareContext({
			url: '/examination/outcome/examination-report-manage',
			pageLoadHandler: ExaminationTabHandler
		});
		Object.assign(ctx.req, {
			method: 'GET',
			params: {
				reference: REFERENCE,
				section: 'outcome',
				question: 'examination-report-manage'
			}
		});
		ctx.service.db.case.findUnique.mock.mockImplementation(async () => ({
			id: CASE_ID,
			planTitle: 'Southshire Local Plan'
		}));
		ctx.service.db.examinationInfo.findUnique.mock.mockImplementation(async () => ({
			caseId: CASE_ID,
			soundUnsoundDate: new Date('2026-01-01T12:00:00.000Z')
		}));
		ctx.service.db.document.findMany.mock.mockImplementation(async () => [
			{
				guid: 'report-guid',
				name: 'report.pdf',
				documentSetId: '18',
				isDeleted: false,
				latestDocumentVersion: {
					originalFilename: 'report.pdf',
					fileName: 'report.pdf',
					isDeleted: false,
					mime: 'application/pdf',
					size: 100,
					version: 1,
					dateCreated: new Date('2026-01-01T12:00:00.000Z')
				}
			}
		]);

		await ctx.handler(ctx.req, ctx.res, ctx.next);

		assert.equal((ctx.req.session as any).examinationReportReturnToManage, true);
	});

	it('retains saved reports when reopening the uploader from Examination CYA or Manage', async () => {
		const ctx = createMiddlewareContext({
			url: '/examination/outcome/examination-report?returnTo=check',
			pageLoadHandler: ExaminationTabHandler
		});
		Object.assign(ctx.req, {
			method: 'GET',
			query: { returnTo: 'check' },
			params: { reference: REFERENCE, section: 'outcome', question: 'examination-report' }
		});
		ctx.service.db.examinationInfo.findUnique.mock.mockImplementation(async () => ({ isSound: 'sound' }));
		ctx.service.db.document.findMany.mock.mockImplementation(async ({ where }: any) => {
			if (where.documentSetId !== '18') return [];
			const name = where.isTemp === false ? 'saved-report.pdf' : 'temporary-report.pdf';
			return [{ guid: name, name, documentSetId: '18', latestDocumentVersion: { fileName: name, version: 1 } }];
		});

		await ctx.handler(ctx.req, ctx.res, ctx.next);

		const files = ctx.req.session.fileUploader?.[`${REFERENCE}:examinationReport`]?.uploadedFiles;
		assert.deepEqual(
			files?.map((file) => file.fileName),
			['saved-report.pdf', 'temporary-report.pdf']
		);
		assert.deepEqual(ctx.res.locals.journeyResponse.answers.examinationReport, files);

		ctx.req.query = {};
		ctx.req.url = '/examination/outcome/examination-report';
		await ctx.handler(ctx.req, ctx.res, ctx.next);
		assert.deepEqual(
			ctx.res.locals.journeyResponse.answers.examinationReport.map((file: any) => file.fileName),
			['saved-report.pdf', 'temporary-report.pdf']
		);
	});

	it('clears the Manage return marker when there are no uploaded report files', async () => {
		const ctx = createMiddlewareContext({
			url: '/examination/outcome/examination-report-manage',
			pageLoadHandler: ExaminationTabHandler
		});
		Object.assign(ctx.req, {
			method: 'GET',
			params: {
				reference: REFERENCE,
				section: 'outcome',
				question: 'examination-report-manage'
			}
		});
		(ctx.req.session as any).examinationReportReturnToManage = true;
		ctx.service.db.case.findUnique.mock.mockImplementation(async () => ({
			id: CASE_ID,
			planTitle: 'Southshire Local Plan'
		}));
		ctx.service.db.examinationInfo.findUnique.mock.mockImplementation(async () => ({
			caseId: CASE_ID,
			soundUnsoundDate: null
		}));

		await ctx.handler(ctx.req, ctx.res, ctx.next);

		assert.equal((ctx.req.session as any).examinationReportReturnToManage, undefined);
	});
});

describe('Examination report removal', () => {
	for (const { method, action, body } of [
		{ method: 'GET', action: 'remove', body: {} },
		{ method: 'POST', action: 'delete-document', body: { returnToManage: 'true' } }
	]) {
		it(`loads saved reports for ${method} ${action}`, async (t) => {
			const service = createService();
			service.db.documentSet.findMany.mock.mockImplementation(async () => MOCK_DOCUMENT_SETS);
			const file = {
				id: 'examination/case-id/examination-report/report.pdf',
				fileName: 'report.pdf',
				mimeType: 'application/pdf',
				size: 100,
				storageProvider: 'blob' as const
			};
			t.mock.method(DocumentUtil, 'loadUploadedDocuments', async () => [file]);
			const loadTemporary = t.mock.method(DocumentUtil, 'loadTempUploadedDocuments', async () => []);
			const req = {
				method,
				url: `/examination/outcome/examination-report/${action}/${encodeURIComponent(file.id)}`,
				params: { reference: REFERENCE, section: 'outcome', question: 'examination-report', fileId: file.id },
				body,
				query: {},
				session: {}
			} as unknown as Request;
			const answers: Record<string, unknown> = {};

			await addUploadedDocumentDetailsToAnswers(service, { id: CASE_ID }, req, answers, 'examination');

			assert.deepEqual(req.session.fileUploader?.[`${REFERENCE}:examinationReport`]?.uploadedFiles, [file]);
			assert.equal(loadTemporary.mock.callCount(), 0);
			if (method === 'GET') {
				const res = { render: mock.fn(), status: mock.fn() } as unknown as Response;
				await buildRemoveDocumentConfirmMiddleware('examination')(req, res, mock.fn());
				assert.deepEqual((res.render as any).mock.calls[0].arguments, [
					'views/layouts/remove-uploaded-document',
					{
						caseReference: REFERENCE,
						fileName: file.fileName,
						formAction: `/case/${REFERENCE}/examination/outcome/examination-report/delete-document/${encodeURIComponent(file.id)}`,
						backLink: `/case/${REFERENCE}/examination/outcome/examination-report-manage`
					}
				]);
			}
		});
	}
});

describe('Gateway 3 document loading', () => {
	for (const { name, question, completionDate, check, temporary } of [
		{
			name: 'loads drafts in an editable uploader',
			question: 'gateway-3-document-1',
			completionDate: null,
			check: false,
			temporary: true
		},
		{
			name: 'loads saved files in an issued report View',
			question: 'gateway-3-document-1',
			completionDate: new Date('2026-10-01'),
			check: false,
			temporary: false
		},
		{
			name: 'keeps the next submission editable after an earlier report is issued',
			question: 'gateway-3-document-2',
			completionDate: new Date('2026-10-01'),
			check: false,
			temporary: true
		},
		{
			name: 'loads saved files on check answers before the report is issued',
			question: 'gateway-3-document-1',
			completionDate: null,
			check: true,
			temporary: false
		}
	]) {
		it(name, async (t) => {
			const service = createService();
			service.db.documentSet.findMany.mock.mockImplementation(async () => [
				...MOCK_DOCUMENT_SETS,
				{ id: '18', folderName: 'gateway-3-document-2' }
			]);
			const savedFile = {
				id: 'saved-file',
				fileName: 'issued.pdf',
				mimeType: 'application/pdf',
				size: 100,
				storageProvider: 'blob' as const
			};
			const draftFile = { ...savedFile, id: 'draft-file', fileName: 'draft.pdf' };
			t.mock.method(DocumentUtil, 'loadUploadedDocuments', async () => [savedFile]);
			t.mock.method(DocumentUtil, 'loadTempUploadedDocuments', async () => [draftFile]);
			const req = {
				params: { reference: REFERENCE, question },
				url: `/gateway-3-report/gateway-3-submission-1/${question}${check ? '/check' : ''}`,
				session: {}
			} as unknown as Request;
			const submissions = [{ id: 'submission-1', decision: '1', completionDate, gateway3InfoId: CASE_ID }];
			if (question.endsWith('-2')) {
				submissions.unshift({ id: 'submission-2', decision: '2', completionDate: null, gateway3InfoId: CASE_ID });
			}
			const answers: Record<string, any> = { submissions };

			await addUploadedDocumentDetailsToAnswers(service, { id: CASE_ID }, req, answers, 'gateway-3-report');

			const fieldName = question.replace('gateway-3-document-', 'gateway3Documents-');
			assert.deepEqual(answers[fieldName], temporary ? [draftFile] : [savedFile]);
			assert.deepEqual(req.session.fileUploader?.[`${REFERENCE}:${fieldName}`].uploadedFiles, answers[fieldName]);
		});
	}
});

describe('compileGateway3Data', () => {
	const gateway3Answers = { id: 'gateway-3-info-id', caseId: CASE_ID, examinationWebsite: 'https://example.com' };
	const documentSetIdsByPageGroup = [
		PROCEDURAL_DOCUMENTS_SET,
		CONSULTATION_DOCUMENTS_SET,
		PLAN_CONTENT_EVIDENCE_BACKGROUND_DOCUMENTS_SET
	];

	function createServiceWithDocuments(documents: unknown[]) {
		const service = createService();
		service.db.document.findMany.mock.mockImplementation(async () => documents);
		return service;
	}

	it('looks up only the submitted required and optional Gateway 3 documents for the case', async () => {
		const service = createServiceWithDocuments([]);

		await compileGateway3Data(service.db, gateway3Answers);

		assert.deepEqual(service.db.document.findMany.mock.calls[0].arguments[0], {
			where: {
				caseId: CASE_ID,
				isDeleted: false,
				isTemp: false,
				documentSetId: { in: documentSetIdsByPageGroup.flatMap((group) => Object.values(group)) }
			},
			include: { latestDocumentVersion: true }
		});
	});

	it('joins the file names for each document set into its answer field', async () => {
		const service = createServiceWithDocuments([
			{
				documentSetId: REQUIRED_DOCUMENT_SETS.proposedLocalPlan,
				name: 'plan-guid',
				latestDocumentVersion: { originalFilename: 'plan.pdf' }
			},
			{
				documentSetId: REQUIRED_DOCUMENT_SETS.proposedLocalPlan,
				name: 'appendix-guid',
				latestDocumentVersion: { originalFilename: 'plan-appendix.pdf' }
			},
			{
				documentSetId: OPTIONAL_DOCUMENT_SETS.environmentalReport,
				name: 'environmental-guid',
				latestDocumentVersion: { originalFilename: 'environmental-report.pdf' }
			}
		]);

		const compiledAnswers: Record<string, any> = await compileGateway3Data(service.db, gateway3Answers);

		assert.equal(compiledAnswers.planContentData.proposedLocalPlan, 'plan.pdf, plan-appendix.pdf');
		assert.equal(compiledAnswers.planContentData.mapOfPolicies, '');
		assert.equal(compiledAnswers.planContentData.environmentalReport, 'environmental-report.pdf');
		assert.equal(compiledAnswers.planContentData.otherDocuments, '');
	});

	it('uses the document name when there is no latest version', async () => {
		const service = createServiceWithDocuments([
			{ documentSetId: REQUIRED_DOCUMENT_SETS.statementOfSoundness, name: 'soundness.pdf', latestDocumentVersion: null }
		]);

		const compiledAnswers: Record<string, any> = await compileGateway3Data(service.db, gateway3Answers);

		assert.equal(compiledAnswers.proceduralData.statementOfSoundness, 'soundness.pdf');
	});

	it('keeps each document guid and file name so the files can be downloaded', async () => {
		const service = createServiceWithDocuments([
			{
				guid: 'plan-guid',
				documentSetId: REQUIRED_DOCUMENT_SETS.proposedLocalPlan,
				name: 'plan-guid',
				latestDocumentVersion: { originalFilename: 'plan.pdf' }
			},
			{
				guid: 'appendix-guid',
				documentSetId: REQUIRED_DOCUMENT_SETS.proposedLocalPlan,
				name: 'appendix-guid',
				latestDocumentVersion: { originalFilename: 'plan-appendix.pdf' }
			},
			{
				guid: 'environmental-guid',
				documentSetId: OPTIONAL_DOCUMENT_SETS.environmentalReport,
				name: 'environmental-guid',
				latestDocumentVersion: { originalFilename: 'environmental-report.pdf' }
			}
		]);

		const compiledAnswers: Record<string, any> = await compileGateway3Data(service.db, gateway3Answers);

		assert.deepEqual(compiledAnswers.documentFiles.proposedLocalPlan, [
			{ guid: 'plan-guid', fileName: 'plan.pdf' },
			{ guid: 'appendix-guid', fileName: 'plan-appendix.pdf' }
		]);
		assert.deepEqual(compiledAnswers.documentFiles.environmentalReport, [
			{ guid: 'environmental-guid', fileName: 'environmental-report.pdf' }
		]);
	});

	it('lists every required and optional document set in the document files, empty when nothing is added', async () => {
		const service = createServiceWithDocuments([]);

		const compiledAnswers: Record<string, any> = await compileGateway3Data(service.db, gateway3Answers);

		assert.deepEqual(Object.keys(compiledAnswers.documentFiles), [
			...Object.keys(PROCEDURAL_DOCUMENTS_SET),
			...Object.keys(CONSULTATION_DOCUMENTS_SET),
			...Object.keys(PLAN_CONTENT_EVIDENCE_BACKGROUND_DOCUMENTS_SET)
		]);
		assert.ok(
			Object.values(compiledAnswers.documentFiles).every((files) => Array.isArray(files) && files.length === 0)
		);
	});

	it('uses the document name as the file name when there is no latest version', async () => {
		const service = createServiceWithDocuments([
			{
				guid: 'soundness-guid',
				documentSetId: REQUIRED_DOCUMENT_SETS.statementOfSoundness,
				name: 'soundness.pdf',
				latestDocumentVersion: null
			}
		]);

		const compiledAnswers: Record<string, any> = await compileGateway3Data(service.db, gateway3Answers);

		assert.deepEqual(compiledAnswers.documentFiles.statementOfSoundness, [
			{ guid: 'soundness-guid', fileName: 'soundness.pdf' }
		]);
	});

	it('keeps the existing Gateway 3 answers', async () => {
		const service = createServiceWithDocuments([]);

		const compiledAnswers: Record<string, any> = await compileGateway3Data(service.db, gateway3Answers);

		assert.equal(compiledAnswers.id, gateway3Answers.id);
		assert.equal(compiledAnswers.caseId, CASE_ID);
		assert.equal(compiledAnswers.examinationWebsite, gateway3Answers.examinationWebsite);
	});
});

describe('getMissingRequiredDocuments', () => {
	const allRequiredDocumentsAdded = {
		proceduralData: {
			statementOfCompliance: 'statementOfCompliance.pdf',
			statementOfSoundness: 'statementOfSoundness.pdf',
			consultationProposedPlanSummary: 'consultationProposedPlanSummary.pdf'
		},
		consultationData: {
			consultationEngagementSummary: 'consultationEngagementSummary.pdf',
			scopingConsultationSummary: 'scopingConsultationSummary.pdf',
			consultationContentEvidenceSummary: 'consultationContentEvidenceSummary.pdf'
		},
		planContentData: {
			proposedLocalPlan: 'proposedLocalPlan.pdf',
			mapOfPolicies: 'mapOfPolicies.pdf',
			practicalArrangementsStatement: 'practicalArrangementsStatement.pdf'
		}
	};

	it('returns nothing when every required document has been added', () => {
		assert.deepEqual(getMissingRequiredDocuments(allRequiredDocumentsAdded as any), []);
	});

	it('returns each required document that has not been added, in display order', () => {
		const answers = {
			...allRequiredDocumentsAdded,
			planContentData: { ...allRequiredDocumentsAdded.planContentData, mapOfPolicies: '' },
			proceduralData: { ...allRequiredDocumentsAdded.proceduralData, statementOfCompliance: '' }
		};

		assert.deepEqual(getMissingRequiredDocuments(answers as any), ['mapOfPolicies', 'statementOfCompliance']);
	});

	it('ignores optional documents', () => {
		const answers = {
			...allRequiredDocumentsAdded,
			planContentData: { ...allRequiredDocumentsAdded.planContentData, otherDocuments: '' }
		};

		assert.deepEqual(getMissingRequiredDocuments(answers as any), []);
	});
});

describe('downloadDocument', () => {
	it('downloads a document to a response object', async () => {
		const service = createService();
		const mockDownload = mock.method(DocumentUtil, 'downloadDocumentToResponse', async () => {});
		const req = {
			params: {
				documentNameOrGuid: 'some-document'
			}
		};
		const res = {};
		await downloadDocument(service)(req as unknown as Request, res as Response);
		assert.deepEqual(mockDownload.mock.calls[0].arguments, [
			service,
			{ documentName: 'some-document', documentGuid: 'some-document' }, // Would be good to refactor this so only one gets sent
			res,
			{ includeDeleted: true }
		]);
	});
	it('rejects when the documentNameOrGuid is not found in the request', async () => {
		const service = createService();
		mock.method(DocumentUtil, 'downloadDocumentToResponse', async () => {});
		const req = {
			params: {}
		};
		const res = {};
		assert.rejects(async () => {
			await downloadDocument(service)(req as unknown as Request, res as Response);
		}, /Missing a documentNameOrGuid from the download-case-document endpoint/);
	});
});

describe('fileUploaderCaseSessionKeyForField', () => {
	it('scopes uploaded files to the case reference', () => {
		const firstCase = { params: { reference: 'PLAN-111111' } } as unknown as Request;
		const secondCase = { params: { reference: 'PLAN-222222' } } as unknown as Request;

		assert.equal(fileUploaderCaseSessionKeyForField(firstCase, 'gateway2Report'), 'PLAN-111111:gateway2Report');
		assert.equal(fileUploaderCaseSessionKeyForField(secondCase, 'gateway2Report'), 'PLAN-222222:gateway2Report');
	});
});

describe('redirectToFileUploaderQuestion', () => {
	const request = (body: Record<string, unknown> = {}) =>
		({
			baseUrl: `/case/${REFERENCE}`,
			url: '/examination/outcome/examination-report/delete-document/file-1',
			params: {
				section: 'outcome',
				question: 'examination-report',
				fileId: 'file-1'
			},
			body
		}) as unknown as Request;

	it('stays on the uploader when removing a file from the upload question', () => {
		assert.equal(
			redirectToFileUploaderQuestion(request()),
			`/case/${REFERENCE}/examination/outcome/examination-report`
		);
	});

	it('returns to Manage after confirming removal from the Manage page', () => {
		assert.equal(
			redirectToFileUploaderQuestion(request({ returnToManage: 'true' })),
			`/case/${REFERENCE}/examination/outcome/examination-report-manage`
		);
	});

	it('preserves the check-page return after uploading or removing a report', () => {
		for (const fileId of [undefined, 'file-1']) {
			const req = request();
			req.params.fileId = fileId;
			req.query = { returnTo: 'check' };

			assert.equal(
				redirectToFileUploaderQuestion(req),
				`/case/${REFERENCE}/examination/outcome/examination-report?returnTo=check`
			);
		}
	});

	it('returns to the Gateway 2 report manage page after confirming removal', () => {
		const req = request({ returnToManage: 'true' });

		req.params.section = 'report';
		req.params.question = COMMON_CONSTS.GATEWAY_2_REPORT_QUESTION;

		assert.equal(
			redirectToFileUploaderQuestion(req),
			`/case/${REFERENCE}/${COMMON_CONSTS.GATEWAY_2_JOURNEY_ID}/report/${questions.gateway2ReportManage.url}`
		);
	});
});

describe('redirectToChecks', () => {
	for (const uploadedFiles of [[], [{ id: 'report-1' }]]) {
		it(`preserves the check-page return when continuing with ${uploadedFiles.length} reports`, () => {
			const req = {
				params: { reference: REFERENCE, section: 'outcome', question: 'examination-report' },
				url: '/examination/outcome/examination-report/upload-documents/submit?returnTo=check',
				query: { returnTo: 'check' },
				session: { fileUploader: { examinationReport: { uploadedFiles } } }
			} as unknown as Request;

			assert.equal(
				redirectToChecks(req, 'examination', { fieldName: 'examinationReport' } as any),
				`/case/${REFERENCE}/examination/outcome/examination-report${uploadedFiles.length ? '/check' : ''}?returnTo=check`
			);
		});
	}
});

describe('issueExaminationReport', () => {
	it('issues the first report when its issue date was entered before uploading', async () => {
		const service = createService();
		service.db.examinationInfo.findUnique.mock.mockImplementation(async () => ({
			soundUnsoundDate: new Date('2026-10-19T12:00:00.000Z')
		}));
		const req = {
			params: { reference: REFERENCE },
			query: {},
			session: { authEnabled: false }
		} as unknown as Request;
		const redirect = mock.fn();

		await issueExaminationReport(service, 'examination')(req, { redirect } as unknown as Response, mock.fn());

		assert.equal(redirect.mock.calls[0].arguments[0], `/case/${REFERENCE}/examination`);
		assert.equal(service.db.examinationInfo.upsert.mock.callCount(), 1);
		assert.equal(
			service.db.examinationInfo.upsert.mock.calls[0].arguments[0].update.status,
			EXAMINATION_STATUS_ID.REPORT_ISSUED
		);
		assert.equal(service.db.examinationInfo.upsert.mock.calls[0].arguments[0].update.soundUnsoundDate, undefined);
		assert.equal(req.session.alerts[0].text, 'Final report and supporting documents saved and notification sent');
		assert.equal(
			service.db.case.update.mock.calls[0].arguments[0].data.caseHistories.create[0].event,
			'Examination report issued on 19 October 2026'
		);
	});

	it('finishes the initial report journey after its date is changed', async () => {
		const service = createService();
		service.db.examinationInfo.findUnique.mock.mockImplementation(async () => ({
			soundUnsoundDate: new Date('2026-10-19')
		}));
		const req = {
			params: { reference: REFERENCE },
			query: { returnTo: 'check' },
			session: { authEnabled: false }
		} as unknown as Request;
		const redirect = mock.fn();

		await issueExaminationReport(service, 'examination')(req, { redirect } as unknown as Response, mock.fn());

		assert.equal(redirect.mock.calls[0].arguments[0], `/case/${REFERENCE}/examination`);
		assert.equal(
			service.db.examinationInfo.upsert.mock.calls[0].arguments[0].update.status,
			EXAMINATION_STATUS_ID.REPORT_ISSUED
		);
		const expectedMessage = {
			type: 'success',
			text: 'Final report and supporting documents saved and notification sent',
			html: undefined
		};
		assert.deepEqual(req.session.alerts[0], expectedMessage);
	});

	it('refreshes the report date on resubmission when no manual date edit exists', async () => {
		const service = createService();
		const beforeConfirm = new Date();
		service.db.examinationInfo.findUnique.mock.mockImplementation(async () => ({
			soundUnsoundDate: new Date('2026-01-01T12:00:00.000Z')
		}));
		const req = {
			params: { reference: REFERENCE },
			query: { returnTo: 'check' },
			session: { authEnabled: false, examinationReportReturnToManage: true }
		} as unknown as Request;
		const redirect = mock.fn();
		const res = { redirect } as unknown as Response;

		await issueExaminationReport(service, 'examination')(req, res, mock.fn());

		assert.equal(
			redirect.mock.calls[0].arguments[0],
			`/case/${REFERENCE}/examination/outcome/examination-report-manage`
		);
		const savedDate = service.db.examinationInfo.upsert.mock.calls[0].arguments[0].update.soundUnsoundDate;
		assert.ok(savedDate instanceof Date);
		assert.ok(savedDate.getTime() >= beforeConfirm.getTime());
		assert.equal(
			service.db.examinationInfo.upsert.mock.calls[0].arguments[0].update.status,
			EXAMINATION_STATUS_ID.REPORT_ISSUED
		);
		assert.equal((req.session as any).examinationReportReturnToManage, undefined);
	});

	it('preserves a manually entered date on resubmission', async () => {
		const service = createService();
		const manuallyEnteredDate = new Date('2026-01-01T12:00:00.000Z');
		service.db.examinationInfo.findUnique.mock.mockImplementation(async () => ({
			soundUnsoundDate: manuallyEnteredDate
		}));
		service.db.caseHistory.findFirst.mock.mockImplementation(async () => ({ id: 'manual-date-history' }));
		const req = {
			params: { reference: REFERENCE },
			query: { returnTo: 'check' },
			session: { authEnabled: false, examinationReportReturnToManage: true }
		} as unknown as Request;
		const redirect = mock.fn();
		const res = { redirect } as unknown as Response;

		await issueExaminationReport(service, 'examination')(req, res, mock.fn());

		assert.equal(service.db.examinationInfo.upsert.mock.callCount(), 1);
		assert.deepEqual(service.db.examinationInfo.upsert.mock.calls[0].arguments[0].update, {
			status: EXAMINATION_STATUS_ID.REPORT_ISSUED
		});
		assert.equal(
			redirect.mock.calls[0].arguments[0],
			`/case/${REFERENCE}/examination/outcome/examination-report-manage`
		);
	});
});

describe('confirmExaminationInspectorAppointment', () => {
	const templateIds = {
		appointedInspector: 'appointed-inspector-template',
		appointedInspectorLpa: 'appointed-inspector-lpa-template'
	};

	it('sends the LPA and newly appointed inspector notifications only on confirmation', async () => {
		process.env.GOV_NOTIFY_DISABLED = 'false';
		process.env.PORTAL_URL = 'https://portal.example.com';
		process.env.GOV_NOTIFY_API_KEY = 'test-key';
		process.env.GOV_NOTIFY_WEBHOOK_TOKEN = 'test-token';
		process.env.GOV_NOTIFY_APPOINTED_INSPECTOR_TEMPLATE_ID = templateIds.appointedInspector;
		process.env.GOV_NOTIFY_APPOINTED_INSPECTOR_LPA_TEMPLATE_ID = templateIds.appointedInspectorLpa;
		resetGovNotifyConfig();

		try {
			const service = createService();
			const sendEmail = mock.fn(async () => ({}));
			const examinationInfo = {
				examiningInspector1: 'inspector-1',
				examiningInspector2: 'inspector-2',
				examiningInspector3: null
			};
			service.notifyClient = { sendEmail };
			service.localPlansTeamEmail = 'team@example.com';
			service.db.case.findUnique.mock.mockImplementation(async () => ({
				id: CASE_ID,
				examinationInfo,
				lpas: [{ lpaName: 'Test Council' }],
				planType: 'local-plan',
				contacts: [{ email: 'lpa@example.com' }]
			}));
			service.db.examinationInfo.findUnique.mock.mockImplementation(async () => examinationInfo);
			const entraClient = {
				getUserName: mock.fn(async (id: string) => ({
					givenName: id === 'inspector-1' ? 'Jane' : 'Alex',
					surname: id === 'inspector-1' ? 'Smith' : 'Jones'
				})),
				getUserEmailFromId: mock.fn(async (id: string) => `${id}@example.com`)
			};
			service.getEntraClient.mock.mockImplementation(() => entraClient);
			const req = {
				params: { reference: REFERENCE },
				session: {
					pendingExaminationInspectorNotification: { inspectorIds: ['inspector-2', 'removed-inspector'] }
				}
			} as unknown as Request;
			const redirect = mock.fn();
			const res = { redirect } as unknown as Response;

			await confirmExaminationInspectorAppointment(service, 'examination')(req, res, mock.fn());

			assert.deepEqual(
				sendEmail.mock.calls.map(({ arguments: args }) => args.slice(0, 2)),
				[
					[templateIds.appointedInspectorLpa, 'lpa@example.com'],
					[templateIds.appointedInspector, 'inspector-2@example.com']
				]
			);
			assert.equal((req.session as any).pendingExaminationInspectorNotification, undefined);
			assert.equal(redirect.mock.calls[0].arguments[0], `/case/${REFERENCE}/examination`);

			await confirmExaminationInspectorAppointment(service, 'examination')(req, res, mock.fn());
			assert.equal(sendEmail.mock.callCount(), 2);
		} finally {
			process.env.GOV_NOTIFY_DISABLED = 'true';
			delete process.env.PORTAL_URL;
			delete process.env.GOV_NOTIFY_API_KEY;
			delete process.env.GOV_NOTIFY_WEBHOOK_TOKEN;
			delete process.env.GOV_NOTIFY_APPOINTED_INSPECTOR_TEMPLATE_ID;
			delete process.env.GOV_NOTIFY_APPOINTED_INSPECTOR_LPA_TEMPLATE_ID;
			resetGovNotifyConfig();
		}
	});
});

describe('buildCheckReportMiddleware', () => {
	const service = createService();
	const caseId = 'some-case-id';
	const caseReference = 'some-case-reference';
	const journeyId = 'some-journey-id';
	service.db.case.findUnique.mock.mockImplementation(async () => ({
		caseId: caseId
	}));
	const dateCreated = new Date(2026, 0, 1);
	it('can handle signed-sla for gateway 1 with an sla that has not been submitted yet', async () => {
		const res = {
			render: mock.fn(() => {})
		};
		const req = {
			session: {
				fileUploader: {
					[`${caseReference}:signedSla`]: {
						uploadedFiles: [
							{
								fileName: 'someFile.txt',
								dateCreated: new Date(2025, 0, 1),
								metadata: {
									documentGuid: 'someDocumentGuid'
								}
							}
						]
					}
				}
			},
			params: {
				reference: caseReference,
				planReference: caseReference,
				question: 'signed-sla',
				section: 'gateway-1'
			},
			originalUrl: 'url-to-redirect-do/some-postfix'
		};
		service.db.gateway1Info.findUnique.mock.mockImplementation(async () => ({
			slaSentDate: null,
			slaReceivedDate: dateCreated
		}));
		await buildCheckReportMiddleware(service, journeyId)(req as unknown as Request, res as unknown as Response);
		const expected_call_args = [
			'views/layouts/submit-documents-check-your-answers',
			{
				answersToReview: [
					{
						name: 'Date uploaded',
						url: '/case/some-case-reference/some-journey-id/gateway-1/sla-received-date',
						value: '1 January 2026'
					},
					{
						name: 'Signed SLA document 1',
						url: '/case/some-case-reference/some-journey-id/gateway-1/signed-sla',
						value:
							'<a class="govuk-link" href="/case/some-case-reference/download-case-document/someDocumentGuid">someFile.txt</a>'
					}
				],
				backLink: 'url-to-redirect-do',
				caseReference: 'some-case-reference',
				journeyId: 'some-journey-id',
				notificationTextLPA: undefined,
				notificationPreviewTemplate: 'signed-sla',
				question: 'signed-sla',
				section: 'gateway-1',
				submitButtonText: 'Confirm and issue notification',
				titleHeading: 'Check signed SLA and issue notification'
			}
		];
		assert.deepEqual(res.render.mock.calls[0].arguments, expected_call_args);
	});
	it('can handle signed-sla for gateway 1 with sla that has already been submitted', async () => {
		const res = {
			render: mock.fn(() => {})
		};
		const req = {
			session: {
				fileUploader: {
					[`${caseReference}:signedSla`]: {
						uploadedFiles: [
							{
								fileName: 'someFile.txt',
								dateCreated: new Date(2025, 0, 1),
								metadata: {
									documentGuid: 'someDocumentGuid'
								}
							}
						]
					}
				}
			},
			params: {
				reference: caseReference,
				planReference: caseReference,
				question: 'signed-sla',
				section: 'gateway-1'
			},
			originalUrl: 'url-to-redirect-do/some-postfix'
		};
		service.db.gateway1Info.findUnique.mock.mockImplementation(async () => ({
			slaSentDate: new Date(),
			slaReceivedDate: dateCreated
		}));
		await buildCheckReportMiddleware(service, journeyId)(req as unknown as Request, res as unknown as Response);
		const expected_call_args = [
			'views/layouts/submit-documents-check-your-answers',
			{
				answersToReview: [
					{
						name: 'Date uploaded',
						url: '/case/some-case-reference/some-journey-id/gateway-1/sla-received-date',
						value: '1 January 2026'
					},
					{
						name: 'Signed SLA document 1',
						url: '/case/some-case-reference/some-journey-id/gateway-1/signed-sla',
						value:
							'<a class="govuk-link" href="/case/some-case-reference/download-case-document/someDocumentGuid">someFile.txt</a>'
					}
				],
				backLink: 'url-to-redirect-do',
				caseReference: 'some-case-reference',
				journeyId: 'some-journey-id',
				notificationPreviewTemplate: 'signed-sla-complete',
				notificationTextLPA: undefined,
				question: 'signed-sla',
				section: 'gateway-1',
				submitButtonText: 'Confirm and issue notification',
				titleHeading: 'Check signed SLA and issue notification'
			}
		];
		assert.deepEqual(res.render.mock.calls[0].arguments, expected_call_args);
	});
	it('can handle gateway-2-report for gateway 2 with a report that has not been submitted yet', async () => {
		const res = {
			render: mock.fn(() => {})
		};
		const req = {
			session: {
				fileUploader: {
					[`${caseReference}:gateway2Report`]: {
						uploadedFiles: [
							{
								fileName: 'someFile.txt',
								dateCreated: dateCreated,
								metadata: {
									documentGuid: 'someDocumentGuid'
								}
							}
						]
					}
				}
			},
			params: {
				reference: caseReference,
				planReference: caseReference,
				question: 'gateway-2-report',
				section: 'gateway-2'
			},
			originalUrl: 'url-to-redirect-do/some-postfix'
		};
		service.db.gateway2Info.findUnique.mock.mockImplementation(async () => ({
			reportIssuedDate: null
		}));
		await buildCheckReportMiddleware(service, journeyId)(req as unknown as Request, res as unknown as Response);
		const expected_call_args = [
			'views/layouts/submit-documents-check-your-answers',
			{
				answersToReview: [
					{
						name: 'Gateway 2 report',
						url: '/case/some-case-reference/some-journey-id/gateway-2/gateway-2-report',
						value:
							'<a class="govuk-link" href="/case/some-case-reference/download-case-document/someDocumentGuid">someFile.txt</a>'
					},
					{
						name: 'Date uploaded',
						url: undefined,
						value: '1 January 2026'
					}
				],
				backLink: 'url-to-redirect-do',
				caseReference: 'some-case-reference',
				journeyId: 'some-journey-id',
				notificationPreviewTemplate: 'gateway-2-report',
				notificationTextLPA: "We'll send a notification to the LPA to tell them that the report is available",
				question: 'gateway-2-report',
				section: 'gateway-2',
				submitButtonText: 'Issue report',
				titleHeading: 'Check Gateway 2 report details and issue notification'
			}
		];
		assert.deepEqual(res.render.mock.calls[0].arguments, expected_call_args);
	});
	it('can handle gateway-2-report for gateway 2 with a report that has already been submitted', async () => {
		const res = {
			render: mock.fn(() => {})
		};
		const req = {
			session: {
				fileUploader: {
					[`${caseReference}:gateway2Report`]: {
						uploadedFiles: [
							{
								fileName: 'someFile.txt',
								dateCreated: dateCreated,
								metadata: {
									documentGuid: 'someDocumentGuid'
								}
							}
						]
					}
				}
			},
			params: {
				reference: caseReference,
				planReference: caseReference,
				question: 'gateway-2-report',
				section: 'gateway-2'
			},
			originalUrl: 'url-to-redirect-do/some-postfix'
		};
		service.db.gateway2Info.findUnique.mock.mockImplementation(async () => ({
			reportIssuedDate: new Date()
		}));
		await buildCheckReportMiddleware(service, journeyId)(req as unknown as Request, res as unknown as Response);
		const expected_call_args = [
			'views/layouts/submit-documents-check-your-answers',
			{
				answersToReview: [
					{
						name: 'Gateway 2 report',
						url: '/case/some-case-reference/some-journey-id/gateway-2/gateway-2-report',
						value:
							'<a class="govuk-link" href="/case/some-case-reference/download-case-document/someDocumentGuid">someFile.txt</a>'
					},
					{
						name: 'Date uploaded',
						url: undefined,
						value: '1 January 2026'
					}
				],
				backLink: 'url-to-redirect-do',
				caseReference: 'some-case-reference',
				journeyId: 'some-journey-id',
				notificationPreviewTemplate: 'gateway-2-report-complete',
				notificationTextLPA: "We'll send a notification to the LPA to tell them that the report is available",
				question: 'gateway-2-report',
				section: 'gateway-2',
				submitButtonText: 'Issue report',
				titleHeading: 'Check Gateway 2 report details and issue notification'
			}
		];
		assert.deepEqual(res.render.mock.calls[0].arguments, expected_call_args);
	});
	it('renders an examining inspector appointment confirmation page', async () => {
		const res = { render: mock.fn(() => {}) };
		const appointmentDate = new Date('2026-11-20T00:00:00.000Z');
		service.db.examinationInfo.findUnique.mock.mockImplementation(async () => ({
			examiningInspector1: 'inspector-1',
			examiningInspector2: 'inspector-2',
			examiningInspector3: null,
			examiningInspectorAppointmentDate: appointmentDate
		}));
		service.getEntraClient.mock.mockImplementation(() => ({
			getUserDisplayName: mock.fn(async (id: string) => (id === 'inspector-1' ? 'Jane Smith' : 'Alex Jones'))
		}));
		const req = {
			session: {},
			params: {
				reference: caseReference,
				question: questions.examiningInspectorAppointmentDate.url,
				section: 'inspectors'
			},
			originalUrl: `/case/${caseReference}/${journeyId}/inspectors/${questions.examiningInspectorAppointmentDate.url}/check`
		} as unknown as Request;

		await buildCheckReportMiddleware(service, journeyId)(req, res as unknown as Response);

		assert.deepEqual(res.render.mock.calls[0].arguments, [
			'views/layouts/submit-documents-check-your-answers',
			{
				titleHeading: 'Confirm and send notification',
				answersToReview: [
					{
						name: 'Examining Inspector 1',
						value: 'Jane Smith',
						url: `/case/${caseReference}/${journeyId}/inspectors/${questions.examiningInspector1.url}?returnTo=check`
					},
					{
						name: 'Examining Inspector 2',
						value: 'Alex Jones',
						url: `/case/${caseReference}/${journeyId}/inspectors/${questions.examiningInspector2.url}?returnTo=check`
					},
					{
						name: questions.examiningInspectorAppointmentDate.title,
						value: '20 November 2026',
						url: `/case/${caseReference}/${journeyId}/inspectors/${questions.examiningInspectorAppointmentDate.url}?returnTo=check`
					}
				],
				caseReference,
				journeyId,
				section: 'inspectors',
				question: questions.examiningInspectorAppointmentDate.url,
				backLink: `/case/${caseReference}/${journeyId}/inspectors/${questions.examiningInspectorAppointmentDate.url}`,
				submitButtonText: 'Confirm and send',
				notificationTextLPA: 'A notification will be sent to the examining inspectors and the planning authority.'
			}
		]);
	});
	it('rejects when there is an unexpected question', async () => {
		const res = {
			render: mock.fn(() => {})
		};
		const req = {
			session: {},
			params: {
				reference: caseReference,
				planReference: caseReference,
				question: 'some-brand-new-question',
				section: 'some-new-section'
			},
			originalUrl: 'url-to-redirect-do/some-postfix'
		};
		assert.rejects(async () => {
			await buildCheckReportMiddleware(service, journeyId)(req as unknown as Request, res as unknown as Response);
		}, /Could not find question config for question url/);
	});
});

describe('preprocessQuestionProperties', () => {
	const caseReference = 'some-case-reference';
	const journeyId = 'gateway-3';
	const reviewDocumentsHref = `/case/${caseReference}/gateway-3/gateway-3-submission-1/gateway-3-review-documents-1`;

	const createDocumentsCheckQuestion = (submissionId = 1) =>
		new CustomDocumentsQuestion({
			title: 'Documents',
			question: 'Gateway 3 Documents',
			fieldName: `gateway3DocumentSubmission-${submissionId}`,
			url: `gateway-3-review-documents-${submissionId}`
		});

	const assertDocumentsCheckQuestionPrepared = (
		documentsCheckQuestion: any,
		expectedActionText: string,
		expectedVisible: boolean
	) => {
		assert.deepEqual(documentsCheckQuestion.actionLink, { href: reviewDocumentsHref, text: expectedActionText });
		assert.equal(documentsCheckQuestion.changeActionText, 'Review');
		assert.equal(documentsCheckQuestion.config.actionButtonVisibleInSummary, expectedVisible);
	};

	it('removes the completed workshop document link for an incomplete Gateway 2 case', async () => {
		const service = createService();
		service.db.case.findUnique.mock.mockImplementation(async () => ({
			gateway2Info: {
				workshopDocumentUploadedDate: null
			}
		}));
		const req = {
			session: {},
			params: { reference: 'PLAN-222222' }
		};
		const res = {
			locals: {
				journeyResponse: { answers: { workshops: [] } }
			}
		};
		const questions: Record<string, any> = {
			gateway2WorkshopDocuments: {
				actionLink: {
					href: '/case/PLAN-111111/gateway-2/workshop/gateway-2-workshop-documents/check',
					text: 'View'
				}
			}
		};
		const next = mock.fn();

		await preprocessQuestionProperties(service, 'gateway-2', questions)(
			req as unknown as Request,
			res as unknown as Response,
			next
		);

		assert.equal(questions.gateway2WorkshopDocuments.actionLink, undefined);
		assert.equal(next.mock.callCount(), 1);
	});

	it('hides Review and the document count when documents have been uploaded but not submitted', async () => {
		const service = createService();
		const gateway3Info = {
			submissions: [
				{
					id: 'someId',
					decision: undefined,
					completionDate: undefined,
					submittedDate: null,
					gateway3InfoId: undefined
				}
			]
		};
		service.db.case.findUnique.mock.mockImplementation(async () => ({ gateway3Info }));
		const res = {
			render: mock.fn(() => {}),
			locals: {
				journeyResponse: {
					// The Gateway 3 tab builds its answers from the Gateway 3 record, so they include its submissions
					answers: {
						...gateway3Info,
						proposedLocalPlan: 'plan.pdf',
						documentFiles: { proposedLocalPlan: [{ guid: 'plan-guid', fileName: 'plan.pdf' }] }
					}
				}
			}
		};
		const req = {
			session: {},
			params: {
				reference: caseReference,
				planReference: caseReference,
				question: 'some-brand-new-question',
				section: 'some-new-section'
			},
			originalUrl: 'url-to-redirect-do/some-postfix'
		};
		const questions: Record<string, any> = {
			'gateway3Decision-1': {
				formatSummaryValue: 'aValueThatShouldBeOverridden'
			},
			'gateway3Documents-1': {
				config: {}
			},
			'gateway3DocumentsCheck-1': createDocumentsCheckQuestion()
		};

		const expectedModifiedQuestions: Record<string, any> = {
			'gateway3Documents-1': {
				changeActionText: 'View',
				editable: true,
				config: {
					actionButtonVisibleInSummary: false
				}
			}
		};

		const myNextFunction = mock.fn(() => {});
		const handler = preprocessQuestionProperties(service, journeyId, questions);
		await handler(req as unknown as Request, res as unknown as Response, myNextFunction);
		assert.equal(myNextFunction.mock.callCount(), 1);
		const actualDecisionQuestion = questions['gateway3Decision-1'];
		const actualDocumentsCheckQuestion = questions['gateway3DocumentsCheck-1'];
		delete questions['gateway3Decision-1'];
		delete questions['gateway3DocumentsCheck-1'];
		assert.deepEqual(questions, expectedModifiedQuestions);
		assert.equal(typeof actualDecisionQuestion.formatSummaryValue, 'function');
		assertDocumentsCheckQuestionPrepared(actualDocumentsCheckQuestion, '', false);
		const [documentsRow] = actualDocumentsCheckQuestion.formatAnswerForSummary('gateway-3-submission-1', {
			response: res.locals.journeyResponse
		});
		assert.equal(documentsRow.value, '0 document(s)');
		assert.equal(documentsRow.action, undefined);
	});

	it('prepares submission 1 as not started when there are no submission rows yet', async () => {
		const service = createService();
		service.db.case.findUnique.mock.mockImplementation(async () => ({
			gateway3Info: { actualDate: null, submissions: [] }
		}));
		const res = { locals: { journeyResponse: { answers: {} } } };
		const req = { session: {}, params: { reference: caseReference } };
		const questions: Record<string, any> = {
			'gateway3Decision-1': {},
			'gateway3Documents-1': { config: {} },
			'gateway3DocumentsCheck-1': createDocumentsCheckQuestion()
		};

		const next = mock.fn(() => {});
		await preprocessQuestionProperties(service, journeyId, questions)(
			req as unknown as Request,
			res as unknown as Response,
			next
		);

		assert.equal(next.mock.callCount(), 1);
		assert.deepEqual(questions['gateway3Decision-1'].actionLink, {
			href: `/case/${caseReference}/gateway-3-report/gateway-3-submission-1/gateway-3-decision-1`,
			text: 'Add'
		});
		assert.equal(questions['gateway3Decision-1'].formatSummaryValue(), 'Not started');
		assert.equal(questions['gateway3Documents-1'].editable, true);
		assert.equal(questions['gateway3DocumentsCheck-1'].config.actionButtonVisibleInSummary, false);
	});

	it('can preprocess gateway3 when the documents have submitted', async () => {
		const service = createService();
		const gateway3Info = {
			submissions: [
				{
					id: 'someId',
					decision: '1',
					completionDate: new Date(2026, 0, 1),
					submittedDate: new Date(2025, 11, 1),
					gateway3InfoId: undefined
				}
			]
		};
		service.db.case.findUnique.mock.mockImplementation(async () => ({ gateway3Info }));
		const res = {
			render: mock.fn(() => {}),
			locals: {
				journeyResponse: {
					answers: {
						...gateway3Info,
						proposedLocalPlan: 'plan.pdf',
						documentFiles: { proposedLocalPlan: [{ guid: 'plan-guid', fileName: 'plan.pdf' }] }
					}
				}
			}
		};
		const req = {
			session: {},
			params: {
				reference: caseReference,
				planReference: caseReference,
				question: 'some-brand-new-question',
				section: 'some-new-section'
			},
			originalUrl: 'url-to-redirect-do/some-postfix'
		};
		const questions: Record<string, any> = {
			'gateway3Decision-1': {
				formatSummaryValue: 'aValueThatShouldBeOverridden'
			},
			'gateway3Documents-1': {
				config: {}
			},
			'gateway3DocumentsCheck-1': createDocumentsCheckQuestion()
		};
		const expectedModifiedQuestions: Record<string, any> = {
			'gateway3Documents-1': {
				changeActionText: 'View',
				editable: false,
				config: {
					actionButtonVisibleInSummary: true
				}
			}
		};

		const myNextFunction = mock.fn(() => {});
		const handler = preprocessQuestionProperties(service, journeyId, questions);
		await handler(req as unknown as Request, res as unknown as Response, myNextFunction);
		assert.equal(myNextFunction.mock.callCount(), 1);
		const actualDecisionQuestion = questions['gateway3Decision-1'];
		const actualDocumentsCheckQuestion = questions['gateway3DocumentsCheck-1'];
		delete questions['gateway3Decision-1'];
		delete questions['gateway3DocumentsCheck-1'];
		assert.deepEqual(questions, expectedModifiedQuestions);
		assert.equal(typeof actualDecisionQuestion.formatSummaryValue, 'function');
		assertDocumentsCheckQuestionPrepared(actualDocumentsCheckQuestion, 'Review', true);
		assert.deepEqual(actualDecisionQuestion.actionLink, {
			href: `/case/some-case-reference/gateway-3-report/gateway-3-submission-1/gateway-3-document-1/check`,
			text: 'View'
		});
	});

	it('uses the initial receipt date without revealing an unsubmitted resubmission', async () => {
		for (const submittedDate of [null, new Date(2026, 0, 2)]) {
			const service = createService();
			const gateway3Info = {
				actualDate: new Date(2025, 11, 1),
				submissions: [
					{ decision: '2', completionDate: new Date(2026, 0, 1), submittedDate: null },
					{ decision: null, completionDate: null, submittedDate }
				]
			};
			service.db.case.findUnique.mock.mockImplementation(async () => ({ gateway3Info }));
			const questions: Record<string, any> = {};
			for (const submissionId of [1, 2]) {
				questions[`gateway3DocumentsCheck-${submissionId}`] = createDocumentsCheckQuestion(submissionId);
				questions[`gateway3Documents-${submissionId}`] = { config: {} };
				questions[`gateway3Decision-${submissionId}`] = {};
			}
			const res = {
				locals: {
					journeyResponse: {
						answers: {
							...gateway3Info,
							proposedLocalPlan: 'plan.pdf',
							documentFiles: { proposedLocalPlan: [{ guid: 'plan-guid', fileName: 'plan.pdf' }] },
							resubmissionDocumentFiles: { 2: [{ guid: 'guid', fileName: 'new.pdf' }] }
						}
					}
				}
			};

			await preprocessQuestionProperties(service, journeyId, questions)(
				{ params: { reference: caseReference } } as Request,
				res as unknown as Response,
				mock.fn()
			);

			assert.equal(questions['gateway3DocumentsCheck-1'].config.actionButtonVisibleInSummary, true);
			assert.equal(questions['gateway3DocumentsCheck-2'].config.actionButtonVisibleInSummary, !!submittedDate);
			const countFor = (submissionId: number) =>
				questions[`gateway3DocumentsCheck-${submissionId}`].formatAnswerForSummary(
					`gateway-3-submission-${submissionId}`,
					{ response: res.locals.journeyResponse }
				)[0].value;
			assert.equal(countFor(1), '1 document(s)');
			// The resubmission documents are only counted once the LPA has submitted the resubmission
			assert.equal(countFor(2), submittedDate ? '1 document(s)' : '0 document(s)');
		}
	});
});

describe('issueGateway3Document', () => {
	const caseReference = 'some-case-reference';
	it('sets the examination status to ready to start when issuing a proceed to examination decision', async () => {
		const service = createService();
		service.db.gateway3Info.findUnique.mock.mockImplementation(async () => ({
			completionDate: undefined,
			submissions: [
				{
					id: 'someId',
					decision: GATEWAY_3_DECISION_ID.PROCEED_TO_EXAMINATION,
					completionDate: undefined,
					gateway3InfoId: undefined
				}
			]
		}));
		const handler = issueGateway3Document(service);
		const res = {
			redirect: mock.fn(() => {})
		};
		const req = {
			session: {},
			params: {
				reference: caseReference,
				planReference: caseReference,
				question: 'some-brand-new-question',
				section: 'some-new-section'
			},
			originalUrl: 'url-to-redirect-do/some-postfix'
		};
		await handler(req as unknown as Request, res as unknown as Response);
		assert.equal(service.db.$transaction.mock.callCount(), 1);
		assert.equal(service.db.gateway3Info.upsert.mock.callCount(), 1);
		assert.equal(service.db.examinationInfo.updateMany.mock.callCount(), 1);
		assert.equal(service.db.case.update.mock.callCount(), 1);
		assert.deepEqual(service.db.examinationInfo.updateMany.mock.calls[0].arguments[0], {
			where: {
				caseId: CASE_ID,
				status: EXAMINATION_STATUS_ID.CANNOT_START_YET
			},
			data: {
				status: EXAMINATION_STATUS_ID.READY_TO_START
			}
		});
	});
	it('does not change the examination status when issuing a resubmission required decision', async () => {
		const service = createService();
		service.db.gateway3Info.findUnique.mock.mockImplementation(async () => ({
			submissions: [
				{
					id: 'someId',
					decision: GATEWAY_3_DECISION_ID.RESUBMISSION_REQUIRED,
					completionDate: undefined,
					gateway3InfoId: undefined
				}
			]
		}));
		const handler = issueGateway3Document(service);
		const res = {
			redirect: mock.fn(() => {})
		};
		const req = {
			session: {},
			params: {
				reference: caseReference,
				planReference: caseReference,
				question: 'some-brand-new-question',
				section: 'some-new-section'
			},
			originalUrl: 'url-to-redirect-do/some-postfix'
		};
		await handler(req as unknown as Request, res as unknown as Response);
		assert.equal(service.db.$transaction.mock.callCount(), 1);
		assert.equal(service.db.gateway3Info.upsert.mock.callCount(), 1);
		assert.equal(service.db.examinationInfo.updateMany.mock.callCount(), 0);
		assert.equal(service.db.case.update.mock.callCount(), 1);
	});
	it('fails the issue transaction when no examination record can be made ready', async () => {
		const service = createService();
		service.db.gateway3Info.findUnique.mock.mockImplementation(async () => ({
			submissions: [
				{
					id: 'someId',
					decision: GATEWAY_3_DECISION_ID.PROCEED_TO_EXAMINATION,
					completionDate: undefined,
					gateway3InfoId: undefined
				}
			]
		}));
		service.db.examinationInfo.updateMany.mock.mockImplementation(async () => ({ count: 0 }));
		service.db.examinationInfo.findUnique.mock.mockImplementation(async () => null);
		const handler = issueGateway3Document(service);
		const res = {
			redirect: mock.fn(() => {})
		};
		const req = {
			session: {},
			params: {
				reference: caseReference,
				question: 'gateway-3-document-1'
			}
		};

		await assert.rejects(
			handler(req as unknown as Request, res as unknown as Response),
			/Could not find examination information/
		);
		assert.equal(service.db.$transaction.mock.callCount(), 1);
		assert.equal(service.db.case.update.mock.callCount(), 0);
		assert.equal(res.redirect.mock.callCount(), 0);
		assert.equal(req.session.alerts, undefined);
	});
	it('fails the issue transaction when more than one examination record is updated', async () => {
		const service = createService();
		service.db.gateway3Info.findUnique.mock.mockImplementation(async () => ({
			submissions: [
				{
					id: 'someId',
					decision: GATEWAY_3_DECISION_ID.PROCEED_TO_EXAMINATION,
					completionDate: undefined,
					gateway3InfoId: undefined
				}
			]
		}));
		service.db.examinationInfo.updateMany.mock.mockImplementation(async () => ({ count: 2 }));
		const handler = issueGateway3Document(service);
		const req = {
			session: {},
			params: { reference: caseReference, question: 'gateway-3-document-1' }
		};
		const res = { redirect: mock.fn() };

		await assert.rejects(
			handler(req as unknown as Request, res as unknown as Response),
			/Expected to update one examination record.*updated 2/
		);
		assert.equal(service.db.case.update.mock.callCount(), 0);
		assert.equal(res.redirect.mock.callCount(), 0);
	});
	it('fails the issue transaction when the existing examination status is not available', async () => {
		const service = createService();
		service.db.gateway3Info.findUnique.mock.mockImplementation(async () => ({
			submissions: [
				{
					id: 'someId',
					decision: GATEWAY_3_DECISION_ID.PROCEED_TO_EXAMINATION,
					completionDate: undefined,
					gateway3InfoId: undefined
				}
			]
		}));
		service.db.examinationInfo.updateMany.mock.mockImplementation(async () => ({ count: 0 }));
		service.db.examinationInfo.findUnique.mock.mockImplementation(async () => ({
			status: EXAMINATION_STATUS_ID.CANNOT_START_YET
		}));
		const handler = issueGateway3Document(service);
		const req = {
			session: {},
			params: { reference: caseReference, question: 'gateway-3-document-1' }
		};
		const res = { redirect: mock.fn() };

		await assert.rejects(
			handler(req as unknown as Request, res as unknown as Response),
			/Could not make examination available/
		);
		assert.equal(service.db.case.update.mock.callCount(), 0);
		assert.equal(res.redirect.mock.callCount(), 0);
	});
	it('continues issuing when the examination is already ready to start', async () => {
		const service = createService();
		service.db.gateway3Info.findUnique.mock.mockImplementation(async () => ({
			submissions: [
				{
					id: 'someId',
					decision: GATEWAY_3_DECISION_ID.PROCEED_TO_EXAMINATION,
					completionDate: undefined,
					gateway3InfoId: undefined
				}
			]
		}));
		service.db.examinationInfo.updateMany.mock.mockImplementation(async () => ({ count: 0 }));
		service.db.examinationInfo.findUnique.mock.mockImplementation(async () => ({
			status: EXAMINATION_STATUS_ID.READY_TO_START
		}));
		const handler = issueGateway3Document(service);
		const res = {
			redirect: mock.fn(() => {})
		};
		const req = {
			session: {},
			params: {
				reference: caseReference,
				question: 'gateway-3-document-1'
			}
		};

		await handler(req as unknown as Request, res as unknown as Response);
		assert.equal(service.db.examinationInfo.findUnique.mock.callCount(), 1);
		assert.equal(service.db.case.update.mock.callCount(), 1);
		assert.deepEqual(req.session.alerts[0], {
			type: 'success',
			text: 'Gateway 3 decision issued',
			html: undefined
		});
	});
	it('repairs the examination status when a proceed decision was previously issued', async () => {
		const service = createService();
		service.db.gateway3Info.findUnique.mock.mockImplementation(async () => ({
			submissions: [
				{
					id: 'someId',
					decision: GATEWAY_3_DECISION_ID.PROCEED_TO_EXAMINATION,
					completionDate: new Date(2026, 1, 1),
					gateway3InfoId: undefined
				}
			]
		}));
		const handler = issueGateway3Document(service);
		const res = {
			redirect: mock.fn(() => {})
		};
		const req = {
			session: {},
			params: {
				reference: caseReference,
				question: 'gateway-3-document-1'
			}
		};

		await handler(req as unknown as Request, res as unknown as Response);
		assert.equal(service.db.$transaction.mock.callCount(), 1);
		assert.equal(service.db.gateway3Info.upsert.mock.callCount(), 0);
		assert.equal(service.db.examinationInfo.updateMany.mock.callCount(), 1);
		assert.deepEqual(req.session.alerts[0], {
			type: 'success',
			text: 'Gateway 3 decision already issued. Examination is ready to start',
			html: undefined
		});
	});
	it('issue document when created date is already set', async () => {
		const service = createService();
		service.db.gateway3Info.findUnique.mock.mockImplementation(async () => ({
			submissions: [
				{
					id: 'someId',
					decision: undefined,
					completionDate: new Date(2026, 1, 0),
					gateway3InfoId: undefined
				}
			]
		}));
		const handler = issueGateway3Document(service);
		const res = {
			redirect: mock.fn(() => {})
		};
		const req = {
			session: {},
			params: {
				reference: caseReference,
				planReference: caseReference,
				question: 'some-brand-new-question',
				section: 'some-new-section'
			},
			originalUrl: 'url-to-redirect-do/some-postfix'
		};
		await handler(req as unknown as Request, res as unknown as Response);
		assert.equal(service.db.gateway3Info.upsert.mock.callCount(), 0);
		assert.equal(service.db.examinationInfo.updateMany.mock.callCount(), 0);
	});
});

describe('issueGateway2WorkshopDocuments', () => {
	it('shows the workshop documents uploaded success message', async () => {
		const service = createService();
		service.db.gateway2Info.findUnique.mock.mockImplementation(async () => ({
			workshopDocumentUploadedDate: null
		}));
		const handler = issueGateway2WorkshopDocuments(service, 'gateway-2');
		const req = {
			session: {},
			params: { reference: REFERENCE }
		};
		const res = {
			redirect: mock.fn()
		};

		await handler(req as unknown as Request, res as unknown as Response);
		const expectedMessage = {
			type: 'success',
			text: 'Workshop document(s) uploaded',
			html: undefined
		};
		assert.deepEqual(req.session.alerts[0], expectedMessage);
		assert.equal(service.db.gateway2Info.upsert.mock.callCount(), 1);
		assert.ok(
			service.db.gateway2Info.upsert.mock.calls[0].arguments[0].update.workshopDocumentUploadedDate instanceof Date
		);
		assert.equal(service.db.case.update.mock.callCount(), 1);
		assert.match(
			service.db.case.update.mock.calls[0].arguments[0].data.caseHistories.create[0].event,
			/^Gateway 2 workshop documents uploaded on /
		);
		assert.deepEqual(res.redirect.mock.calls[0].arguments, [`/case/${REFERENCE}/gateway-2`]);
	});

	it('does not issue workshop documents again', async () => {
		const service = createService();
		service.db.gateway2Info.findUnique.mock.mockImplementation(async () => ({
			workshopDocumentUploadedDate: new Date('2026-01-01T00:00:00.000Z')
		}));
		const handler = issueGateway2WorkshopDocuments(service, 'gateway-2');
		const req = {
			session: {},
			params: { reference: REFERENCE }
		};
		const res = {
			redirect: mock.fn()
		};

		await handler(req as unknown as Request, res as unknown as Response);
		const expectedMessage = {
			type: 'important',
			text: 'Gateway 2 workshopDocuments already issued',
			html: undefined
		};
		assert.deepEqual(req.session.alerts[0], expectedMessage);
		assert.equal(service.db.gateway2Info.upsert.mock.callCount(), 0);
		assert.equal(service.db.case.update.mock.callCount(), 0);
	});
});

describe('DeleteCase', () => {
	const deletableCase = {
		id: CASE_ID,
		reference: REFERENCE,
		planTitle: 'Southshire Local Plan',
		planType: 'local-plan',
		lpas: [{ lpaCode: 'lpa-1' }, { lpaCode: 'lpa-2' }],
		caseOfficer: 'officer-1',
		deletedDate: null
	};

	// Other tests reload the shared question options (case officers come from Entra), so pin the ones the rows use
	let originalOptions: { caseOfficer: unknown; lpa: unknown };
	before(() => {
		originalOptions = { caseOfficer: questions.caseOfficer.options, lpa: questions.lpa.options };
		questions.caseOfficer.options = [{ value: 'officer-1', text: 'Case Officer 1' }];
		questions.lpa.options = [
			{ value: 'lpa-1', text: 'Local Planning Authority 1' },
			{ value: 'lpa-2', text: 'Local Planning Authority 2' }
		];
	});
	after(() => {
		questions.caseOfficer.options = originalOptions.caseOfficer;
		questions.lpa.options = originalOptions.lpa;
	});

	const DELETE_REASON = 'Created in error';

	function createDeleteCaseService(currentCase: Record<string, unknown> | null = deletableCase) {
		const service = createService();
		service.db.case.findUnique.mock.mockImplementation(async () => currentCase);
		return service;
	}

	function createDeleteCaseResponse(locals: Record<string, unknown> = {}) {
		const render = mock.fn();
		const status = mock.fn(() => ({ render }));
		const redirect = mock.fn();
		const res = { locals, render, status, redirect } as unknown as Response;
		return { res, render, status, redirect };
	}

	function createDeleteCaseRequest() {
		const session: Record<string, any> = {
			currentJourney: COMMON_CONSTS.DELETE_CASE_JOURNEY_ID,
			forms: { [COMMON_CONSTS.DELETE_CASE_JOURNEY_ID]: { deleteCaseWhy: DELETE_REASON } }
		};
		const req = { params: { reference: REFERENCE }, session } as unknown as Request;
		return { req, session };
	}

	function createJourneyLocals(deleteCaseWhy: unknown = DELETE_REASON) {
		return { journeyResponse: { answers: { deleteCaseWhy } } };
	}

	function caseDetailsRowValue(res: Response, key: string) {
		const row = res.locals.caseDetailsRows.find(
			(caseDetailsRow: { key: { text: string } }) => caseDetailsRow.key.text === key
		);
		return row?.value.text;
	}

	describe('getDeleteCase', () => {
		it('sets the case details rows and continues to the check page', async () => {
			const service = createDeleteCaseService();
			const { res, render } = createDeleteCaseResponse();
			const { req } = createDeleteCaseRequest();
			const next = mock.fn();

			await getDeleteCase(service)(req, res, next);

			assert.equal(next.mock.callCount(), 1);
			assert.equal(render.mock.callCount(), 0);
			assert.equal(res.locals.baseUrl, `/case/${REFERENCE}`);
			assert.deepEqual(res.locals.caseDetailsRows, [
				{ key: { text: 'Reference' }, value: { text: REFERENCE } },
				{ key: { text: 'Title' }, value: { text: 'Southshire Local Plan' } },
				{ key: { text: 'Type' }, value: { text: 'Local plan' } },
				{
					key: { text: 'Planning authority' },
					value: { text: 'Local Planning Authority 1, Local Planning Authority 2' }
				},
				{ key: { text: 'Case officer' }, value: { text: 'Case Officer 1' } }
			]);
		});

		it('shows Not provided for case details that are missing', async () => {
			const service = createDeleteCaseService({
				...deletableCase,
				planTitle: '',
				planType: '',
				lpas: [],
				caseOfficer: null
			});
			const { res } = createDeleteCaseResponse();
			const { req } = createDeleteCaseRequest();
			const next = mock.fn();

			await getDeleteCase(service)(req, res, next);

			for (const key of ['Title', 'Type', 'Planning authority', 'Case officer']) {
				assert.equal(caseDetailsRowValue(res, key), 'Not provided', `${key} should be Not provided`);
			}
		});

		for (const { name, currentCase } of [
			{ name: 'does not exist', currentCase: null },
			{ name: 'is already deleted', currentCase: { ...deletableCase, deletedDate: new Date('2026-10-01') } }
		]) {
			it(`returns 404 when the case ${name}`, async () => {
				const service = createDeleteCaseService(currentCase);
				const { res, render, status } = createDeleteCaseResponse();
				const { req } = createDeleteCaseRequest();
				const next = mock.fn();

				await getDeleteCase(service)(req, res, next);

				assert.equal(status.mock.calls[0].arguments[0], 404);
				assert.equal(render.mock.calls[0].arguments[0], 'views/errors/404.njk');
				assert.equal(next.mock.callCount(), 0);
			});
		}
	});

	describe('postMarkAsDeleteCase', () => {
		it('soft deletes the case and saves the delete reason', async () => {
			const service = createDeleteCaseService();
			const { res } = createDeleteCaseResponse(createJourneyLocals());
			const { req } = createDeleteCaseRequest();

			await postMarkAsDeleteCase(service)(req, res);

			assert.equal(service.db.case.update.mock.callCount(), 1);
			const updateArguments = service.db.case.update.mock.calls[0].arguments[0];
			assert.deepEqual(updateArguments.where, { id: CASE_ID });
			assert.ok(updateArguments.data.deletedDate instanceof Date);
			assert.equal(updateArguments.data.deleteReason, DELETE_REASON);
		});

		it('trims the delete reason before saving it', async () => {
			const service = createDeleteCaseService();
			const { res } = createDeleteCaseResponse(createJourneyLocals(`  ${DELETE_REASON}  `));
			const { req } = createDeleteCaseRequest();

			await postMarkAsDeleteCase(service)(req, res);

			assert.equal(service.db.case.update.mock.calls[0].arguments[0].data.deleteReason, DELETE_REASON);
		});

		it('clears the journey, sets a success message and redirects to all cases', async () => {
			const service = createDeleteCaseService();
			const { res, redirect } = createDeleteCaseResponse(createJourneyLocals());
			const { req, session } = createDeleteCaseRequest();

			await postMarkAsDeleteCase(service)(req, res);

			assert.equal(redirect.mock.calls[0].arguments[0], '/');
			assert.equal(session.alertMessage, `Case ${REFERENCE} deleted`);
			assert.equal(session.alertMessageStatus, 'success');
			assert.equal(session.currentJourney, undefined);
		});

		for (const { name, locals } of [
			{ name: 'there is no journey response', locals: {} },
			{ name: 'the reason is blank', locals: createJourneyLocals('   ') },
			{ name: 'the reason is not a string', locals: createJourneyLocals(42) }
		]) {
			it(`sends the user back to the reason page when ${name}`, async () => {
				const service = createDeleteCaseService();
				const { res, redirect } = createDeleteCaseResponse(locals);
				const { req } = createDeleteCaseRequest();

				await postMarkAsDeleteCase(service)(req, res);

				assert.equal(redirect.mock.calls[0].arguments[0], `/case/${REFERENCE}/delete-case`);
				assert.equal(service.db.case.update.mock.callCount(), 0);
			});
		}

		it('returns 404 and does not update when the case does not exist', async () => {
			const service = createDeleteCaseService(null);
			const { res, render, status } = createDeleteCaseResponse(createJourneyLocals());
			const { req } = createDeleteCaseRequest();

			await postMarkAsDeleteCase(service)(req, res);

			assert.equal(status.mock.calls[0].arguments[0], 404);
			assert.equal(render.mock.calls[0].arguments[0], 'views/errors/404.njk');
			assert.equal(service.db.case.update.mock.callCount(), 0);
		});
	});

	describe('getDeleteReason', () => {
		it('returns the trimmed reason', () => {
			assert.equal(getDeleteReason(createJourneyLocals(`  ${DELETE_REASON}  `)), DELETE_REASON);
		});

		it('returns undefined when the journey response is missing', () => {
			assert.equal(getDeleteReason({}), undefined);
		});

		it('returns undefined when the answers are missing', () => {
			assert.equal(getDeleteReason({ journeyResponse: {} }), undefined);
		});

		it('returns undefined when the reason is blank or not a string', () => {
			assert.equal(getDeleteReason(createJourneyLocals('   ')), undefined);
			assert.equal(getDeleteReason(createJourneyLocals(42)), undefined);
		});
	});
});

describe('issueMiqs', () => {
	function createMiqRequest(session: Record<string, unknown> = {}): any {
		return {
			session: {
				fileUploader: { [`${REFERENCE}:miqs`]: { uploadedFiles: [{ name: 'miqs.pdf' }] } },
				...session
			},
			params: { reference: REFERENCE, question: 'miqs' }
		};
	}

	it('records the share date and the signed-in user email', async () => {
		const service = createService();
		service.db.examinationInfo.findUnique.mock.mockImplementation(async () => ({ miqDocumentSharedDate: null }));
		const req = createMiqRequest({
			account: { name: 'Test Officer', username: 'test.officer@planninginspectorate.gov.uk' }
		});
		const res = { redirect: mock.fn() };

		await issueMiqs(service, 'examination')(req as Request, res as unknown as Response);

		assert.equal(service.db.examinationInfo.upsert.mock.callCount(), 1);
		const { update, create } = service.db.examinationInfo.upsert.mock.calls[0].arguments[0];
		assert.ok(update.miqDocumentSharedDate instanceof Date);
		assert.equal(update.miqDocumentSharedBy, 'test.officer@planninginspectorate.gov.uk');
		assert.equal(create.miqDocumentSharedBy, 'test.officer@planninginspectorate.gov.uk');
		assert.match(
			service.db.case.update.mock.calls[0].arguments[0].data.caseHistories.create[0].event,
			/^MIQs notification sent on /
		);
		assert.deepEqual(req.session.alerts[0], { type: 'success', text: '1 MIQ document uploaded', html: undefined });
		assert.deepEqual(res.redirect.mock.calls[0].arguments, [`/case/${REFERENCE}/examination`]);
	});

	it('still shares when there is no signed-in account', async () => {
		const service = createService();
		service.db.examinationInfo.findUnique.mock.mockImplementation(async () => ({ miqDocumentSharedDate: null }));
		const req = createMiqRequest();
		const res = { redirect: mock.fn() };

		await issueMiqs(service, 'examination')(req as Request, res as unknown as Response);

		assert.equal(service.db.examinationInfo.upsert.mock.callCount(), 1);
		const { update } = service.db.examinationInfo.upsert.mock.calls[0].arguments[0];
		assert.ok(update.miqDocumentSharedDate instanceof Date);
		assert.equal(update.miqDocumentSharedBy, undefined);
	});

	it('does not overwrite who shared the MIQ documents once shared', async () => {
		const service = createService();
		service.db.examinationInfo.findUnique.mock.mockImplementation(async () => ({
			miqDocumentSharedDate: new Date('2026-01-01T00:00:00.000Z')
		}));
		const req = createMiqRequest({
			account: { name: 'Other Officer', username: 'other.officer@planninginspectorate.gov.uk' }
		});
		const res = { redirect: mock.fn() };

		await issueMiqs(service, 'examination')(req as Request, res as unknown as Response);

		assert.equal(service.db.examinationInfo.upsert.mock.callCount(), 0);
		assert.equal(service.db.case.update.mock.callCount(), 0);
		assert.deepEqual(req.session.alerts[0], {
			type: 'important',
			text: 'MIQ documents already shared',
			html: undefined
		});
		assert.deepEqual(res.redirect.mock.calls[0].arguments, [`/case/${REFERENCE}/examination`]);
	});
});
