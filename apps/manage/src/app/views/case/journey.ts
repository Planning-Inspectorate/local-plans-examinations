import {
	Journey,
	ManageListSection,
	Section,
	whenQuestionHasAnswer,
	questionsHaveAnswers
} from '@planning-inspectorate/dynamic-forms';
import type { JourneyResponse } from '@planning-inspectorate/dynamic-forms';
import type { Request } from 'express';
import { createLpaOptions } from '../create-a-case/journey.ts';
import { sortGateway3Submissions } from '#util/util.ts';
import { COMMON_CONSTS } from '../../classes/common-consts.ts';
import { sortByDateColumn } from '#util/util.ts';
import {
	questionHasNonEmptyAnswer,
	questionHasEmptyAnswer,
	createGw2DocumentQuestions
} from '../../util/journey-util.ts';
import { EXAMINING_INSPECTOR_FIELDS } from '../../classes/case-field-mappings.ts';
import { NUM_GW3_SUBMISSIONS_QUESTIONS } from '@pins/local-plans-database/src/seed/static-data/ids/document-set.ts';
import { createGateway3DecisionQuestion, createQaInspectorQuestions } from './questions.ts';

type JourneyWithReference = Journey & {
	caseReference: string;
};

export function createOverviewJourney(req: Request, response: JourneyResponse, questions: Record<string, any>) {
	createLpaOptions(response, questions, req);
	const overviewUrl = req.baseUrl + '/overview';

	const journey = new Journey({
		journeyId: COMMON_CONSTS.OVERVIEW_JOURNEY_ID,
		sections: [
			new Section('Overview', 'case-details')
				.addQuestion(questions.caseNotes)
				.addQuestion(questions.planTitle)
				.addQuestion(questions.planType)
				.addQuestion(questions.planBand)
				.addQuestion(questions.checkLpas, Object.assign(new ManageListSection().addQuestion(questions.lpa)))
				.addQuestion(questions.caseOfficer),
			new Section('Contacts', 'contacts')
				.addQuestion(
					questions.checkContactDetails,
					Object.assign(new ManageListSection().addQuestion(questions.contactDetails))
				)
				.addQuestion(questions.programmeOfficerDetails)
				.addQuestion(questions.examinationWebsite)
				.addQuestion(questions.assessorGateway2)
				.addQuestion(questions.assessorGateway3)
				.addQuestion(questions.examiningInspector1)
				.addQuestion(questions.examiningInspector2)
				.addQuestion(questions.examiningInspector3)
				.addQuestion(questions.qaInspector1)
				.addQuestion(questions.qaInspector2)
				.addQuestion(questions.qaInspector3)
		],
		journeyTemplate: 'views/layouts/forms-question.njk',
		taskListTemplate: 'views/layouts/case-overview.njk',
		journeyTitle: 'Manage case',
		returnToListing: false,
		makeBaseUrl: () => req.baseUrl + '/overview',
		initialBackLink: overviewUrl,
		response
	});
	// Embed the csrf token into the journey, so that the case note question can present it when rendering the overview
	(journey as any)._csrf = (req as any).res?.locals?._csrf;
	if (req.session) {
		req.session.currentJourney = COMMON_CONSTS.OVERVIEW_JOURNEY_ID;
	}

	return getBackLinksAndSetReference(journey, overviewUrl, req.params.reference);
}

