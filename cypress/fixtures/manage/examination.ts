import type { SeedCyOptions } from '../../../packages/database/src/seed/seed-cy.ts';
import { GATEWAY_3_DECISION_ID } from '../../../packages/database/src/seed/static-data/ids/case.ts';

export const hearingDateAndTime = {
	date: { day: '7', month: '11', year: '2026' },
	time: { hour: '10', minute: '30' },
	display: '7 November 2026',
	updatedDate: { day: '8', month: '11', year: '2026' },
	updatedTime: { hour: '11', minute: '45' },
	updatedDisplay: '8 November 2026'
};

export const seededExaminationHearing = {
	createdDate: '2026-10-01T12:00:00.000Z',
	hearingDate: '2026-11-07T00:00:00.000Z',
	hearingTime: '10:30',
	hearingExpectedDaysKnown: 'no',
	hearingLocationType: 'remote',
	hearingRemoteMeetingLinkKnown: 'yes',
	hearingRemoteMeetingLink: 'hearing 1 remote meeting link'
};

// seed-cy.ts sets expectedSubmissionDate to `now` at seed time
// unlike a real case, where it comes from a fixed value answered during case creation. If seed-cy.ts is
// ever changed to a fixed date instead, this dynamic today/todayInput/todayDisplay block can be removed

const today = new Date();

const todayInput = {
	day: String(today.getDate()),
	month: String(today.getMonth() + 1),
	year: String(today.getFullYear())
};

const todayDisplay = today.toLocaleDateString('en-GB', {
	day: 'numeric',
	month: 'long',
	year: 'numeric',
	timeZone: 'GMT'
});

export const expectedSubmissionDate = {
	row: 'Expected',
	heading: 'When is the expectedexamination date?',
	fieldName: 'expectedubmissionForExaminationDate',
	path: 'examination-expected-submission-date',
	input: todayInput,
	display: todayDisplay,
	updatedInput: { day: '10', month: '10', year: '2026' },
	updatedDisplay: '10 October 2026'
};

export const actualSubmissionDate = {
	row: 'Submission received',
	heading: 'When is the actual examination date?',
	fieldName: 'submissionForExaminationDate',
	path: 'examination-actual-submission-date',
	input: { day: '1', month: '9', year: '2026' },
	display: '1 September 2026',
	updatedInput: { day: '9', month: '12', year: '2026' },
	updatedDisplay: '9 December 2026'
};

export const examinationSubmissionDates = [expectedSubmissionDate, actualSubmissionDate];

export const examinationReport = {
	row: 'Examination report',
	path: 'examination-report',
	fileName: 'test-document.pdf',
	fileName2: 'test-document.docx',
	supportingFileName: 'test-document.docx',
	receivedDate: '2026-10-01T12:00:00.000Z',
	receivedDisplay: '1 Oct 2026',
	issuedDate: '2026-10-02T12:00:00.000Z',
	issuedDisplay: '2 October 2026',
	updatedDate: { day: '3', month: '10', year: '2026' },
	updatedDateDisplay: '3 October 2026',
	issuedMessage: 'Final report and supporting documents saved and notification sent',
	addedMessage: 'Document added and notification sent'
};

export const examiningInspector1 = {
	row: 'Examining Inspector 1',
	heading: 'Which Inspector is assigned for Examination?',
	fieldName: 'examiningInspector1',
	path: 'examining-inspector-1',
	display: 'Inspector 1',
	updatedInput: 'Inspector 4'
};

export const examiningInspector2 = {
	row: 'Examining Inspector 2',
	heading: 'Which Inspector is assigned for Examination?',
	fieldName: 'examiningInspector2',
	path: 'examining-inspector-2',
	display: 'Inspector 2'
};

export const examiningInspector3 = {
	row: 'Examining Inspector 3',
	heading: 'Which Inspector is assigned for Examination?',
	fieldName: 'examiningInspector3',
	path: 'examining-inspector-3',
	display: 'Inspector 3'
};

