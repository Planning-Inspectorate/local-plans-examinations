import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Request } from 'express';
import { JourneyResponse } from '@planning-inspectorate/dynamic-forms';
import {
	createOverviewJourney,
	createGateway1Journey,
	createGateway2Journey,
	createGateway2WorkshopJourney,
	createExaminationJourney,
	createExaminationHearingJourney,
	createExaminationPauseJourney,
	createGateway3Journey,
	createGateway3ReportJourney,
	createDeleteCaseJourney,
	createTimetableJourney,
	createGateway2AssessorJourney,
	createGateway3AssessorJourney,
	createQaInspectorJourney,
	createExaminingInspectorJourney
} from './journey.ts';
import { COMMON_CONSTS } from '../../classes/common-consts.ts';
import { questions } from './questions.ts';
import { configureNunjucks } from '../../nunjucks.ts';

function createOverviewJourneyForTest(overrideRequest?: Record<string, any>) {
	const params = overrideRequest
		? overrideRequest
		: { baseUrl: '/case/LP-TEST-001', params: { reference: 'LP-TEST-001' } as any };
	return createOverviewJourney(
		params as Request,
		new JourneyResponse(COMMON_CONSTS.GATEWAY_2_JOURNEY_ID, '', {}),
		questions
	);
}

function createGateway1JourneyForTest() {
	return createGateway1Journey(
		{ baseUrl: '/case/LP-TEST-001', params: { reference: 'LP-TEST-001' } as any } as Request,
		new JourneyResponse(COMMON_CONSTS.GATEWAY_1_JOURNEY_ID, '', {}),
		questions
	);
}

function createGateway2JourneyForTest() {
	return createGateway2Journey(
		{
			baseUrl: '/case/LP-TEST-001',
			params: { reference: 'LP-TEST-001' },
			query: {}
		} as any as Request,
		new JourneyResponse(COMMON_CONSTS.GATEWAY_2_JOURNEY_ID, '', { workshops: [] }),
		questions
	);
}

function createGateway2WorkshopJourneyForTest(workshop: Record<string, unknown>) {
	return createGateway2WorkshopJourney(
		{
			baseUrl: '/case/LP-TEST-001',
			params: { reference: 'LP-TEST-001' } as any,
			session: {},
			url: '/gateway-2/set-up-workshop/workshop/gateway-2-location-type-1'
		} as unknown as Request,
		new JourneyResponse(COMMON_CONSTS.GATEWAY_2_WORKSHOP_JOURNEY_ID, '', { workshops: [workshop] }),
		questions
	);
}

function createGateway3JourneyForTest(
	submissions:
		| {
				completionDate: Date | null;
		  }
		| {}[] = [{}]
) {
	return createGateway3Journey(
		{ baseUrl: '/case/LP-TEST-001', params: { reference: 'LP-TEST-001' } as any } as Request,
		new JourneyResponse(COMMON_CONSTS.GATEWAY_3_JOURNEY_ID, '', { submissions }),
		questions
	);
}

function createExaminationJourneyForTest(answers = {}, query = {}, session = {}) {
	return createExaminationJourney(
		{ baseUrl: '/case/LP-TEST-001', params: { reference: 'LP-TEST-001' }, query, session } as unknown as Request,
		new JourneyResponse(COMMON_CONSTS.EXAMINATION_JOURNEY_ID, '', answers),
		questions
	);
}

function createTimetableJourneyForTest(answers = {}, query = {}, session = {}) {
	return createTimetableJourney(
		{ baseUrl: '/case/LP-TEST-001', params: { planReference: 'LP-TEST-001' }, query, session } as unknown as Request,
		new JourneyResponse(COMMON_CONSTS.TIMETABLE_JOURNEY_ID, '', answers),
		questions
	);
}

describe('createOverviewJourney', () => {
	it('links direct edit pages back to the case overview', () => {
		const journey = createOverviewJourneyForTest();

		const backLink = journey.getBackLink({
			params: { section: 'case-details', question: 'plan-band' }
		});

		assert.equal(backLink, '/case/LP-TEST-001/overview');
	});

	it('keeps manage list pages within the list flow', () => {
		const journey = createOverviewJourneyForTest();
		const manageListQuestion = journey.sections[1].questions[0];

		const backLink = journey.getBackLink({
			params: {
				section: 'contacts',
				question: 'check-contact-details',
				manageListAction: 'add',
				manageListQuestion: 'contact-details'
			},
			manageListQuestion
		});

		assert.equal(backLink, '/case/LP-TEST-001/overview/contacts/check-contact-details');
	});
	it('passes a csrf token to the journey', () => {
		// Case notes requires a csrf token to be passed to the journey in order to work with dynamic forms
		const journey = createOverviewJourneyForTest({
			baseUrl: '/case/LP-TEST-001',
			params: { reference: 'LP-TEST-001' } as any,
			res: { locals: { _csrf: 'someCsrfToken' } }
		});
		assert.equal((journey as any)._csrf, 'someCsrfToken');
	});
});