export function createExaminationHearingJourney(
	req: Request,
	response: JourneyResponse,
	questions: Record<string, any>
) {
	const examinationHearingUrl = req.baseUrl + '/examination/set-up-hearing';
	const examinationUrl = req.baseUrl + '/examination';
	const hearingId = Number(String(req.url).split('-').at(-1));
	const journey = new Journey({
		journeyId: COMMON_CONSTS.EXAMINATION_HEARING_JOURNEY_ID,
		sections: [
			new Section('Hearing', 'hearing')
				.addQuestion(questions[`examinationHearingDateAndTime-${hearingId}`])
				.addQuestion(questions[`examinationHearingExpectedDays-${hearingId}`])
				.addQuestion(questions[`examinationHearingLocationType-${hearingId}`])
				.startMultiQuestionCondition('hearing-location', (response) =>
					questionsHaveAnswers(
						response,
						[
							[questions[`examinationHearingLocationType-${hearingId}`], 'in-person'],
							[questions[`examinationHearingLocationType-${hearingId}`], 'hybrid']
						],
						{ logicalCombinator: 'or' }
					)
				)
				.addQuestion(questions[`examinationHearingLocationKnown-${hearingId}`])
				.addQuestion(questions[`examinationHearingVenueAddress-${hearingId}`])
				.withCondition(whenQuestionHasAnswer(questions[`examinationHearingLocationKnown-${hearingId}`], 'yes'))
				.endMultiQuestionCondition('hearing-location')
				.startMultiQuestionCondition('hearing-remote-meeting', (response) =>
					questionsHaveAnswers(
						response,
						[
							[questions[`examinationHearingLocationType-${hearingId}`], 'remote'],
							[questions[`examinationHearingLocationType-${hearingId}`], 'hybrid']
						],
						{ logicalCombinator: 'or' }
					)
				)
				.addQuestion(questions[`examinationHearingRemoteMeetingLinkKnown-${hearingId}`])
				.addQuestion(questions[`examinationHearingRemoteMeetingLink-${hearingId}`])
				.withCondition(whenQuestionHasAnswer(questions[`examinationHearingRemoteMeetingLinkKnown-${hearingId}`], 'yes'))
				.endMultiQuestionCondition('hearing-remote-meeting')
				.addQuestion(questions[`examinationHearingDuration-${hearingId}`])
				.withCondition(() => false)
				.addQuestion(questions[`examinationHearingEndDate-${hearingId}`])
				.withCondition(() => false)
		],
		taskListUrl: `check-your-answers-${hearingId}`,
		journeyTemplate: 'views/layouts/forms-question.njk',
		taskListTemplate: 'views/layouts/hearing-check-your-answers.njk',
		journeyTitle: 'Set up hearing',
		returnToListing: false,
		makeBaseUrl: () => examinationHearingUrl,
		initialBackLink: examinationUrl,
		response
	});
	let currentHearingAnswers: any | undefined;
	if (req.session.answers) {
		response.answers = req.session.answers;
		const hearingAnswers: object[] = sortByDateColumn(req.session.answers.hearings, 'createdDate');
		currentHearingAnswers = hearingAnswers[hearingId - 1];
	} else {
		// The journey expects the fields to be at the "root" of the answer, so unpack the current workshop answers
		const hearingAnswers: Record<string, any>[] = sortByDateColumn(
			response.answers.hearings as { createdDate: Date; [key: string]: any }[],
			'createdDate'
		) as object[];
		currentHearingAnswers = hearingAnswers[hearingId - 1];
	}
	if (!req.session.answers) {
		req.session.editingFromCheckAnswers = Boolean(currentHearingAnswers?.id);
	}
	if (currentHearingAnswers) {
		Object.entries(currentHearingAnswers).forEach(([key, value]) => {
			response.answers[`${key}-${hearingId}`] = value;
		});
		response.answers[`hearingExpectedDaysKnown-${hearingId}_hearingExpectedDays`] =
			currentHearingAnswers.hearingExpectedDays;
	}
	if (req.session) {
		req.session.currentJourney = COMMON_CONSTS.EXAMINATION_HEARING_JOURNEY_ID;
	}

	const getBackLink = journey.getBackLink.bind(journey); // overide back links for hearing duration + end date
	journey.getBackLink = (options: Parameters<Journey['getBackLink']>[0]) => {
		if (
			options.params.question.startsWith('examination-hearing-duration-') ||
			options.params.question.startsWith('examination-hearing-end-date-')
		) {
			return examinationUrl;
		}

		return getBackLink(options);
	};

	const redirectToNextQuestion = journey.redirectToNextQuestion.bind(journey); // overide next question for hearing duration + end date (stops it going to CYA when submit is clicked)
	journey.redirectToNextQuestion = (res, params, manageListQuestion) => {
		if (res.locals.redirectToExamination) {
			return res.redirect(examinationUrl);
		}
		return redirectToNextQuestion(res, params, manageListQuestion);
	};

	return journey;
}

export function createGateway3Journey(req: Request, response: JourneyResponse, questions: Record<string, any>) {
	const gateway3Url = req.baseUrl + '/gateway-3';
	const submissionData = Array.isArray(response.answers.submissions) ? response.answers.submissions : null;
	if (!submissionData) {
		throw Error('submissionData is null');
	}

	const submissionSections =
		submissionData.length <= 1
			? [
					new Section('Gateway 3 submission', 'gateway-3-submission-1')
						.addQuestion(questions['gateway3DocumentsCheck-1'])
						.addQuestion(questions['gateway3Decision-1'])
				]
			: sortGateway3Submissions(submissionData).map((_, index) => {
					const rowId = index + 1;
					return new Section(`Gateway 3 submission ${rowId}`, `gateway-3-submission-${rowId}`)
						.addQuestion(questions[`gateway3DocumentsCheck-${rowId}`])
						.addQuestion(questions[`gateway3Decision-${rowId}`]);
				});

	const journey = new Journey({
		journeyId: COMMON_CONSTS.GATEWAY_3_JOURNEY_ID,
		sections: [
			new Section('Gateway 3', 'gateway-3')
				.addQuestion(questions.gateway3ExpectedDate)
				.addQuestion(questions.gateway3ActualDate)
				.addQuestion(questions.gateway3AssessorDateOfAppointment)
				.addQuestion(questions.programmeOfficerDetails)
				.addQuestion(questions.examinationWebsite),
			...submissionSections
		],
		journeyTemplate: 'views/layouts/forms-question.njk',
		taskListTemplate: 'views/layouts/case-overview.njk',
		journeyTitle: 'Gateway 3',
		returnToListing: false,
		makeBaseUrl: () => gateway3Url,
		initialBackLink: gateway3Url,
		response
	});
	if (req.session) {
		req.session.currentJourney = COMMON_CONSTS.GATEWAY_3_JOURNEY_ID;
	}

	return getBackLinksAndSetReference(journey, gateway3Url, req.params.reference);
}

export function createGateway3ReportJourney(req: Request, response: JourneyResponse, questions: Record<string, any>) {
	const gateway3ReportUrl = req.baseUrl + '/gateway-3-report';
	const submissionData = Array.isArray(response.answers.submissions) ? response.answers.submissions : null;
	if (!submissionData) {
		throw Error('submissionData is null');
	}
	const submissionId = Number(String(req.params.question).split('-').at(-1));
	const pageCaption = `${(req.params.reference as string).replace('-', '/')} - Gateway 3, submission ${submissionId}`;
	const decisionQuestion = createGateway3DecisionQuestion(submissionId, pageCaption);

	return new Journey({
		journeyId: COMMON_CONSTS.GATEWAY_3_REPORT_JOURNEY_ID,
		sections: [
			new Section('Gateway 3 report', `gateway-3-submission-${submissionId}`)
				.addQuestion(decisionQuestion)
				.addQuestion(questions[`gateway3Documents-${submissionId}`])
		],
		journeyTemplate: 'views/layouts/forms-question.njk',
		taskListTemplate: 'views/layouts/forms-check-your-answers.njk',
		taskListUrl: 'gateway-3',
		journeyTitle: 'Gateway 2',
		returnToListing: false,
		makeBaseUrl: () => gateway3ReportUrl,
		initialBackLink: gateway3ReportUrl,
		response
	});
}