export const examiningInspectorAppointmentDate = {
	row: 'Examining Inspector(s) appointment date',
	heading: 'When were the examining Inspectors appointed?',
	fieldName: 'examiningInspectorAppointmentDate',
	path: 'examination-examining-inspector-appointment-date',
	input: { day: '1', month: '9', year: '2026' },
	display: '1 September 2026',
	updatedInput: { day: '2', month: '9', year: '2026' },
	updatedDisplay: '2 September 2026'
};

export const examiningInspectors = [
	examiningInspector1,
	examiningInspector2,
	examiningInspector3,
	examiningInspectorAppointmentDate
];

export const examinationWebsite = {
	row: 'Examination website',
	heading: 'What is the address of the examination website?',
	fieldName: 'examinationWebsite',
	path: 'examination-website',
	value: 'www.gov.uk/register-to-vote',
	display: 'Not started',
	href: 'https://www.gov.uk/register-to-vote',
	updatedValue: 'www.updated-example.com'
};

export const letterSentToMHCLGDate = {
	row: 'Letter sent to MHCLG date',
	heading: 'When was the 48-hour protocol letter sent to MHCLG?',
	fieldName: 'letterSentToMHCLGDate',
	path: 'letter-sent-to-mhclg-date',
	input: { day: '1', month: '10', year: '2026' },
	display: '1 October 2026',
	updatedInput: { day: '15', month: '12', year: '2026' },
	updatedDisplay: '15 December 2026'
};

export const letterIssueDate = {
	row: 'Letter issue date',
	heading: 'When was the letter sent to the LPA?',
	fieldName: 'letterIssueDate',
	path: 'letter-issue-date',
	input: { day: '1', month: '11', year: '2026' },
	display: '1 November 2026'
};

export const examinationLetterDates = [letterSentToMHCLGDate, letterIssueDate];

export const factCheckDateReceivedFromInspector = {
	row: 'Fact Check date received from Inspector',
	heading: 'When did the Inspector issue the Fact Check?',
	fieldName: 'factCheckDateReceivedFromInspector',
	path: 'fact-check-date-received-from-inspector',
	input: { day: '1', month: '10', year: '2026' },
	display: '1 October 2026',
	updatedInput: { day: '15', month: '12', year: '2026' },
	updatedDisplay: '15 December 2026'
};

export const factCheckDueDate = {
	row: 'Fact Check due date',
	heading: 'When is the Fact Check expected to be sent to the LPA?',
	fieldName: 'factCheckDueDate',
	path: 'fact-check-due-date',
	input: { day: '1', month: '11', year: '2026' },
	display: '1 November 2026',
	updatedInput: { day: '16', month: '12', year: '2026' },
	updatedDisplay: '16 December 2026'
};

export const factCheckActualDate = {
	row: 'Fact Check actual date',
	heading: 'When was the Fact Check actually sent to the LPA?',
	fieldName: 'factCheckActualDate',
	path: 'fact-check-actual-date',
	input: { day: '1', month: '12', year: '2026' },
	display: '1 December 2026',
	updatedInput: { day: '17', month: '12', year: '2026' },
	updatedDisplay: '17 December 2026'
};

export const factCheckReceivedBackFromLpaDate = {
	row: 'Fact Check received back from LPA',
	heading: 'When was the Fact Check returned?',
	fieldName: 'factCheckReceivedBackFromLPADate',
	path: 'fact-check-received-back-from-lpa-date',
	input: { day: '2', month: '12', year: '2026' },
	display: '2 December 2026',
	updatedInput: { day: '18', month: '12', year: '2026' },
	updatedDisplay: '18 December 2026'
};