describe('gateway1Journey', () => {
	it('links Gateway 1 question pages back to the Gateway 1 page', () => {
		const journey = createGateway1JourneyForTest();
		const gateway1Questions = [
			'notice-of-intention-publish-date',
			'expected-gateway-1-date',
			'completed-gateway-1-date',
			'sla-sent-date',
			'sla-received-date',
			'dsa-checked'
		];

		gateway1Questions.forEach((question) => {
			const backLink = journey.getBackLink({
				params: { section: 'gateway-1', question }
			});

			assert.equal(backLink, '/case/LP-TEST-001/gateway-1');
		});
	});
});

describe('gateway2Journey', () => {
	it('links Gateway 2 question pages back to the Gateway 2 page', () => {
		const journey = createGateway2JourneyForTest();
		const gateway2Questions = [
			'gateway-2-expected-date',
			'gateway-2-actual-date',
			'gateway-2-assessor',
			'gateway-2-assessor-appointed',
			'gateway-2-workshop-date',
			'gateway-2-workshop-venue'
		];

		gateway2Questions.forEach((question) => {
			const backLink = journey.getBackLink({
				params: { section: 'gateway-2', question }
			});

			assert.equal(backLink, '/case/LP-TEST-001/gateway-2');
		});
	});
});

describe('gateway2WorkshopJourney', () => {
	it('only shows venue details for in-person or hybrid workshops', () => {
		const remoteJourney = createGateway2WorkshopJourneyForTest({
			workshopLocationType: 'remote',
			workshopLocationKnown: 'yes'
		});
		const venueQuestion = remoteJourney.sections[0].questions.find(
			(question) => question.fieldName === 'gateway2WorkshopVenueAddress-1'
		);

		assert.equal(venueQuestion?.shouldDisplay(remoteJourney.response), false);

		const hybridJourney = createGateway2WorkshopJourneyForTest({
			workshopLocationType: 'hybrid',
			workshopLocationKnown: 'yes'
		});
		const inPersonJourney = createGateway2WorkshopJourneyForTest({
			workshopLocationType: 'in-person',
			workshopLocationKnown: 'yes'
		});

		assert.equal(venueQuestion?.shouldDisplay(hybridJourney.response), true);
		assert.equal(venueQuestion?.shouldDisplay(inPersonJourney.response), true);
	});

	it('only shows remote meeting details for remote or hybrid workshops', () => {
		const inPersonJourney = createGateway2WorkshopJourneyForTest({
			workshopLocationType: 'in-person',
			remoteMeetingLinkKnown: 'yes'
		});
		const remoteMeetingQuestion = inPersonJourney.sections[0].questions.find(
			(question) => question.fieldName === 'remoteMeetingLink-1'
		);

		assert.equal(remoteMeetingQuestion?.shouldDisplay(inPersonJourney.response), false);

		const hybridJourney = createGateway2WorkshopJourneyForTest({
			workshopLocationType: 'hybrid',
			remoteMeetingLinkKnown: 'yes'
		});
		const remoteJourney = createGateway2WorkshopJourneyForTest({
			workshopLocationType: 'remote',
			remoteMeetingLinkKnown: 'yes'
		});

		assert.equal(remoteMeetingQuestion?.shouldDisplay(hybridJourney.response), true);
		assert.equal(remoteMeetingQuestion?.shouldDisplay(remoteJourney.response), true);
	});

	it('links the remote meeting link question back through the path the user chose', () => {
		const baseUrl = '/case/LP-TEST-001/gateway-2/set-up-workshop/workshop';
		const params = { section: 'workshop', question: 'gateway-2-remote-meeting-link-known-1' };

		const remote = createGateway2WorkshopJourneyForTest({
			workshopLocationType: 'remote',
			remoteMeetingLinkKnown: 'yes'
		});
		const hybridWithVenue = createGateway2WorkshopJourneyForTest({
			workshopLocationType: 'hybrid',
			workshopLocationKnown: 'yes',
			remoteMeetingLinkKnown: 'yes'
		});
		const hybridWithoutVenue = createGateway2WorkshopJourneyForTest({
			workshopLocationType: 'hybrid',
			workshopLocationKnown: 'no',
			remoteMeetingLinkKnown: 'yes'
		});

		assert.equal(remote.getBackLink({ params }), `${baseUrl}/gateway-2-location-type-1`);
		assert.equal(hybridWithVenue.getBackLink({ params }), `${baseUrl}/gateway-2-workshop-venue-address-1`);
		assert.equal(hybridWithoutVenue.getBackLink({ params }), `${baseUrl}/gateway-2-workshop-location-known-1`);
	});
});