export function createGateway2WorkshopJourney(req: Request, response: JourneyResponse, questions: Record<string, any>) {
	const gateway2WorkshopUrl = req.baseUrl + '/gateway-2/set-up-workshop';
	const gateway2Url = req.baseUrl + '/gateway-2';
	const workshopId = Number(String(req.url).split('-').at(-1));

	const journey = new Journey({
		journeyId: COMMON_CONSTS.GATEWAY_2_WORKSHOP_JOURNEY_ID,
		sections: [
			new Section('Workshop', 'workshop')
				.addQuestion(questions[`gateway2WorkshopDateAndTime-${workshopId}`])
				.addQuestion(questions[`gateway2WorkshopExpectedDays-${workshopId}`])
				.addQuestion(questions[`gateway2WorkshopLocationType-${workshopId}`])
				.startMultiQuestionCondition('workshop-location', (response) =>
					questionsHaveAnswers(
						response,
						[
							[questions[`gateway2WorkshopLocationType-${workshopId}`], 'in-person'],
							[questions[`gateway2WorkshopLocationType-${workshopId}`], 'hybrid']
						],
						{ logicalCombinator: 'or' }
					)
				)
				.addQuestion(questions[`gateway2WorkshopLocationKnown-${workshopId}`])
				.addQuestion(questions[`gateway2WorkshopVenueAddress-${workshopId}`])
				.withCondition(whenQuestionHasAnswer(questions[`gateway2WorkshopLocationKnown-${workshopId}`], 'yes'))
				.endMultiQuestionCondition('workshop-location')
				.startMultiQuestionCondition('remote-meeting', (response) =>
					questionsHaveAnswers(
						response,
						[
							[questions[`gateway2WorkshopLocationType-${workshopId}`], 'remote'],
							[questions[`gateway2WorkshopLocationType-${workshopId}`], 'hybrid']
						],
						{ logicalCombinator: 'or' }
					)
				)
				.addQuestion(questions[`gateway2RemoteMeetingLinkKnown-${workshopId}`])
				.addQuestion(questions[`gateway2RemoteMeetingLink-${workshopId}`])
				.withCondition(whenQuestionHasAnswer(questions[`gateway2RemoteMeetingLinkKnown-${workshopId}`], 'yes'))
				.endMultiQuestionCondition('remote-meeting')
		],
		taskListUrl: `check-your-answers-${workshopId}`,
		journeyTemplate: 'views/layouts/forms-question.njk',
		taskListTemplate: 'views/layouts/workshop-check-your-answers.njk',
		journeyTitle: 'Set up workshop',
		returnToListing: false,
		makeBaseUrl: () => gateway2WorkshopUrl,
		initialBackLink: gateway2Url,
		response
	});
	let currentWorkshopAnswers: any | undefined;
	if (req.session.answers) {
		response.answers = req.session.answers;
		const workshopAnswers: object[] = sortByDateColumn(req.session.answers.workshops, 'createdDate');
		currentWorkshopAnswers = workshopAnswers[workshopId - 1];
	} else {
		// The journey expects the fields to be at the "root" of the answer, so unpack the current workshop answers
		const workshopAnswers: Record<string, any>[] = sortByDateColumn(
			response.answers.workshops as { createdDate: Date; [key: string]: any }[],
			'createdDate'
		) as object[];
		currentWorkshopAnswers = workshopAnswers[workshopId - 1];
	}
	if (currentWorkshopAnswers) {
		Object.entries(currentWorkshopAnswers).forEach(([key, value]) => {
			response.answers[`${key}-${workshopId}`] = value;
			//response.answers[key] = value
		});
		response.answers[`workshopExpectedDaysKnown-${workshopId}_workshopExpectedDays`] =
			currentWorkshopAnswers.workshopExpectedDays;
	}
	if (req.session) {
		req.session.currentJourney = COMMON_CONSTS.GATEWAY_2_WORKSHOP_JOURNEY_ID;
	}
	return journey;
}