export const finalReportIssueDate = {
	row: 'Final report issue date',
	heading: 'When was the final report issued?',
	fieldName: 'finalReportIssueDate',
	path: 'final-report-issue-date',
	input: { day: '3', month: '12', year: '2026' },
	display: '3 December 2026',
	updatedInput: { day: '19', month: '12', year: '2026' },
	updatedDisplay: '19 December 2026'
};
export const QADateAnswers = {
	QADate: {
		row: 'Report sent to QA inspector',
		heading: 'When was the report sent to the QA inspector?',
		fieldName: 'QADate',
		path: 'qa-date',
		input: { day: '4', month: '12', year: '2026' },
		display: '4 December 2026'
	},

	sentToPanelDate: {
		row: 'Sent to panel date',
		heading: 'When was the report sent to the panel?',
		fieldName: 'reportSentToPanelDate',
		path: 'report-sent-to-panel-date',
		display: '5 December 2026'
	},

	QAPanelResponseDate: {
		row: 'QA panel response sent to Inspector',
		heading: 'When did the panel send its QA response to the Inspector?',
		fieldName: 'panelResponseToInspectorDate',
		path: 'panel-response-to-inspector-date',
		input: { day: '6', month: '12', year: '2026' },
		display: '6 December 2026',
		updatedInput: { day: '22', month: '12', year: '2026' },
		updatedDisplay: '22 December 2026'
	}
};

export const QAInspectorsAnswers = {
	QAInspector1: {
		row: 'QA Inspector 1',
		heading: 'Which Inspector is assigned for QA?',
		fieldName: 'qaInspector1',
		path: 'qa-inspector-1',
		input: 'Inspector 1',
		display: 'Inspector 1',
		updatedInput: 'Inspector 2',
		updatedDisplay: 'Inspector 2'
	},

	QAInspector2: {
		row: 'QA Inspector 2',
		heading: 'Which Inspector is assigned for QA?',
		fieldName: 'qaInspector2',
		path: 'qa-inspector-2',
		display: 'Inspector 2'
	},

	QAInspector3: {
		row: 'QA Inspector 3',
		heading: 'Which Inspector is assigned for QA?',
		fieldName: 'qaInspector3',
		path: 'qa-inspector-3',
		display: 'Inspector 3'
	}
};

export const examinationFactCheckDates = [
	factCheckDateReceivedFromInspector,
	factCheckDueDate,
	factCheckActualDate,
	factCheckReceivedBackFromLpaDate,
	finalReportIssueDate
];

export const QAExpectedAnswers = [
	...Object.values(QADateAnswers).map(({ row, display, path }) => ({ row, display, path })),
	...Object.values(QAInspectorsAnswers).map(({ row, display, path }) => ({ row, display, path }))
];

export const withdrawnDate = {
	row: 'Withdrawn date',
	path: 'withdrawn-date',
	display: '6 December 2026'
};

export const soundUnsound = {
	row: 'Outcome',
	heading: 'Plan outcome',
	fieldName: 'isSound',
	path: 'plan-outcome',
	value: 'sound',
	display: 'Sound',
	updatedValue: 'unsound',
	updatedDisplay: 'Unsound'
};

export const soundUnsoundDate = {
	row: 'Report issued',
	path: 'sound-unsound-date',
	display: '7 December 2026',
	heading: 'When was the plan confirmed as sound or unsound?',
	fieldName: 'soundUnsoundDate',
	input: { day: '7', month: '12', year: '2026' },
	updatedInput: { day: '20', month: '12', year: '2026' },
	updatedDisplay: '20 December 2026'
};

export const adoptionDate = {
	row: 'Adoption date',
	path: 'adoption-date',
	display: '8 December 2026',
	input: { day: '8', month: '12', year: '2026' }
};

export const approvedForCILDate = {
	row: 'Approved for CIL date',
	path: 'approved-for-cil-date',
	display: '9 December 2026'
};

export const examinationImportantDates = [
	withdrawnDate,
	soundUnsound,
	soundUnsoundDate,
	adoptionDate,
	approvedForCILDate
];