describe('gateway3Journey', () => {
	it('links Gateway 3 question pages back to the Gateway 3 page', () => {
		const journey = createGateway3JourneyForTest();
		const gateway3Questions = [
			'gateway-3-expected-date',
			'gateway-3-actual-date',
			'cgateway-3-assessor-name',
			'gateway-3-assessor-date-of-appointment',
			'programme-officer-details',
			'gateway-3-completion-date'
		];

		gateway3Questions.forEach((question) => {
			const backLink = journey.getBackLink({
				params: { section: 'gateway-3', question }
			});

			assert.equal(backLink, '/case/LP-TEST-001/gateway-3');
		});
	});

	it('shows the Gateway 3 submission section when there are no submissions yet', () => {
		const journey = createGateway3JourneyForTest([]);
		const submissionSections = journey.sections.filter((section) => section.segment.startsWith('gateway-3-submission'));

		assert.equal(submissionSections.length, 1);
		assert.equal(submissionSections[0].name, 'Gateway 3 submission');
		assert.equal(submissionSections[0].segment, 'gateway-3-submission-1');
		assert.deepEqual(
			submissionSections[0].questions.map((question) => question.fieldName),
			['gateway3DocumentSubmission-1', 'decision-1']
		);
		assert.equal(submissionSections[0].questions[0].question, 'Gateway 3, submission 1');
	});

	it('shows one numbered section per submission when there are several', () => {
		const journey = createGateway3JourneyForTest([
			{ completionDate: new Date('2026-01-01') },
			{ completionDate: null }
		]);
		const segments = journey.sections
			.map((section) => section.segment)
			.filter((segment) => segment.startsWith('gateway-3-submission'));

		assert.deepEqual(segments, ['gateway-3-submission-1', 'gateway-3-submission-2']);
		assert.deepEqual(
			journey.sections
				.filter((section) => section.segment.startsWith('gateway-3-submission'))
				.map((section) => section.questions[0].question),
			['Gateway 3, submission 1', 'Gateway 3, submission 2']
		);
	});
});

describe('createGateway3ReportJourney', () => {
	it('uses the case reference and submission number in the decision page caption', () => {
		const reference = 'LP-TEST-001';
		const submissionId = 2;
		const journey = createGateway3ReportJourney(
			{
				baseUrl: `/case/${reference}`,
				params: { reference, question: `gateway-3-decision-${submissionId}` }
			} as unknown as Request,
			new JourneyResponse(COMMON_CONSTS.GATEWAY_3_REPORT_JOURNEY_ID, '', { submissions: [{}, {}] }),
			questions
		);
		const section = journey.sections[0];
		const question = section.questions[0];
		const viewModel = question.toViewModel({
			params: { reference, section: section.segment, question: question.url },
			section,
			journey
		});
		const documentQuestion = section.questions[1];

		assert.equal(viewModel.pageCaption, `${reference.replace('-', '/')} - Gateway 3, submission ${submissionId}`);
		assert.equal(viewModel.question.viewData.pageCaption, viewModel.pageCaption);
		assert.equal(section.name, 'Gateway 3 report');
		assert.notEqual(documentQuestion.viewData?.pageCaption, viewModel.pageCaption);
		assert.equal(questions[`gateway3Decision-${submissionId}`].viewData?.pageCaption, undefined);
	});
});