export function createGateway2Journey(req: Request, response: JourneyResponse, questions: Record<string, any>) {
	const gateway2Url = req.baseUrl + '/gateway-2';

	//Hide the report upload and management
	questions.gateway2Report.taskList = false;
	questions.gateway2ReportManage.taskList = false;
	console.log(questions.reportIssuedDate, 'here324', response);

	// View link override
	questions.reportIssuedDate.actionLink = {
		href: `${gateway2Url}/report/${questions.gateway2ReportManage.url}`,
		text: response.answers.reportIssuedDate ? 'View' : 'Add'
	};

	const gateway2DocumntUrl = req.baseUrl + '/gateway-2/gateway2Documents';
	const timetableUrl = req.baseUrl + '/timetable';

	const gateway2ReportManageUrl = `${gateway2Url}/report/${questions.gateway2ReportManage.url}`;

	const backUrl =
		COMMON_CONSTS.GATEWAY_2_DOCUMENT_QUESTIONS.includes(String(req.params.question)) ||
		String(req.params.question) === String(questions.digitalSupportingMaterial.url)
			? gateway2DocumntUrl
			: String(req.params.question) === String(questions.gateway2Report.url)
				? gateway2ReportManageUrl
				: String(req.query.returnTo) === 'timetable'
					? timetableUrl
					: gateway2Url;

	const gateway2Section = new Section('Gateway 2', 'gateway-2')
		.addQuestion(questions.gateway2ExpectedDate)
		.addQuestion(questions.gateway2ActualDate)
		.addQuestion(questions.gateway2Documents)
		.addQuestion(questions.assessorDateOfAppointment);

	createGw2DocumentQuestions(questions).forEach((question) => {
		gateway2Section.addQuestion(question).withCondition(() => false);
	});
	gateway2Section.addQuestion(questions.digitalSupportingMaterial).withCondition(() => false);
	const journey = new Journey({
		journeyId: COMMON_CONSTS.GATEWAY_2_JOURNEY_ID,
		sections: [
			gateway2Section,
			new Section('Workshop', 'workshop').addQuestion(questions.gateway2WorkshopDocuments),
			new Section('Gateway 2 report', 'report')
				.addQuestion(questions.gateway2ReportManage)
				.addQuestion(questions.gateway2Report)
				.addQuestion(questions.reportIssuedDate)
				.addQuestion(questions.reportPublishedDate)
		],
		journeyTemplate: 'views/layouts/forms-question.njk',
		taskListTemplate: 'views/layouts/case-overview.njk',
		journeyTitle: 'Gateway 2',
		returnToListing: false,
		makeBaseUrl: () => gateway2Url,
		initialBackLink: gateway2Url,
		response
	});
	if (!response.answers.workshops) {
		throw Error('workshops property missing from answers for gateway2 journey');
	}
	const sortedWorkshops = sortByDateColumn(response.answers.workshops as { [key: string]: any }[], 'createdDate');

	response.answers.workshops = sortedWorkshops;
	if (req.session) {
		req.session.currentJourney = COMMON_CONSTS.GATEWAY_2_JOURNEY_ID;
		if (req.session.answers) {
			delete req.session.answers;
		}
	}
	return getBackLinksAndSetReference(journey, backUrl, req.params.reference);
}

export function createGateway1Journey(req: Request, response: JourneyResponse, questions: Record<string, any>) {
	const gateway1Url = req.baseUrl + '/gateway-1';

	const journey = new Journey({
		journeyId: COMMON_CONSTS.GATEWAY_1_JOURNEY_ID,
		sections: [
			new Section('Gateway 1', 'gateway-1')
				.addQuestion(questions.noticeOfIntentionPublishDate)
				.addQuestion(questions.gateway1ExpectedDate)
				.addQuestion(questions.gateway1ActualDate)
				.addQuestion(questions.slaSentDate)
				.addQuestion(questions.signedSla)
				.addQuestion(questions.slaReceivedDate)
				.addQuestion(questions.dsaCheck)
		],
		journeyTemplate: 'views/layouts/forms-question.njk',
		taskListTemplate: 'views/layouts/case-overview.njk',
		journeyTitle: 'Gateway 1',
		returnToListing: false,
		makeBaseUrl: () => gateway1Url,
		initialBackLink: gateway1Url,
		response
	});
	if (req.session) {
		req.session.currentJourney = COMMON_CONSTS.GATEWAY_1_JOURNEY_ID;
	}
	return getBackLinksAndSetReference(journey, gateway1Url, req.params.reference);
}

export function createExaminationJourney(req: Request, response: JourneyResponse, questions: Record<string, any>) {
	const examinationUrl = req.baseUrl + '/examination';
	const reportUploaded =
		Array.isArray(response.answers.examinationReport) && response.answers.examinationReport.length > 0;
	const returnToCheck = req.query?.returnTo === 'check';
	const reportIssued =
		Boolean(response.answers.soundUnsoundDate) &&
		(!returnToCheck || req.session?.examinationReportReturnToManage === true);

	questions.examinationReport.actionLink = reportUploaded
		? { href: `${examinationUrl}/outcome/${questions.examinationReportManage.url}`, text: 'Manage' }
		: { href: `${examinationUrl}/outcome/${questions.isSound.url}`, text: 'Add' };

	const pauseSection = new Section('Pause examination', 'pause-examination');
	const pauseData = Array.isArray(response.answers.planPauseHistory) ? response.answers.planPauseHistory : [];
	for (let i = 1; i <= pauseData.length; i++) {
		pauseSection.addQuestion(questions[`examinationPauseStartDate-${i}`]);
		pauseSection.addQuestion(questions[`examinationPauseDetail-${i}`]);
		pauseSection.addQuestion(questions[`examinationPauseEndDate-${i}`]);
		pauseSection
			.addQuestion(questions[`examinationRestartDetail-${i}`])
			.withCondition((response) => questionHasNonEmptyAnswer(response, questions[`examinationPauseEndDate-${i}`]));
	}
	if (pauseData.length == 0) {
		pauseSection.addQuestion(questions['examinationPauseStartDate-1']).withCondition(() => false);
		pauseSection.addQuestion(questions['examinationPauseDetail-1']).withCondition(() => false);
		pauseSection.addQuestion(questions['examinationPauseEndDate-1']).withCondition(() => false);
		pauseSection.addQuestion(questions['examinationRestartDetail-1']).withCondition(() => false);
	}

	const journey = new Journey({
		journeyId: COMMON_CONSTS.EXAMINATION_JOURNEY_ID,
		sections: [
			new Section('Examination', 'examination')
				.addQuestion(questions.expectedSubmissionForExaminationDate)
				.addQuestion(questions.submissionForExaminationDate)
				.addQuestion(questions.programmeOfficerDetailsExam)
				.addQuestion(questions.examinationWebsite)
				.addQuestion(questions.examinationDocumentsCheck),
			// LP-1018: the legacy Examining Inspector 1-3 slot questions are not part of the
			// examination journey any more - the appointed inspectors are listed by the
			// add/remove journey block (see case-overview.njk), which needs this section to
			// exist so it renders under the Inspectors heading. The slot questions remain on
			// the overview journey's Contacts section, where they edit the same
			// ExaminingInspector table records.
			new Section('Inspectors', 'inspectors'),
			new Section('Hearings', 'hearings').addQuestion(questions.miqs),
			new Section('Letters', 'letters')
				.addQuestion(questions.letterSentToMHCLGDate)
				.addQuestion(questions.letterIssueDate),
			new Section('QA', 'QA')
				.addQuestion(questions.qaDateExam)
				.addQuestion(questions.sentToPanelDateExam)
				.addQuestion(questions.panelResponseSentToInspectorExam),
			new Section('Fact Check', 'fact-check')
				.addQuestion(questions.factCheckDateReceivedFromInspectorExam)
				.addQuestion(questions.factCheckDueDateExam)
				.addQuestion(questions.factCheckReceivedBackFromLPADateExam),
			new Section('Outcome', 'outcome')
				.addQuestion(questions.isSoundNavigation)
				.addQuestion(questions.examinationReport)
				.addQuestion(questions.examinationReportManage)
				.startMultiQuestionCondition('report-uploaded', () => reportUploaded)
				.addQuestion(questions.soundUnsoundDateOutcome)
				.addQuestion(questions.isSoundOutcome)
				.addQuestion(questions.adoptionDateOutcome)
				.addQuestion(questions.approvedForCILDateOutcome)
				.endMultiQuestionCondition('report-uploaded'),
			pauseSection
		],
		journeyTemplate: 'views/layouts/forms-question.njk',
		taskListTemplate: 'views/layouts/case-overview.njk',
		journeyTitle: 'Examination',
		returnToListing: false,
		makeBaseUrl: () => examinationUrl,
		initialBackLink: examinationUrl,
		response
	});

	if (response.answers.hearings) {
		const sortedHearings = sortByDateColumn(
			response.answers.hearings as { createdDate: Date; [key: string]: any }[],
			'createdDate'
		);

		response.answers.hearings = sortedHearings;
	}

	const sortedPauses = sortByDateColumn(pauseData as { [key: string]: any }[], 'createdAt');

	response.answers.planPauseHistory = sortedPauses;
	if (req.session) {
		req.session.currentJourney = COMMON_CONSTS.EXAMINATION_JOURNEY_ID;
		if (req.session.answers) {
			delete req.session.answers;
		}
	}
	return getBackLinksAndSetReference(journey, examinationUrl, req.params.reference, (params) =>
		params.section === 'outcome' && params.question === questions.examinationReport.url
			? `${examinationUrl}/outcome/${reportIssued ? questions.examinationReportManage.url : questions.isSound.url}${returnToCheck && !reportIssued ? '?returnTo=check' : ''}`
			: undefined
	);
}