export const seededExaminationInProgress = {
	gateway3Submission: {
		decision: GATEWAY_3_DECISION_ID.PROCEED_TO_EXAMINATION,
		completionDate: '2026-09-01T12:00:00.000Z'
	},
	examination: {
		examiningInspectors: {
			create: [{ examiningInspector: 'inspector-1', appointmentDate: '2026-09-01T12:00:00.000Z' }]
		}
	}
} satisfies SeedCyOptions;

export const examinationPause = {
	input: { day: '1', month: '9', year: '2026' },
	display: '1 Sept 2026',
	details: 'Awaiting additional evidence from the LPA',
	banner: 'This examination is paused',
	restartInput: { day: '2', month: '9', year: '2026' },
	restartDisplay: '2 Sept 2026',
	restartDetails: 'Additional evidence received',
	second: {
		input: { day: '3', month: '9', year: '2026' },
		display: '3 Sept 2026',
		details: 'Awaiting clarification from the LPA'
	}
};

const seededPause = {
	createdAt: '2026-09-01T12:00:00.000Z',
	planPauseDate: '2026-09-01T12:00:00.000Z',
	planPauseStartDetails: examinationPause.details
};

export const seededPausedExamination = {
	...seededExaminationInProgress,
	examination: {
		...seededExaminationInProgress.examination,
		planPauseHistory: { create: seededPause }
	}
} satisfies SeedCyOptions;

export const seededRestartedExamination = {
	...seededExaminationInProgress,
	examination: {
		...seededExaminationInProgress.examination,
		planPauseHistory: {
			create: {
				...seededPause,
				planPauseEndDate: '2026-09-02T12:00:00.000Z',
				planPauseEndDetails: examinationPause.restartDetails
			}
		}
	}
} satisfies SeedCyOptions;

export const MIQcheckPage = {
	row: 'MIQs',
	path: 'miqs',
	heading: 'Check MIQ documents and send notification',
	fieldname: 'issue-document-notification',
	file1: 'test-document.pdf',
	file2: 'test-document.xlsx'
};

// seed-cy.ts seeds the programme officer on gateway3Info, so the Examination row starts populated
export const programmeOfficer = {
	row: 'Programme officer',
	heading: 'Programme officer details',
	path: 'programme-officer',
	firstName: 'Albert',
	lastName: 'Einstien',
	email: 'gateway3.officer@test.com',
	updated: {
		firstName: 'Updated',
		lastName: 'Officer',
		email: 'updated.officer@test.com',
		phone: '01234 567890'
	},
	savedMessage: 'Changes saved'
} as const;

export type ExaminationSubmissionDocument = {
	label: string;
	documentSetKey: string;
	fileName: string;
};

export const examinationDocuments = {
	row: 'Examination documents',
	heading: 'Examination documents',
	path: 'examination-documents',
	websiteLabel: 'Examination website',
	websiteUrl: 'www.examination-example.com',
	websiteHref: 'https://www.examination-example.com',
	// Entered by the LPA in the Portal Gateway 3 submission
	gateway3WebsiteUrl: 'www.gateway-3-submission-example.com',
	gateway3WebsiteHref: 'https://www.gateway-3-submission-example.com',
	// Saved in Manage
	updatedWebsiteUrl: 'www.changed-in-manage-example.com',
	updatedWebsiteHref: 'https://www.changed-in-manage-example.com',
	required: [
		{
			label: 'Local plan submission for examination',
			documentSetKey: 'EX_LOCAL_PLAN',
			fileName: 'local-plan-submission.pdf'
		},
		{
			label: 'Map of proposed local plan policies',
			documentSetKey: 'EX_MAP_OF_POLICIES',
			fileName: 'map-of-policies.pdf'
		}
	],
	other: [
		{
			label: 'Environmental report',
			documentSetKey: 'EX_ENVIRONMENTAL_REPORT',
			fileName: 'environmental-report.pdf'
		}
	]
} as const satisfies {
	required: readonly ExaminationSubmissionDocument[];
	other: readonly ExaminationSubmissionDocument[];
	[key: string]: unknown;
};

export const examinationSubmissionDocuments = [...examinationDocuments.required, ...examinationDocuments.other];