describe('createExaminationJourney', () => {
	it('returns to Plan outcome after uploading an unissued report', () => {
		const journey = createExaminationJourneyForTest({ examinationReport: [{ id: 'report-1' }] });

		assert.equal(
			journey.getBackLink({ params: { section: 'outcome', question: 'examination-report' } }),
			'/case/LP-TEST-001/examination/outcome/plan-outcome'
		);
	});

	for (const { query, session, expectedPage } of [
		{ query: {}, session: {}, expectedPage: 'examination-report-manage' },
		{ query: { returnTo: 'check' }, session: {}, expectedPage: 'plan-outcome?returnTo=check' },
		{
			query: { returnTo: 'check' },
			session: { examinationReportReturnToManage: true },
			expectedPage: 'examination-report-manage'
		}
	]) {
		it(`returns from the report uploader to ${expectedPage}`, () => {
			const journey = createExaminationJourneyForTest(
				{ examinationReport: [{ id: 'report-1' }], soundUnsoundDate: new Date('2026-10-19') },
				query,
				session
			);

			assert.equal(
				journey.getBackLink({ params: { section: 'outcome', question: 'examination-report' } }),
				`/case/LP-TEST-001/examination/outcome/${expectedPage}`
			);
		});
	}

	it('links Examination question pages back to the Gateway 3 page', () => {
		const journey = createExaminationJourneyForTest();
		const gateway2Questions = [
			'examination-expected-submission-date',
			'examination-actual-submission-date',
			// LP-1018: the legacy inspector questions are no longer part of the examination
			// journey - they are replaced by the add examining inspector journey
			'letter-sent-to-mhclg-date',
			'letter-issue-date',
			'qa-date',
			'qa-inspector-1',
			'qa-inspector-2',
			'qa-inspector-3',
			'report-sent-to-panel-date',
			'panel-response-to-inspector-date',
			'fact-check-date-received-from-inspector',
			'fact-check-due-date',
			'fact-check-actual-date',
			'fact-check-received-back-from-lpa-date',
			'final-report-issue-date',
			'plan-pause-start-date',
			'plan-pause-end-date',
			'withdrawn-date',
			'plan-outcome',
			'sound-unsound-date',
			'adoption-date',
			'approved-for-cil-date'
		];

		gateway2Questions.forEach((question) => {
			const backLink = journey.getBackLink({
				params: { section: 'examination', question }
			});

			assert.equal(backLink, '/case/LP-TEST-001/examination');
		});
	});
});

describe('examination tab QA and Fact-check sections', () => {
	function examinationSection(name: string) {
		const journey = createExaminationJourneyForTest();
		return journey.sections.find((section) => section.name === name);
	}

	it('shows the simplified QA section with the LPBO-478 row headings', () => {
		const qaSection = examinationSection('QA');

		assert.ok(qaSection);
		assert.deepEqual(
			qaSection.questions.map((question: { fieldName: string }) => question.fieldName),
			['QADate', 'reportSentToPanelDate', 'panelResponseToInspectorDate']
		);
		assert.deepEqual(
			qaSection.questions.map((question: { title: string }) => question.title),
			['Report sent to QA inspector', 'Report sent to QA panel', 'QA response sent to Inspector']
		);
		assert.deepEqual(
			qaSection.questions.map((question: { url: string }) => question.url),
			['qa-date-exam', 'report-sent-to-panel-date-exam', 'panel-response-to-inspector-date-exam']
		);
	});

	it('does not show the panel inspector rows on the examination tab', () => {
		const qaSection = examinationSection('QA');

		const questionNames = (qaSection?.questions ?? []).map((question: { fieldName: string }) => question.fieldName);
		assert.equal(questionNames.includes('qaInspector1'), false);
		assert.equal(questionNames.includes('qaInspector2'), false);
		assert.equal(questionNames.includes('qaInspector3'), false);
	});

	it('shows the simplified Fact-check section with the LPBO-478 row headings', () => {
		const factCheckSection = examinationSection('Fact Check');

		assert.ok(factCheckSection);
		assert.deepEqual(
			factCheckSection.questions.map((question: { fieldName: string }) => question.fieldName),
			['factCheckDateReceivedFromInspector', 'factCheckDueDate', 'factCheckReceivedBackFromLPADate']
		);
		assert.deepEqual(
			factCheckSection.questions.map((question: { title: string }) => question.title),
			['Report sent to QA for fact-check', 'LPA response due', 'LPA response received']
		);
	});

	it('removes the Important dates for this plan section', () => {
		const journey = createExaminationJourneyForTest();

		assert.equal(
			journey.sections.some((section: { heading: string }) => section.heading === 'Important dates for this plan'),
			false
		);
	});

	it('keeps the original QA row headings on the Timetable journey', () => {
		const journey = createTimetableJourneyForTest();
		const qaSection = journey.sections.find((section: { name: string }) => section.name === 'QA');

		assert.ok(qaSection);
		assert.deepEqual(
			qaSection.questions.map((question: { title: string }) => question.title),
			['Report sent to QA inspector', 'Sent to panel date', 'QA panel response sent to Inspector']
		);
	});
});