export function createExaminationPauseJourney(req: Request, response: JourneyResponse, questions: Record<string, any>) {
	const examinationUrl = req.baseUrl + '/examination';
	const examinationPauseUrl = req.baseUrl + '/examination-pause';
	const pauseId = Number(String(req.url).split('-').at(-1));
	const currentQuestion = String(req.params.question);
	const shouldShowPauseDetailsQuestion = !currentQuestion || currentQuestion.startsWith('examination-pause-details');
	const shouldShowPauseEndQuestion = !currentQuestion || currentQuestion.startsWith('examination-pause-end-date');

	const journey = new Journey({
		journeyId: COMMON_CONSTS.EXAMINATION_PAUSE_JOURNEY_ID,
		sections: [
			new Section('Pause examination', 'pause-examination')
				.addQuestion(questions[`examinationPauseStartDate-${pauseId}`])
				.addQuestion(questions[`examinationPauseDetail-${pauseId}`])
				.withCondition(
					(response) =>
						shouldShowPauseDetailsQuestion ||
						questionHasEmptyAnswer(response, questions[`examinationPauseDetail-${pauseId}`])
				)
				.addQuestion(questions[`examinationPauseEndDate-${pauseId}`])
				.withCondition(() => shouldShowPauseEndQuestion)
				.addQuestion(questions[`examinationRestartDetail-${pauseId}`])
				.withCondition(
					(response) =>
						shouldShowPauseEndQuestion &&
						questionHasEmptyAnswer(response, questions[`examinationRestartDetail-${pauseId}`])
				)
		],
		journeyTemplate: 'views/layouts/forms-question.njk',
		taskListTemplate: 'views/layouts/case-overview.njk',
		journeyTitle: 'Pause examination',
		returnToListing: false,
		makeBaseUrl: () => examinationPauseUrl,
		initialBackLink: examinationUrl,
		response
	});
	let currentPauseAnswers: any | undefined;
	if (req.session.answers) {
		response.answers = req.session.answers;
		const pauseAnswers: object[] = sortByDateColumn(req.session.answers.planPauseHistory, 'createdAt');
		currentPauseAnswers = pauseAnswers[pauseId - 1];
	} else {
		// The journey expects the fields to be at the "root" of the answer, so unpack the current examination pause answers
		const pauseAnswers: Record<string, any>[] = sortByDateColumn(
			response.answers.planPauseHistory as { createdDate: Date; [key: string]: any }[],
			'createdAt'
		) as object[];
		currentPauseAnswers = pauseAnswers[pauseId - 1];
	}
	if (currentPauseAnswers) {
		Object.entries(currentPauseAnswers).forEach(([key, value]) => {
			response.answers[`${key}-${pauseId}`] = value;
		});
	}
	if (req.session) {
		req.session.currentJourney = COMMON_CONSTS.EXAMINATION_PAUSE_JOURNEY_ID;
	}
	return getBackLinksAndSetReference(journey, examinationUrl, req.params.reference, ({ question }) => {
		if (String(question).startsWith('examination-pause-details-')) {
			return `${examinationPauseUrl}/pause-examination/examination-pause-start-date-${pauseId}`;
		}
		if (String(question).startsWith('examination-pause-restart-details-')) {
			return `${examinationPauseUrl}/pause-examination/examination-pause-end-date-${pauseId}`;
		}
		return undefined;
	});
}

export function createTimetableJourney(req: Request, response: JourneyResponse, questions: Record<string, any>) {
	const timetableUrl = req.baseUrl + '/timetable';
	const pauseData = Array.isArray(response.answers.planPauseHistory) ? response.answers.planPauseHistory : [];
	const sortedPauses = sortByDateColumn(pauseData as { [key: string]: any }[], 'createdAt');
	const latestPause = sortedPauses.at(-1);

	const gateway2Url = req.baseUrl + `/${COMMON_CONSTS.GATEWAY_2_JOURNEY_ID}`;

	// Hide the G2 report management
	questions.gateway2ReportManage.taskList = false;

	//override action
	questions.reportIssuedDate.actionLink = {
		href: `${gateway2Url}/report/${questions.gateway2ReportManage.url}?returnTo=timetable`,
		text: 'View'
	};

	const factCheckSection = new Section('Fact Check', 'fact-check')
		.addQuestion(questions.factCheckDateReceivedFromInspector)
		.addQuestion(questions.factCheckDueDate)
		.addQuestion(questions.factCheckActualDate)
		.addQuestion(questions.factCheckReceivedBackFromLPADate)
		.addQuestion(questions.finalReportIssueDate);

	if (latestPause) {
		const latestPauseId = sortedPauses.length;
		response.answers[`planPauseDate-${latestPauseId}`] = latestPause.planPauseDate;
		response.answers[`planPauseEndDate-${latestPauseId}`] = latestPause.planPauseEndDate;
		factCheckSection.addQuestion(questions[`examinationPauseStartDate-${latestPauseId}`]);
		if (latestPause.planPauseEndDate) {
			factCheckSection.addQuestion(questions[`examinationPauseEndDate-${latestPauseId}`]);
		}
	}

	const journey = new Journey({
		journeyId: COMMON_CONSTS.TIMETABLE_JOURNEY_ID,
		sections: [
			new Section('Timetable', 'timetable').addQuestion(questions.noticeOfIntentionPublishDate),
			new Section('Gateway 1', 'gateway-1')
				.addQuestion(questions.gateway1ExpectedDate)
				.addQuestion(questions.gateway1ActualDate)
				.addQuestion(questions.slaSentDate)
				.addQuestion(questions.slaReceivedDate),
			new Section('Gateway 2', 'gateway-2')
				.addQuestion(questions.gateway2ExpectedDate)
				.addQuestion(questions.gateway2ActualDate)
				.addQuestion(questions.gateway2WorkshopDates)
				.addQuestion(questions.reportIssuedDate)
				.addQuestion(questions.gateway2ReportManage)
				.addQuestion(questions.reportPublishedDate),
			new Section('Gateway 3', 'gateway-3')
				.addQuestion(questions.timetableGateway3ExpectedDate)
				.addQuestion(questions.timetableGateway3ActualDate)
				.addQuestion(questions.timetableGateway3CompletionDate),
			new Section('Examination', 'examination')
				.addQuestion(questions.expectedSubmissionForExaminationDate)
				.addQuestion(questions.submissionForExaminationDate)
				.addQuestion(questions.hearingDates)
				.addQuestion(questions.letterSentToMHCLGDate)
				.addQuestion(questions.letterIssueDate),
			new Section('QA', 'QA')
				.addQuestion(questions.qaDate)
				.addQuestion(questions.sentToPanelDate)
				.addQuestion(questions.panelResponseSentToInspector),
			factCheckSection
				.addQuestion(questions.withdrawnDate)
				.addQuestion(questions.isSound)
				.addQuestion(questions.soundUnsoundDate)
				.addQuestion(questions.adoptionDate)
				.addQuestion(questions.approvedForCILDate)
		],
		journeyTemplate: 'views/layouts/forms-question.njk',
		taskListTemplate: 'views/layouts/case-overview.njk',
		journeyTitle: 'Timetable',
		returnToListing: false,
		makeBaseUrl: () => timetableUrl,
		initialBackLink: timetableUrl,
		response
	});
	return getBackLinksAndSetReference(journey, timetableUrl, req.params.planReference);
}

function getBackLinksAndSetReference(
	journey: Journey,
	overviewUrl: string,
	caseReference: string | string[],
	backLinkOverride: (params: Record<string, string | string[] | undefined>) => string | undefined = () => undefined
): Journey {
	const getBackLink = journey.getBackLink.bind(journey);
	const caseJourney = journey as JourneyWithReference;
	caseJourney.caseReference = Array.isArray(caseReference) ? caseReference[0] : caseReference;

	journey.getBackLink = (options: Parameters<Journey['getBackLink']>[0]) => {
		const { params, manageListQuestion } = options;
		const isManageListStep = Boolean(params.manageListAction || params.manageListItemId || params.manageListQuestion);

		const override = backLinkOverride(params);
		if (override) {
			return override;
		}

		if (!manageListQuestion && !isManageListStep) {
			return overviewUrl;
		}

		return getBackLink(options);
	};

	return journey;
}