describe('createQaInspectorJourney', () => {
	it('sets up the Who is the QA inspector? and appointment date questions', () => {
		const journey = createQaInspectorJourney(
			{
				baseUrl: '/case/LP-TEST-001',
				params: { reference: 'LP-TEST-001' },
				query: {},
				session: {}
			} as unknown as Request,
			new JourneyResponse(COMMON_CONSTS.QA_INSPECTOR_JOURNEY_ID, '', {}),
			questions
		);

		const section = journey.sections.find(
			(section: { segment: string }) => section.segment === COMMON_CONSTS.QA_INSPECTOR_SECTION
		);
		assert.ok(section);
		assert.equal(section.name, 'QA inspector');
		assert.deepEqual(
			section.questions.map((question: { url: string }) => question.url),
			['who-is-the-qa-inspector', 'when-was-the-qa-inspector-appointed']
		);
		// the QA inspector is chosen from a select, which dynamic-forms enhances so the user can type to filter
		const [qaInspectorQuestion] = section.questions;
		assert.equal(qaInspectorQuestion.viewFolder, 'select');
		assert.ok(qaInspectorQuestion.options.some((option: { value: string }) => option.value === 'inspector-1'));
		assert.equal(journey.taskListUrl, '/case/LP-TEST-001/examination/qa-inspector/check');
		assert.equal(journey.journeyTemplate, 'views/layouts/forms-question.njk');
		// LPBO-478 QA fix: forms-question.njk shows the plan reference as the page caption
		for (const question of section.questions) {
			const viewModel = question.toViewModel({
				params: { reference: 'LP-TEST-001', section: section.segment, question: question.url },
				section,
				journey
			});
			assert.equal(viewModel.question.viewData.pageCaption, 'LP-TEST-001');
		}
		// the shared questions are not changed
		assert.equal(questions.qaInspectorName.viewData?.pageCaption, undefined);
		assert.equal(questions.qaInspectorAppointmentDate.viewData?.pageCaption, undefined);
	});
});

describe('createTimetableJourney', () => {
	it('shows the latest pause start and restart dates below the final report issue date in Fact Check', () => {
		const journey = createTimetableJourneyForTest({
			planPauseHistory: [
				{
					createdAt: new Date('2026-02-01'),
					planPauseDate: new Date('2026-02-05'),
					planPauseEndDate: new Date('2026-02-10')
				},
				{
					createdAt: new Date('2026-01-01'),
					planPauseDate: new Date('2026-01-05'),
					planPauseEndDate: new Date('2026-01-10')
				}
			]
		});
		const factCheckQuestions = journey.sections[6].questions;

		assert.deepEqual(
			factCheckQuestions.slice(5, 7).map((question) => question.fieldName),
			['planPauseDate-2', 'planPauseEndDate-2']
		);
		assert.equal(journey.response.answers['planPauseDate-2'].getTime(), new Date('2026-02-05').getTime());
	});

	it('shows only the latest pause start date if the examination has not restarted', () => {
		const journey = createTimetableJourneyForTest({
			planPauseHistory: [
				{
					createdAt: new Date('2026-01-01'),
					planPauseDate: new Date('2026-01-05'),
					planPauseEndDate: new Date('2026-01-10')
				},
				{
					createdAt: new Date('2026-02-01'),
					planPauseDate: new Date('2026-02-05'),
					planPauseEndDate: null
				}
			]
		});
		const factCheckQuestions = journey.sections[6].questions;

		assert.equal(factCheckQuestions[5]?.fieldName, 'planPauseDate-2');
		assert.equal(factCheckQuestions[6]?.fieldName, 'withdrawnDate');
	});
});

describe('createExaminationHearingJourney', () => {
	it('keeps an in-progress conditional edit in its question flow', () => {
		const session = {
			answers: { hearings: [{ id: 'hearing-1', createdDate: new Date('2026-01-01') }] },
			editingFromCheckAnswers: false
		};
		createExaminationHearingJourney(
			{
				baseUrl: '/case/PLAN-123456',
				url: '/examination/set-up-hearing/hearing/examination-hearing-location-known-1',
				session
			} as unknown as Request,
			new JourneyResponse(COMMON_CONSTS.EXAMINATION_HEARING_JOURNEY_ID, '', { hearings: [] }),
			questions
		);
		assert.equal(session.editingFromCheckAnswers, false);
	});

	for (const saved of [true, false]) {
		it(`${saved ? 'returns a saved hearing edit to CYA' : 'keeps a new hearing in its question flow'}`, () => {
			const session: Record<string, unknown> = { editingFromCheckAnswers: true };
			const hearing = {
				id: 'hearing-1',
				createdDate: new Date('2026-01-01'),
				hearingDate: new Date('2026-11-07'),
				hearingTime: '10:30'
			};
			const response = new JourneyResponse(COMMON_CONSTS.EXAMINATION_HEARING_JOURNEY_ID, '', {
				hearings: saved ? [hearing] : []
			});
			createExaminationHearingJourney(
				{
					baseUrl: '/case/PLAN-123456',
					url: '/examination/set-up-hearing/hearing/examination-hearing-date-and-time-1',
					session
				} as unknown as Request,
				response,
				questions
			);
			assert.equal(session.editingFromCheckAnswers, saved);
			if (saved) {
				assert.equal(response.answers['hearingDate-1'], hearing.hearingDate);
				assert.equal(response.answers['hearingTime-1'], hearing.hearingTime);
			}
		});
	}
});