export function createDeleteCaseJourney(req: Request, response: JourneyResponse, questions: Record<string, any>) {
	const overviewUrl = req.baseUrl + '/overview';

	const journey = new Journey({
		journeyId: COMMON_CONSTS.DELETE_CASE_JOURNEY_ID,
		sections: [new Section('Delete case', COMMON_CONSTS.DELETE_CASE_SECTION).addQuestion(questions.deleteCaseWhy)],
		taskListUrl: `${COMMON_CONSTS.DELETE_CASE_SECTION}/check`,
		journeyTemplate: 'views/layouts/forms-question.njk',
		taskListTemplate: 'views/layouts/delete-case-check.njk',
		journeyTitle: 'Delete case',
		returnToListing: false,
		makeBaseUrl: () => req.baseUrl,
		initialBackLink: overviewUrl,
		response
	});
	if (req.session) {
		req.session.currentJourney = COMMON_CONSTS.DELETE_CASE_JOURNEY_ID;
	}

	return journey;
}

type AssessorJourneyOptions = {
	journeyId: string;
	gatewayPath: string;
	journeyTitle: string;
	question: any;
};

/**
 * The add assessor journey for a gateway tab. It only holds the "Who is the Gateway X assessor?" question:
 * the answer is kept in the session and saved from the "Confirm and send notification" page (see assessor.ts).
 */
function createAssessorJourney(
	req: Request,
	response: JourneyResponse,
	{ journeyId, gatewayPath, journeyTitle, question }: AssessorJourneyOptions
) {
	const gatewayUrl = `${req.baseUrl}/${gatewayPath}`;

	const journey = new Journey({
		journeyId,
		sections: [new Section('Assessors', 'assessors').addQuestion(question)],
		// after answering the question, go to the "Confirm and send notification" page
		taskListUrl: 'check',
		journeyTemplate: 'views/layouts/forms-question.njk',
		taskListTemplate: 'views/layouts/forms-check-your-answers.njk',
		journeyTitle,
		returnToListing: false,
		makeBaseUrl: () => `${gatewayUrl}/assessor`,
		initialBackLink: gatewayUrl,
		response
	});

	if (req.session) {
		req.session.currentJourney = journeyId;
	}
	return getBackLinksAndSetReference(journey, gatewayUrl, req.params.reference);
}

export function createGateway2AssessorJourney(req: Request, response: JourneyResponse, questions: Record<string, any>) {
	return createAssessorJourney(req, response, {
		journeyId: COMMON_CONSTS.GATEWAY_2_ASSESSOR_JOURNEY_ID,
		gatewayPath: COMMON_CONSTS.GATEWAY_2_JOURNEY_ID,
		journeyTitle: 'Gateway 2 assessors',
		question: questions.gateway2AssessorsName
	});
}

export function createGateway3AssessorJourney(req: Request, response: JourneyResponse, questions: Record<string, any>) {
	return createAssessorJourney(req, response, {
		journeyId: COMMON_CONSTS.GATEWAY_3_ASSESSOR_JOURNEY_ID,
		gatewayPath: COMMON_CONSTS.GATEWAY_3_JOURNEY_ID,
		journeyTitle: 'Gateway 3 assessors',
		question: questions.gateway3AssessorsName
	});
}

/**
 * The add QA inspector journey for the examination tab's QA section. Answers are kept in
 * the session and saved from the "Confirm QA inspector details" page (see qa-inspector.ts).
 */
export function createQaInspectorJourney(req: Request, response: JourneyResponse, questions: Record<string, any>) {
	const examinationUrl = `${req.baseUrl}/examination`;
	const qaInspectorUrl = `${examinationUrl}/${COMMON_CONSTS.QA_INSPECTOR_BASE_PATH}`;
	// LPBO-478 QA fix: show the plan reference as the page caption above each question
	const planReference = typeof req.params.reference === 'string' ? req.params.reference : '';
	const qaQuestions: Record<string, any> = createQaInspectorQuestions(planReference);
	// keep the inspector options loaded into the shared question for this request
	qaQuestions.qaInspectorName.options = questions.qaInspectorName.options;

	const journey = new Journey({
		journeyId: COMMON_CONSTS.QA_INSPECTOR_JOURNEY_ID,
		sections: [
			new Section('QA inspector', COMMON_CONSTS.QA_INSPECTOR_SECTION)
				.addQuestion(qaQuestions.qaInspectorName)
				.addQuestion(qaQuestions.qaInspectorAppointmentDate)
		],
		// after answering the questions, go to the "Confirm QA inspector details" page
		taskListUrl: 'check',
		journeyTemplate: 'views/layouts/forms-question.njk',
		taskListTemplate: 'views/layouts/forms-check-your-answers.njk',
		journeyTitle: 'QA inspector',
		returnToListing: false,
		makeBaseUrl: () => qaInspectorUrl,
		initialBackLink: examinationUrl,
		response
	});

	if (req.session) {
		req.session.currentJourney = COMMON_CONSTS.QA_INSPECTOR_JOURNEY_ID;
	}
	return getBackLinksAndSetReference(journey, examinationUrl, req.params.reference);
}

export function createExaminingInspectorJourney(
	req: Request,
	response: JourneyResponse,
	questions: Record<string, any>
) {
	const examinationUrl = `${req.baseUrl}/${COMMON_CONSTS.EXAMINATION_JOURNEY_ID}`;
	const inspectorUrl = `${examinationUrl}/${COMMON_CONSTS.EXAMINING_INSPECTOR_BASE_PATH}`;
	// dynamic-forms renders the section name as the page caption above the question
	// heading, so the plan reference is used as the section name
	const planReference = typeof req.params.reference === 'string' && req.params.reference ? req.params.reference : '';

	const journey = new Journey({
		journeyId: COMMON_CONSTS.EXAMINING_INSPECTOR_JOURNEY_ID,
		sections: [
			// the inspector question and the appointment date question; the date is
			// auto-populated with today's date on the confirm page and can be changed
			// there, so the journey goes straight to the check page after the inspector
			// is saved
			new Section(planReference || 'Inspectors', COMMON_CONSTS.EXAMINING_INSPECTOR_SECTION)
				.addQuestion(questions.examiningInspectorExam)
				.addQuestion(questions.examiningInspectorAppointmentDateExam)
		],
		// after answering the questions, go to the "Confirm and send notification" page
		taskListUrl: 'check',
		journeyTemplate: 'views/layouts/forms-question-with-plan-reference.njk',
		taskListTemplate: 'views/layouts/forms-check-your-answers.njk',
		journeyTitle: 'Examining inspector',
		returnToListing: false,
		makeBaseUrl: () => inspectorUrl,
		initialBackLink: examinationUrl,
		response
	});

	if (req.session) {
		req.session.currentJourney = COMMON_CONSTS.EXAMINING_INSPECTOR_JOURNEY_ID;
	}
	return getBackLinksAndSetReference(journey, examinationUrl, req.params.reference);
}

const overviewQuestionNames = new Set<string>([
	'planTitle',
	'planType',
	'checkLpas',
	'caseOfficer',
	'planBand',
	'checkContactDetails',
	'programmeOfficerDetails',
	'examinationWebsite',
	'assessorGateway2',
	'assessorGateway3',
	...EXAMINING_INSPECTOR_FIELDS,
	'qaInspector1',
	'qaInspector2',
	'qaInspector3'
]);

const gateway1QuestionNames = new Set<string>([
	'noticeOfIntentionPublishDate',
	'gateway1ExpectedDate',
	'gateway1ActualDate',
	'slaSentDate',
	'signedSla',
	'slaReceivedDate',
	'dsaCheck'
]);

const gateway2QuestionNames = new Set<string>([
	'gateway2ExpectedDate',
	'gateway2ActualDate',
	'gateway2AssessorsName',
	'assessorDateOfAppointment',
	'gateway2Report',
	'gateway2WorkshopDocuments',
	'workshops',
	'gateway2CoverLetter',
	'localPlanTimetable',
	'projectInitiationDocument',
	'draftStatementOfCompliance',
	'noticeOfIntention',
	'gateway1SelfAssessment',
	'consultationOnProposedContent',
	'draftStatementOfSoundness',
	'scopingConsultationDocuments',
	'consultationSummaryFeedbackScoping',
	'consultationSummaryProposedContent',
	'evidenceOnEngagement',
	'planContent',
	'evidenceAndProgress',
	'latestPoliciesMap',
	'digitalSupportingMaterial'
]);

const gateway3QuestionNames = new Set<string>([
	'gateway3ExpectedDate',
	'gateway3ActualDate',
	'gateway3AssessorsName',
	'gateway3AssessorDateOfAppointment',
	'programmeOfficerDetails',
	'examinationWebsite',
	...Array.from(
		// Gateway 3 submission questions
		{ length: NUM_GW3_SUBMISSIONS_QUESTIONS },
		() => ['gateway3DocumentsCheck', 'gateway3Documents', 'gateway3Decision', 'gateway3CompletionDate']
	)
		.flat()
		.map((item, index) => `${item}-${Math.trunc(index / 4) + 1}`)
]);

const examinationQuestionNames = new Set<string>([
	'expectedSubmissionForExaminationDate',
	'submissionForExaminationDate',
	'programmeOfficerDetailsExam',
	...EXAMINING_INSPECTOR_FIELDS,
	'examiningInspectorAppointmentDate',
	'letterSentToMHCLGDate',
	'letterIssueDate',
	'qaDate',
	'qaInspector1',
	'qaInspector2',
	'qaInspector3',
	'sentToPanelDate',
	'panelResponseSentToInspector',
	'qaDateExam',
	'sentToPanelDateExam',
	'panelResponseSentToInspectorExam',
	'factCheckDateReceivedFromInspector',
	'factCheckDueDate',
	'factCheckActualDate',
	'factCheckReceivedBackFromLPADate',
	'factCheckDateReceivedFromInspectorExam',
	'factCheckDueDateExam',
	'factCheckReceivedBackFromLPADateExam',
	'finalReportIssueDate',
	'withdrawnDate',
	'isSound',
	'soundUnsoundDate',
	'adoptionDate',
	'approvedForCILDate',
	'examinationReport',
	'miqs'
]);

const qaInspectorQuestionNames = new Set<string>(['qaInspectorName', 'qaInspectorAppointmentDate']);

export const journeyQuestions = {
	[COMMON_CONSTS.OVERVIEW_JOURNEY_ID]: overviewQuestionNames,
	[COMMON_CONSTS.GATEWAY_1_JOURNEY_ID]: gateway1QuestionNames,
	[COMMON_CONSTS.GATEWAY_2_JOURNEY_ID]: gateway2QuestionNames,
	[COMMON_CONSTS.GATEWAY_2_ASSESSOR_JOURNEY_ID]: gateway2QuestionNames,
	[COMMON_CONSTS.GATEWAY_3_ASSESSOR_JOURNEY_ID]: gateway3QuestionNames,
	[COMMON_CONSTS.GATEWAY_3_JOURNEY_ID]: gateway3QuestionNames,
	[COMMON_CONSTS.GATEWAY_3_REPORT_JOURNEY_ID]: gateway3QuestionNames,
	[COMMON_CONSTS.EXAMINATION_JOURNEY_ID]: examinationQuestionNames,
	[COMMON_CONSTS.EXAMINATION_HEARING_JOURNEY_ID]: examinationQuestionNames,
	[COMMON_CONSTS.EXAMINATION_PAUSE_JOURNEY_ID]: examinationQuestionNames,
	[COMMON_CONSTS.QA_INSPECTOR_JOURNEY_ID]: qaInspectorQuestionNames
};