describe('createExaminationPauseJourney', () => {
	for (const pauseId of [1, 2]) {
		for (const [question, previousQuestion] of [
			['examination-pause-start-date', null],
			['examination-pause-details', 'examination-pause-start-date'],
			['examination-pause-end-date', null],
			['examination-pause-restart-details', 'examination-pause-end-date']
		]) {
			it(`links ${question}-${pauseId} back to ${previousQuestion ?? 'Examination'}`, () => {
				const baseUrl = '/case/PLAN-123456';
				const params = {
					reference: 'PLAN-123456',
					section: 'pause-examination',
					question: `${question}-${pauseId}`
				};
				const journey = createExaminationPauseJourney(
					{
						baseUrl,
						params,
						url: `/examination-pause/pause-examination/${params.question}`,
						session: {}
					} as unknown as Request,
					new JourneyResponse(COMMON_CONSTS.EXAMINATION_PAUSE_JOURNEY_ID, '', { planPauseHistory: [] }),
					questions
				);
				assert.equal(
					journey.getBackLink({ params }),
					previousQuestion
						? `${baseUrl}/examination-pause/pause-examination/${previousQuestion}-${pauseId}`
						: `${baseUrl}/examination`
				);
			});
		}
	}
});

describe('createDeleteCaseJourney', () => {
	function createDeleteCaseJourneyForTest(session: Record<string, unknown> = {}) {
		return createDeleteCaseJourney(
			{ baseUrl: '/case/LP-TEST-001', params: { reference: 'LP-TEST-001' }, session } as unknown as Request,
			new JourneyResponse(COMMON_CONSTS.DELETE_CASE_JOURNEY_ID, '', {}),
			questions
		);
	}

	it('asks for the delete reason in the delete-case section', () => {
		const journey = createDeleteCaseJourneyForTest();
		const [deleteCaseSection] = journey.sections;

		assert.equal(journey.journeyId, COMMON_CONSTS.DELETE_CASE_JOURNEY_ID);
		assert.equal(journey.sections.length, 1);
		assert.equal(deleteCaseSection.segment, COMMON_CONSTS.DELETE_CASE_SECTION);
		assert.deepEqual(
			deleteCaseSection.questions.map((question) => question.fieldName),
			['deleteCaseWhy']
		);
	});

	it('builds delete case URLs without repeating the delete-case segment', () => {
		const journey = createDeleteCaseJourneyForTest();

		assert.equal(journey.baseUrl, '/case/LP-TEST-001');
		assert.equal(journey.taskListUrl, '/case/LP-TEST-001/delete-case/check');
		assert.equal(journey.taskListTemplate, 'views/layouts/delete-case-check.njk');
		assert.equal(
			journey.getCurrentQuestionUrl(COMMON_CONSTS.DELETE_CASE_SECTION, COMMON_CONSTS.DELETE_CASE_REASON),
			'/case/LP-TEST-001/delete-case/delete-case-reason'
		);
	});

	it('links the reason page back to the case overview', () => {
		const journey = createDeleteCaseJourneyForTest();

		assert.equal(journey.initialBackLink, '/case/LP-TEST-001/overview');
	});

	it('renders Continue and a Cancel link returning to Overview', () => {
		const journey = createDeleteCaseJourneyForTest();
		const viewModel = questions.deleteCaseWhy.toViewModel({
			params: { section: COMMON_CONSTS.DELETE_CASE_SECTION, question: COMMON_CONSTS.DELETE_CASE_REASON },
			section: journey.sections[0],
			journey
		});
		const html = configureNunjucks().render('components/single-line-input/index.njk', {
			...viewModel,
			config: { headerTitle: 'Manage', footerLinks: [] }
		});
		assert.equal(viewModel.continueButtonText, 'Continue');
		assert.ok(html.includes('Why are you deleting this case?'));
		const cancelLink = html.match(/<a\b[^>]*data-cy="button-cancel"[^>]*>Cancel<\/a>/)?.[0];
		assert.ok(cancelLink);
		assert.match(cancelLink, /class="govuk-link"/);
		assert.match(cancelLink, /href="\/case\/LP-TEST-001\/overview"/);
	});

	it('marks the delete case journey as the current journey', () => {
		const session: Record<string, unknown> = {};

		createDeleteCaseJourneyForTest(session);

		assert.equal(session.currentJourney, COMMON_CONSTS.DELETE_CASE_JOURNEY_ID);
	});
});

describe('assessor journeys', () => {
	const assessorJourneys = [
		{
			gateway: 'gateway-2',
			createJourney: createGateway2AssessorJourney,
			journeyId: COMMON_CONSTS.GATEWAY_2_ASSESSOR_JOURNEY_ID,
			fieldName: questions.gateway2AssessorsName.fieldName,
			questionUrl: 'assessor-gateway-2'
		},
		{
			gateway: 'gateway-3',
			createJourney: createGateway3AssessorJourney,
			createExaminingInspectorJourney,
			journeyId: COMMON_CONSTS.GATEWAY_3_ASSESSOR_JOURNEY_ID,
			fieldName: questions.gateway3AssessorsName.fieldName,
			questionUrl: 'gateway-3-assessor-name'
		}
	];

	for (const { gateway, createJourney, journeyId, fieldName, questionUrl } of assessorJourneys) {
		const createJourneyForTest = (session: Record<string, unknown> = {}) =>
			createJourney(
				{ baseUrl: '/case/LP-TEST-001', params: { reference: 'LP-TEST-001' }, session } as unknown as Request,
				new JourneyResponse(journeyId, '', {}),
				questions
			);

		it(`only asks who the assessor is for ${gateway}`, () => {
			const journey = createJourneyForTest();

			assert.equal(journey.journeyId, journeyId);
			assert.equal(journey.sections.length, 1);
			assert.equal(journey.sections[0].segment, 'assessors');
			assert.deepEqual(
				journey.sections[0].questions.map((question) => question.fieldName),
				[fieldName]
			);
		});

		it(`sends the ${gateway} assessor question on to the confirm page`, () => {
			const journey = createJourneyForTest();

			assert.equal(journey.baseUrl, `/case/LP-TEST-001/${gateway}/assessor`);
			assert.equal(journey.taskListUrl, `/case/LP-TEST-001/${gateway}/assessor/check`);
			assert.equal(
				journey.getCurrentQuestionUrl('assessors', questionUrl),
				`/case/LP-TEST-001/${gateway}/assessor/assessors/${questionUrl}`
			);
		});

		it(`links the ${gateway} assessor question back to the ${gateway} tab`, () => {
			const journey = createJourneyForTest();

			const backLink = journey.getBackLink({ params: { section: 'assessors', question: questionUrl } });

			assert.equal(backLink, `/case/LP-TEST-001/${gateway}`);
		});

		it(`marks the ${gateway} assessor journey as the current journey`, () => {
			const session: Record<string, unknown> = {};

			createJourneyForTest(session);

			assert.equal(session.currentJourney, journeyId);
		});
	}

	it('uses a Continue button on the assessor questions', () => {
		const assessorQuestions = questions as Record<string, any>;

		assert.equal(assessorQuestions.gateway2AssessorsName.viewData?.continueButtonText, 'Continue');
		assert.equal(assessorQuestions.gateway3AssessorsName.viewData?.continueButtonText, 'Continue');
	});
});

describe('assessor journeys', () => {
	const assessorJourneys = [
		{
			gateway: 'gateway-2',
			createJourney: createGateway2AssessorJourney,
			journeyId: COMMON_CONSTS.GATEWAY_2_ASSESSOR_JOURNEY_ID,
			fieldName: questions.gateway2AssessorsName.fieldName,
			questionUrl: 'assessor-gateway-2'
		},
		{
			gateway: 'gateway-3',
			createJourney: createGateway3AssessorJourney,
			journeyId: COMMON_CONSTS.GATEWAY_3_ASSESSOR_JOURNEY_ID,
			fieldName: questions.gateway3AssessorsName.fieldName,
			questionUrl: 'gateway-3-assessor-name'
		}
	];

	for (const { gateway, createJourney, journeyId, fieldName, questionUrl } of assessorJourneys) {
		const createJourneyForTest = (session: Record<string, unknown> = {}) =>
			createJourney(
				{ baseUrl: '/case/LP-TEST-001', params: { reference: 'LP-TEST-001' }, session } as unknown as Request,
				new JourneyResponse(journeyId, '', {}),
				questions
			);

		it(`only asks who the assessor is for ${gateway}`, () => {
			const journey = createJourneyForTest();

			assert.equal(journey.journeyId, journeyId);
			assert.equal(journey.sections.length, 1);
			assert.equal(journey.sections[0].segment, 'assessors');
			assert.deepEqual(
				journey.sections[0].questions.map((question) => question.fieldName),
				[fieldName]
			);
		});

		it(`sends the ${gateway} assessor question on to the confirm page`, () => {
			const journey = createJourneyForTest();

			assert.equal(journey.baseUrl, `/case/LP-TEST-001/${gateway}/assessor`);
			assert.equal(journey.taskListUrl, `/case/LP-TEST-001/${gateway}/assessor/check`);
			assert.equal(
				journey.getCurrentQuestionUrl('assessors', questionUrl),
				`/case/LP-TEST-001/${gateway}/assessor/assessors/${questionUrl}`
			);
		});

		it(`links the ${gateway} assessor question back to the ${gateway} tab`, () => {
			const journey = createJourneyForTest();

			const backLink = journey.getBackLink({ params: { section: 'assessors', question: questionUrl } });

			assert.equal(backLink, `/case/LP-TEST-001/${gateway}`);
		});

		it(`marks the ${gateway} assessor journey as the current journey`, () => {
			const session: Record<string, unknown> = {};

			createJourneyForTest(session);

			assert.equal(session.currentJourney, journeyId);
		});
	}

	it('uses a Continue button on the assessor questions', () => {
		const assessorQuestions = questions as Record<string, any>;

		assert.equal(assessorQuestions.gateway2AssessorsName.viewData?.continueButtonText, 'Continue');
		assert.equal(assessorQuestions.gateway3AssessorsName.viewData?.continueButtonText, 'Continue');
	});
});
describe('createExaminingInspectorJourney', () => {
	const createJourneyForTest = (session: Record<string, unknown> = {}) =>
		createExaminingInspectorJourney(
			{ baseUrl: '/case/LP-TEST-001', params: { reference: 'LP-TEST-001' }, session } as unknown as Request,
			new JourneyResponse(COMMON_CONSTS.EXAMINING_INSPECTOR_JOURNEY_ID, '', {}),
			questions
		);

	it('asks who the inspector is and when they were appointed', () => {
		const journey = createJourneyForTest();

		assert.equal(journey.journeyId, COMMON_CONSTS.EXAMINING_INSPECTOR_JOURNEY_ID);
		assert.equal(journey.sections.length, 1);
		assert.equal(journey.sections[0].segment, COMMON_CONSTS.EXAMINING_INSPECTOR_SECTION);
		assert.deepEqual(
			journey.sections[0].questions.map((question: { fieldName: string }) => question.fieldName),
			['examiningInspector1', 'examiningInspectorAppointmentDate']
		);
		assert.deepEqual(
			journey.sections[0].questions.map((question: { url: string }) => question.url),
			['who-is-the-examining-inspector', 'when-was-the-inspector-appointed']
		);
	});

	it('uses the plan reference as the question page caption', () => {
		const journey = createJourneyForTest();

		assert.equal(journey.sections[0].name, 'LP-TEST-001');
		assert.equal(journey.journeyTemplate, 'views/layouts/forms-question-with-plan-reference.njk');
	});

	it('sends the inspector question on to the confirm page', () => {
		const journey = createJourneyForTest();

		assert.equal(journey.baseUrl, '/case/LP-TEST-001/examination/inspector');
		assert.equal(journey.taskListUrl, '/case/LP-TEST-001/examination/inspector/check');
		assert.equal(
			journey.getCurrentQuestionUrl(COMMON_CONSTS.EXAMINING_INSPECTOR_SECTION, 'who-is-the-examining-inspector'),
			'/case/LP-TEST-001/examination/inspector/inspector/who-is-the-examining-inspector'
		);
	});

	it('links the inspector question back to the examination tab', () => {
		const journey = createJourneyForTest();

		assert.equal(
			journey.getBackLink({
				params: { section: COMMON_CONSTS.EXAMINING_INSPECTOR_SECTION, question: 'who-is-the-examining-inspector' }
			}),
			'/case/LP-TEST-001/examination'
		);
	});

	it('marks the examining inspector journey as the current journey', () => {
		const session: Record<string, unknown> = {};

		createJourneyForTest(session);

		assert.equal(session.currentJourney, COMMON_CONSTS.EXAMINING_INSPECTOR_JOURNEY_ID);
	});
});
