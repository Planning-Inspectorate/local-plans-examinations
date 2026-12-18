import {
	COMPONENT_TYPES,
	createQuestions,
	RequiredValidator,
	SameAnswerValidator,
	questionClasses,
	DateValidator,
	type BaseQuestionProps,
	type Question,
	StringValidator
} from '@planning-inspectorate/dynamic-forms';
import { CUSTOM_COMPONENT_CLASSES, CUSTOM_COMPONENTS } from '../layouts/index.ts';
import ManageListValidator from '../validators/manage-list-validator.ts';
import MultiFieldInputValidator from '../validators/multi-field-input-validator.ts';
import HearingExpectedDaysValidator from '../validators/hearing-expected-days-validator.ts';
import TimeValidator from '../validators/time-validator.ts';
import {
	FileUploadRequiredValidator,
	type FileUploaderQuestionProps,
	TOTAL_FILE_UPLOAD_LIMIT,
	MAX_NO_OF_FILES_TO_UPLOAD
} from '@pins/local-plans-lib/forms/custom-components/file-uploader/index.ts';
import {
	MIME_TYPE_MAP,
	formatByteCountIntoHumanReadableMemoryUnit,
	formatFileExtensionsIntoHumanReadableList
} from '@pins/local-plans-lib/util/file.ts';
import {
	DSA_CHECKED_ID,
	GATEWAY_3_DECISION_ID,
	NUM_GW2_WORKSHOP_QUESTIONS,
	NUM_GW3_SUBMISSIONS_QUESTIONS,
	PLAN_BAND_ID,
	PLAN_TYPE_ID
} from '@pins/local-plans-database/src/seed/static-data/ids/index.ts';
import {
	loadCaseOfficerOptions,
	loadInspectorOptions,
	loadLpaOptions,
	retrieveDefaultCaseOfficers
} from '../../util/options-helper.ts';
import type { ManageService } from '#service';
import type { Request } from 'express';
import { sortByDateColumn } from '#util/util.ts';
import {
	GATEWAY_SUBMISSION_FILE_UPLOAD_LIMIT_BYTES,
	GATEWAY_2_WORKSHOP_DOCUMENTS_FILE_UPLOAD_LIMIT_BYTES,
	SIGNED_SLA_FILE_UPLOAD_LIMIT_BYTES,
	COMMON_CONSTS
} from '../../classes/common-consts.ts';
import { formatDateToString, parseDate } from '../../../app/util/date.ts';
import {
	DUPLICATE_EXAMINATION_INSPECTOR_ERROR,
	EXAMINING_INSPECTOR_FIELDS
} from '../../classes/case-field-mappings.ts';
import { FRONT_OFFICE_GW2_QUESTIONS, FRONT_OFFICE_GW2_TEXT_QUESTIONS } from '@pins/local-plans-lib/app/questions.ts';
import { fileUploadCountFormat } from '@pins/local-plans-lib/forms/custom-components/file-uploader/question.ts';
import DateRangeValidator from '../validators/date-range-validator.ts';

type ManageQuestionConfig = BaseQuestionProps & Record<string, any>;

const allQuestionClasses = {
	...questionClasses,
	...CUSTOM_COMPONENT_CLASSES
};

const GATEWAY_SUBMISSION_ALLOWED_EXTENSIONS = [
	'pdf',
	'doc',
	'docx',
	'ppt',
	'pptx',
	'xls',
	'xlsx',
	'msg',
	'jpg',
	'jpeg',
	'mpeg',
	'mp3',
	'mp4',
	'mov',
	'png',
	'tif',
	'tiff'
];

const SIGNED_SLA_ALLOWED_EXTENSIONS = [
	'pdf',
	'doc',
	'docx',
	'ppt',
	'pptx',
	'xls',
	'xlsx',
	'msg',
	'jpg',
	'jpeg',
	'mpeg',
	'mp3',
	'mp4',
	'mov',
	'png',
	'tif',
	'tiff'
];

const GATEWAY_2_WORKSHOP_DOCUMENTS_ALLOWED_EXTENSIONS = [
	'pdf',
	'doc',
	'docx',
	'ppt',
	'pptx',
	'xls',
	'xlsx',
	'msg',
	'jpg',
	'jpeg',
	'mpeg',
	'mp3',
	'mp4',
	'mov',
	'png',
	'tif',
	'tiff'
];

const MIQ_DOCUMENTS_ALLOWED_EXTENSIONS = [
	'pdf',
	'doc',
	'docx',
	'ppt',
	'pptx',
	'xls',
	'xlsx',
	'msg',
	'jpg',
	'jpeg',
	'png',
	'tif',
	'tiff'
];

const MIQ_DOCUMENTS_FILE_UPLOAD_LIMIT_BYTES = 250 * 1000 * 1000; // 250MB

const gw2QuestionsWithContinue = Object.fromEntries(
	//front office has save and return not continue
	Object.entries(FRONT_OFFICE_GW2_QUESTIONS).map(([key, question]) => [
		key,
		{
			...question,
			text: {
				...question.text,
				continueButtonText: 'Continue'
			}
		}
	])
);

// The base question config that are part of a gateway3 submission
const gateway3BaseQuestions: Record<string, ManageQuestionConfig> = {
	gateway3Documents: {
		type: CUSTOM_COMPONENTS.FILE_UPLOADER,
		title: 'Gateway 3 documents',
		question: 'Upload Gateway 3 report',
		fieldName: 'gateway3Documents',
		url: 'gateway-3-document',
		allowedFileExtensions: GATEWAY_SUBMISSION_ALLOWED_EXTENSIONS,
		allowedMimeTypes: Object.keys(MIME_TYPE_MAP)
			.filter((key) => GATEWAY_SUBMISSION_ALLOWED_EXTENSIONS.includes(key))
			.map((key) => MIME_TYPE_MAP[key])
			.flat(),
		maxFileSizeBytes: GATEWAY_SUBMISSION_FILE_UPLOAD_LIMIT_BYTES,
		maxFileSizeLabel: formatByteCountIntoHumanReadableMemoryUnit(GATEWAY_SUBMISSION_FILE_UPLOAD_LIMIT_BYTES),
		maxFilesPerUpload: 999,
		maxTotalUploadSizeBytes: TOTAL_FILE_UPLOAD_LIMIT,
		maxTotalUploadSizeLabel: formatByteCountIntoHumanReadableMemoryUnit(TOTAL_FILE_UPLOAD_LIMIT),
		multiple: true,
		text: {
			caption: 'Gateway 3 documents',
			introduction: 'Upload a file',
			fileRequirementsText: `The file must be a ${formatFileExtensionsIntoHumanReadableList(GATEWAY_SUBMISSION_ALLOWED_EXTENSIONS)} and be smaller than ${formatByteCountIntoHumanReadableMemoryUnit(GATEWAY_SUBMISSION_FILE_UPLOAD_LIMIT_BYTES)}`,
			totalUploadSizeText: 'The total size of your uploaded files must be smaller than 1GB.',
			chooseFilesButtonText: 'Choose files',
			dropInstructionText: 'or drop files'
		},
		validators: [new FileUploadRequiredValidator('gateway3Documents', 'Please upload your Gateway 3 report')],
		formatSummaryValue: fileUploadCountFormat
	},
	gateway3DocumentsCheck: {
		type: CUSTOM_COMPONENTS.CUSTOM_DOCUMENTS_VIEW,
		title: 'Documents',
		question: 'Gateway 3, submission 1',
		fieldName: 'gateway3DocumentSubmission',
		url: 'gateway-3-review-documents'
	},
	gateway3Decision: {
		type: COMPONENT_TYPES.RADIO,
		options: [
			{ value: GATEWAY_3_DECISION_ID.PROCEED_TO_EXAMINATION, text: 'Ready: proceed to examination' },
			{ value: GATEWAY_3_DECISION_ID.RESUBMISSION_REQUIRED, text: 'Not ready: resubmission required' }
		],
		question: 'What is the assessment outcome?',
		fieldName: 'decision', //'decision',
		url: 'gateway-3-decision',
		title: 'Gateway 3 decision',
		validators: [new RequiredValidator('Please select an option before you continue')],
		continueButtonText: 'Continue'
	},
	gateway3CompletionDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'What is the Gateway 3 completion date?',
		fieldName: 'completionDate', //'completionDate',
		url: 'gateway-3-completion-date',
		title: 'Gateway 3 completion date',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'gateway-3-completion-date' }
	}
};
// Repeat the base gw3 questions multiple times, to allow multiple gw3 submissions to be made
const gateway3Questions: Record<string, ManageQuestionConfig> = {};
for (let i = 1; i < NUM_GW3_SUBMISSIONS_QUESTIONS; i++) {
	for (const key in gateway3BaseQuestions) {
		const questionConfigCopy = { ...gateway3BaseQuestions[key] };
		questionConfigCopy.url = `${questionConfigCopy.url}-${i}`;
		questionConfigCopy.fieldName = `${questionConfigCopy.fieldName}-${i}`;
		if (key === 'gateway3DocumentsCheck') {
			questionConfigCopy.question = `Gateway 3, submission ${i}`;
		}
		if (questionConfigCopy.type == CUSTOM_COMPONENTS.FILE_UPLOADER) {
			questionConfigCopy.validators = [
				new FileUploadRequiredValidator(questionConfigCopy.fieldName, 'Please upload your Gateway 3 report')
			];
		}
		gateway3Questions[`${key}-${i}`] = questionConfigCopy;
	}
}

const gateway2WorkshopBaseQuestions: Record<string, ManageQuestionConfig> = {
	gateway2WorkshopDateAndTime: {
		type: CUSTOM_COMPONENTS.CUSTOM_MULTI_FIELD_INPUT,
		inputFields: [
			{
				type: COMPONENT_TYPES.DATE,
				fieldName: 'workshopDate',
				label: 'Date',
				caption: 'For example, 21 7 2024',
				title: 'Gateway 2 workshop date',
				attributes: { 'data-cy': 'gateway-2-workshop-date' }
			},
			{
				type: 'time',
				fieldName: 'workshopTime',
				label: 'Start time',
				caption: 'For example, 14 30',
				title: 'Gateway 2 workshop time',
				attributes: { 'data-cy': 'gateway-2-workshop-time' }
			},
			{
				type: 'time',
				fieldName: 'workshopEndTime',
				label: 'End time (optional)',
				title: 'Gateway 2 workshop end time',
				attributes: { 'data-cy': 'gateway-2-workshop-end-time' }
			}
		],
		question: 'Gateway 2 workshop date and time',
		fieldName: 'gateway2WorkshopDateAndTime',
		url: 'gateway-2-workshop-date-and-time',
		title: 'Gateway 2 workshop date and time'
	},
	gateway2WorkshopExpectedDays: {
		type: COMPONENT_TYPES.RADIO,
		question: 'Do you know the expected number of days to carry out the workshop?',
		fieldName: 'workshopExpectedDaysKnown',
		url: 'gateway-2-workshop-expected-days',
		title: 'Gateway 2 expected number of days',
		options: [
			{
				value: 'yes',
				text: 'Yes',
				conditional: {
					question: 'Number of days',
					type: 'number',
					fieldName: 'workshopExpectedDays'
				}
			},
			{
				value: 'no',
				text: 'No'
			}
		],
		validators: [new RequiredValidator('Select an option')]
	},
	gateway2WorkshopLocationType: {
		type: COMPONENT_TYPES.RADIO,
		question: 'Is the workshop in-person, hybrid or remote?',
		fieldName: 'workshopLocationType',
		url: 'gateway-2-location-type',
		title: 'Gateway 2 location type',
		options: [
			{ value: 'in-person', text: 'In-person' },
			{ value: 'hybrid', text: 'Hybrid' },
			{ value: 'remote', text: 'Remote' }
		],
		validators: [new RequiredValidator('Select an option')]
	},
	gateway2WorkshopLocationKnown: {
		type: COMPONENT_TYPES.RADIO,
		question: 'Do you know the address of where the workshop will take place?',
		fieldName: 'workshopLocationKnown',
		url: 'gateway-2-workshop-location-known',
		title: 'Gateway 2 location known',
		options: [
			{ value: 'yes', text: 'Yes' },
			{ value: 'no', text: 'No' }
		],
		validators: [new RequiredValidator('Select an option')]
	},
	gateway2WorkshopVenueAddress: {
		type: CUSTOM_COMPONENTS.CUSTOM_MULTI_FIELD_INPUT,
		inputFields: [
			{
				type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
				fieldName: 'workshopVenueName',
				label: 'Venue name',
				title: 'Gateway 2 workshop venue name',
				attributes: { 'data-cy': 'gateway-2-workshop-venue-name' }
			},
			{
				type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
				fieldName: 'workshopAddressLine',
				label: 'Address line 1',
				title: 'Gateway 2 workshop address line 1',
				attributes: { 'data-cy': 'gateway-2-workshop-address-line-1' }
			},
			{
				type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
				fieldName: 'workshopAddressLine2',
				label: 'Address line 2 (optional)',
				title: 'Gateway 2 workshop address line 2',
				attributes: { 'data-cy': 'gateway-2-workshop-address-line-2' }
			},
			{
				type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
				fieldName: 'workshopTownOrCity',
				label: 'Town or city',
				title: 'Gateway 2 workshop town or city',
				attributes: { 'data-cy': 'gateway-2-workshop-town-or-city' }
			},
			{
				type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
				fieldName: 'workshopPostcode',
				label: 'Postcode',
				title: 'Gateway 2 workshop postcode',
				attributes: { 'data-cy': 'gateway-2-workshop-postcode' }
			}
		],
		question: 'Workshop venue address',
		fieldName: 'gateway2WorkshopVenueAddress',
		url: 'gateway-2-workshop-venue-address',
		title: 'Gateway 2 workshop venue address'
	},
	gateway2RemoteMeetingLinkKnown: {
		type: COMPONENT_TYPES.RADIO,
		question: 'Do you have a remote meeting link?',
		fieldName: 'remoteMeetingLinkKnown',
		url: 'gateway-2-remote-meeting-link-known',
		title: 'Gateway 2 remote meeting link known',
		options: [
			{ value: 'yes', text: 'Yes' },
			{ value: 'no', text: 'No' }
		],
		validators: [new RequiredValidator('Select an option')]
	},
	gateway2RemoteMeetingLink: {
		type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
		question: 'What is the remote meeting link?',
		fieldName: 'remoteMeetingLink',
		url: 'gateway-2-remote-meeting-link',
		title: 'Remote meeting link',
		validators: [new RequiredValidator('Input a remote meeting link')]
	}
};
export const gatway2WorkshopBaseUrls = Object.values(gateway2WorkshopBaseQuestions)
	.map((value) => value.url)
	.filter((value) => value != undefined);

// Repeat the base gw2 questions multiple times, to allow multiple gw2 workshops to be made
const gateway2WorkshopQuestions: Record<string, ManageQuestionConfig> = {};
for (let workshopId = 1; workshopId < NUM_GW2_WORKSHOP_QUESTIONS; workshopId++) {
	for (const key in gateway2WorkshopBaseQuestions) {
		const questionConfigCopy = { ...gateway2WorkshopBaseQuestions[key] };
		questionConfigCopy.url = `${questionConfigCopy.url}-${workshopId}`;
		questionConfigCopy.fieldName = `${questionConfigCopy.fieldName}-${workshopId}`;
		gateway2WorkshopQuestions[`${key}-${workshopId}`] = questionConfigCopy;
		if (questionConfigCopy.type == CUSTOM_COMPONENTS.CUSTOM_MULTI_FIELD_INPUT) {
			const inputFields = structuredClone(questionConfigCopy.inputFields);
			if (inputFields) {
				for (let inputFieldIndex = 0; inputFieldIndex < inputFields.length; inputFieldIndex++) {
					inputFields[inputFieldIndex].url = `${inputFields[inputFieldIndex].url}-${workshopId}`;
					inputFields[inputFieldIndex].fieldName = `${inputFields[inputFieldIndex].fieldName}-${workshopId}`;
				}
				questionConfigCopy.inputFields = inputFields;
			}
			if (questionConfigCopy.fieldName.startsWith('gateway2WorkshopDateAndTime')) {
				questionConfigCopy.validators = [
					new MultiFieldInputValidator({
						fields: [
							{
								fieldName: `workshopDate-${workshopId}`,
								validators: [new DateValidator('a valid date')]
							},
							{
								fieldName: `workshopTime-${workshopId}_hour`,
								validators: [new RequiredValidator('Enter a valid time')]
							},
							{
								fieldName: `workshopTime-${workshopId}_minute`,
								validators: [new RequiredValidator('Enter a valid time')]
							}
						]
					})
				];
			}
			if (questionConfigCopy.fieldName.startsWith('gateway2WorkshopVenueAddress')) {
				questionConfigCopy.validators = [
					new MultiFieldInputValidator({
						fields: [
							{
								fieldName: `workshopVenueName-${workshopId}`,
								validators: [new RequiredValidator('Input a workshop venue name')]
							},
							{
								fieldName: `workshopAddressLine-${workshopId}`,
								validators: [new RequiredValidator('Input a workshop address')]
							},
							{
								fieldName: `workshopTownOrCity-${workshopId}`,
								validators: [new RequiredValidator('Input the town or city')]
							},
							{
								fieldName: `workshopPostcode-${workshopId}`,
								validators: [new RequiredValidator('Input the postcode')]
							}
						]
					})
				];
			}
		}
	}
}

const pauseDateRangeValidator = new DateRangeValidator({
	startField: 'planPauseDate',
	endField: 'planPauseEndDate',
	messages: {
		start: 'The pause start date must be on or before the restart date',
		end: 'The restart date must be on or after the pause start date'
	}
});
// Examination pause
const examinationPauseBaseQuestions: Record<string, ManageQuestionConfig> = {
	examinationPauseStartDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When is the examination paused from?',
		fieldName: 'planPauseDate', // In the ExaminationPause model
		url: 'examination-pause-start-date',
		title: 'Examination pause date',
		validators: [
			// Messages not set here are built from the label (e.g. 'The pause start date month must be between 1 and 12')
			new DateValidator('the pause start date', undefined, {
				emptyErrorMessage: 'Please enter a valid date',
				noDayErrorMessage: 'The pause start date must include a day',
				noMonthErrorMessage: 'The pause start date must include a month',
				noYearErrorMessage: 'The pause start date must include a year',
				noDayMonthErrorMessage: 'The pause start date must include a day and month',
				noDayYearErrorMessage: 'The pause start date must include a day and year'
			}),
			pauseDateRangeValidator
		],
		inputAttributes: { 'data-cy': 'examination-pause-start-date' }
	},
	examinationPauseDetail: {
		type: COMPONENT_TYPES.TEXT_ENTRY,
		question: 'Pause details',
		fieldName: 'planPauseStartDetails', // In the ExaminationPause model
		label: 'Add any details about the pause',
		url: 'examination-pause-details',
		title: 'Pause details',
		validators: [
			new StringValidator({
				minLength: {
					minLength: 1,
					minLengthMessage: 'Please add any details about the pause'
				},
				maxLength: {
					maxLength: 1000,
					maxLengthMessage: 'Pause details must be 1000 characters or fewer'
				}
			})
		],
		inputAttributes: { 'data-cy': 'examination-pause-details' }
	},
	examinationPauseEndDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'What is the examination restart date?',
		fieldName: 'planPauseEndDate', // In the ExaminationPause model
		url: 'examination-pause-end-date',
		title: 'Examination restart date',
		validators: [
			// Messages not set here are built from the label (e.g. 'The restart date month must be between 1 and 12')
			new DateValidator('the restart date', undefined, {
				emptyErrorMessage: 'Please enter a valid date',
				noDayErrorMessage: 'The restart date must include a day',
				noMonthErrorMessage: 'The restart date must include a month',
				noYearErrorMessage: 'The restart date must include a year',
				noDayMonthErrorMessage: 'The restart date must include a day and month',
				noDayYearErrorMessage: 'The restart date must include a day and year'
			}),
			pauseDateRangeValidator
		],
		inputAttributes: { 'data-cy': 'examination-pause-end-date' }
	},
	examinationRestartDetail: {
		type: COMPONENT_TYPES.TEXT_ENTRY,
		question: 'Restart details',
		fieldName: 'planPauseEndDetails', // In the ExaminationPause model
		label: 'Add any details about the restart',
		url: 'examination-pause-restart-details',
		title: 'Restart details',
		validators: [
			new StringValidator({
				minLength: {
					minLength: 1,
					minLengthMessage: 'Please add any details about the restart'
				},
				maxLength: {
					maxLength: 1000,
					maxLengthMessage: 'Restart details must be 1000 characters or fewer'
				}
			})
		],
		inputAttributes: { 'data-cy': 'examination-pause-restart-details' }
	}
};
export const examinationPauseBaseUrls = Object.values(examinationPauseBaseQuestions)
	.map((value) => value.url)
	.filter((value) => value != undefined);

// Repeat the base exam pause questions multiple times, to allow multiple pauses to be created
const examinationPauseQuestions: Record<string, ManageQuestionConfig> = {};
for (let pauseId = 1; pauseId < COMMON_CONSTS.NUM_EXAM_PAUSE_QUESTIONS; pauseId++) {
	for (const key in examinationPauseBaseQuestions) {
		const questionConfigCopy = { ...examinationPauseBaseQuestions[key] };
		questionConfigCopy.url = `${questionConfigCopy.url}-${pauseId}`;
		questionConfigCopy.fieldName = `${questionConfigCopy.fieldName}-${pauseId}`;
		examinationPauseQuestions[`${key}-${pauseId}`] = questionConfigCopy;
	}
}

const examinationHearingBaseQuestions: Record<string, ManageQuestionConfig> = {
	examinationHearingDateAndTime: {
		type: CUSTOM_COMPONENTS.CUSTOM_MULTI_FIELD_INPUT,
		inputFields: [
			{
				type: COMPONENT_TYPES.DATE,
				fieldName: 'hearingDate',
				label: 'Date',
				caption: 'For example, 21 7 2024',
				title: 'Examination hearing date',
				attributes: { 'data-cy': 'examination-hearing-date' }
			},
			{
				type: 'time',
				fieldName: 'hearingTime',
				label: 'Time',
				caption: 'For example, 14 30',
				title: 'Examination hearing time',
				attributes: { 'data-cy': 'examination-hearing-time' }
			}
		],
		question: 'Hearing date and time',
		fieldName: 'examinationHearingDateAndTime',
		url: 'examination-hearing-date-and-time',
		title: 'Examination hearing date and time'
	},
	examinationHearingExpectedDays: {
		type: COMPONENT_TYPES.RADIO,
		question: 'Do you know the expected number of days to carry out the hearing?',
		fieldName: 'hearingExpectedDaysKnown',
		url: 'examination-hearing-expected-days',
		title: 'Do you know the expected number of days?',
		options: [
			{
				value: 'yes',
				text: 'Yes',
				conditional: {
					label: 'Number of days',
					type: 'bold-number',
					suffix: 'Days',
					fieldName: 'hearingExpectedDays'
				}
			},
			{
				value: 'no',
				text: 'No'
			}
		],
		validators: [new HearingExpectedDaysValidator('Select an option')]
	},
	examinationHearingLocationType: {
		type: COMPONENT_TYPES.RADIO,
		question: 'Is the hearing in-person, hybrid or remote?',
		fieldName: 'hearingLocationType',
		url: 'examination-hearing-location-type',
		title: 'Is the hearing in-person, hybrid or remote?',
		options: [
			{ value: 'in-person', text: 'In-person' },
			{ value: 'hybrid', text: 'Hybrid' },
			{ value: 'remote', text: 'Remote' }
		],
		validators: [new RequiredValidator('Select an option')]
	},
	examinationHearingLocationKnown: {
		type: COMPONENT_TYPES.RADIO,
		question: 'Does the hearing have a venue address?',
		fieldName: 'hearingLocationKnown',
		url: 'examination-hearing-location-known',
		title: 'Do you know the venue address?',
		options: [
			{ value: 'yes', text: 'Yes' },
			{ value: 'no', text: 'No' }
		],
		validators: [new RequiredValidator('Select an option')]
	},
	examinationHearingVenueAddress: {
		type: CUSTOM_COMPONENTS.CUSTOM_MULTI_FIELD_INPUT,
		inputFields: [
			{
				type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
				fieldName: 'hearingVenueName',
				label: 'Venue name',
				title: 'Examination hearing venue name',
				attributes: { 'data-cy': 'examination-hearing-venue-name' }
			},
			{
				type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
				fieldName: 'hearingAddressLine',
				label: 'Address line 1',
				title: 'Examination hearing address line 1',
				attributes: { 'data-cy': 'examination-hearing-address-line-1' }
			},
			{
				type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
				fieldName: 'hearingAddressLine2',
				label: 'Address line 2 (optional)',
				title: 'Examination hearing address line 2',
				attributes: { 'data-cy': 'examination-hearing-address-line-2' }
			},
			{
				type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
				fieldName: 'hearingTownOrCity',
				label: 'Town or city',
				title: 'Examination hearing town or city',
				attributes: { 'data-cy': 'examination-hearing-town-or-city' }
			},
			{
				type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
				fieldName: 'hearingPostcode',
				label: 'Postcode',
				title: 'Examination hearing postcode',
				attributes: { 'data-cy': 'examination-hearing-postcode' }
			}
		],
		question: 'Hearing venue address',
		fieldName: 'hearingVenueAddress',
		url: 'examination-hearing-venue-address',
		title: 'Venue address'
	},
	examinationHearingRemoteMeetingLinkKnown: {
		type: COMPONENT_TYPES.RADIO,
		question: 'Do you have a remote meeting link?',
		fieldName: 'hearingRemoteMeetingLinkKnown',
		url: 'examination-hearing-remote-meeting-link-known',
		title: 'Do you have a remote meeting link?',
		options: [
			{ value: 'yes', text: 'Yes' },
			{ value: 'no', text: 'No' }
		],
		validators: [new RequiredValidator('Select an option')]
	},
	examinationHearingRemoteMeetingLink: {
		type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
		question: 'What is the remote meeting link?',
		fieldName: 'hearingRemoteMeetingLink',
		url: 'examination-hearing-remote-meeting-link',
		title: 'Remote meeting link',
		validators: [new RequiredValidator('Input a remote meeting link')]
	},
	examinationHearingDuration: {
		type: 'number',
		question: 'How many days did the hearing actually take?',
		fieldName: 'hearingDuration',
		url: 'examination-hearing-duration',
		title: 'Examination hearing duration',
		validators: [new RequiredValidator('Input hearing duration')]
	},
	examinationHearingEndDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'What is the hearing end date?',
		fieldName: 'hearingEndDate',
		url: 'examination-hearing-end-date',
		title: 'Examination hearing end date',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'examination-hearing-end-date' }
	}
};

export const examinationHearingBaseUrls = Object.values(examinationHearingBaseQuestions)
	.map((value) => value.url)
	.filter((value) => value != undefined);

// Repeat the base gw2 questions multiple times, to allow multiple gw2 workshop documents to be made
const examinationHearingQuestions: Record<string, ManageQuestionConfig> = {};
for (let hearingId = 1; hearingId < NUM_GW2_WORKSHOP_QUESTIONS; hearingId++) {
	for (const key in examinationHearingBaseQuestions) {
		const questionConfigCopy = { ...examinationHearingBaseQuestions[key] };
		questionConfigCopy.url = `${questionConfigCopy.url}-${hearingId}`;
		questionConfigCopy.fieldName = `${questionConfigCopy.fieldName}-${hearingId}`;
		examinationHearingQuestions[`${key}-${hearingId}`] = questionConfigCopy;
		if (questionConfigCopy.type == CUSTOM_COMPONENTS.CUSTOM_MULTI_FIELD_INPUT) {
			const inputFields = structuredClone(questionConfigCopy.inputFields);
			if (inputFields) {
				for (let inputFieldIndex = 0; inputFieldIndex < inputFields.length; inputFieldIndex++) {
					inputFields[inputFieldIndex].url = `${inputFields[inputFieldIndex].url}-${hearingId}`;
					inputFields[inputFieldIndex].fieldName = `${inputFields[inputFieldIndex].fieldName}-${hearingId}`;
				}
				questionConfigCopy.inputFields = inputFields;
			}
			if (questionConfigCopy.fieldName.startsWith('examinationHearingDateAndTime')) {
				questionConfigCopy.validators = [
					new MultiFieldInputValidator({
						fields: [
							{
								fieldName: `hearingDate-${hearingId}`,
								validators: [new DateValidator('a valid date')]
							},
							{
								fieldName: `hearingTime-${hearingId}`,
								validators: [new TimeValidator()]
							}
						]
					})
				];
			}
			if (questionConfigCopy.fieldName.startsWith('examinationHearingVenueAddress')) {
				questionConfigCopy.validators = [
					new MultiFieldInputValidator({
						fields: [
							{
								fieldName: `hearingVenueName-${hearingId}`,
								validators: [new RequiredValidator('Input a hearing venue name')]
							},
							{
								fieldName: `hearingAddressLine-${hearingId}`,
								validators: [new RequiredValidator('Input a hearing address')]
							},
							{
								fieldName: `hearingTownOrCity-${hearingId}`,
								validators: [new RequiredValidator('Input the town or city')]
							},
							{
								fieldName: `hearingPostcode-${hearingId}`,
								validators: [new RequiredValidator('Input the postcode')]
							}
						]
					})
				];
			}
		}
	}
}

/**
 * Stops an examining inspector being assigned to more than one slot. Runs as a field validator so the error is
 * attached to the inspector's select (shown inline and linked from the error summary), rather than being thrown
 * from the save controller, which can only populate the error summary.
 */
function uniqueExaminingInspectorValidator(fieldName: (typeof EXAMINING_INSPECTOR_FIELDS)[number]) {
	return new SameAnswerValidator(
		EXAMINING_INSPECTOR_FIELDS.filter((otherField) => otherField !== fieldName),
		DUPLICATE_EXAMINATION_INSPECTOR_ERROR
	);
}

const caseQuestions: Record<string, ManageQuestionConfig> = {
	//overview
	planTitle: {
		type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
		question: 'What is the plan title?',
		fieldName: 'planTitle',
		url: 'plan-title',
		title: 'Title',
		validators: [new RequiredValidator('Enter a plan title')]
	},
	deleteCaseWhy: {
		type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
		question: 'Why are you deleting this case?',
		fieldName: 'deleteCaseWhy',
		inputAttributes: { 'data-cy': 'delete-case-reason' },
		url: COMMON_CONSTS.DELETE_CASE_REASON,
		title: 'Reason for deletion',
		viewData: { continueButtonText: 'Continue' },
		validators: [new RequiredValidator('Enter a reason for deleting this case')]
	},
	planBand: {
		type: COMPONENT_TYPES.RADIO,
		options: [
			{ value: PLAN_BAND_ID.BAND_1, text: '1' },
			{ value: PLAN_BAND_ID.BAND_2, text: '2' },
			{ value: PLAN_BAND_ID.BAND_3, text: '3' }
		],
		question: 'What is the plan band?',
		fieldName: 'planBand',
		url: 'plan-band',
		title: 'Band',
		validators: [new RequiredValidator('Select a plan band')]
	},
	planType: {
		type: COMPONENT_TYPES.RADIO,
		options: [
			{ value: PLAN_TYPE_ID.LOCAL_PLAN, text: 'Local plan' },
			{ value: PLAN_TYPE_ID.OTHER, text: 'Other' }
		],
		question: 'What is the plan type?',
		fieldName: 'planType',
		url: 'plan-type',
		title: 'Type',
		validators: [new RequiredValidator('Select a plan type')]
	},
	lpa: {
		type: COMPONENT_TYPES.SELECT,
		options: [
			{ value: '', text: '' },
			{ value: 'lpa-1', text: 'Local Planning Authority 1' },
			{ value: 'lpa-2', text: 'Local Planning Authority 2' },
			{ value: 'lpa-3', text: 'Local Planning Authority 3' },
			{ value: 'lpa-4', text: 'Local Planning Authority 4' }
		],
		question: 'Select a planning authority',
		fieldName: 'lpa',
		url: 'select-lpa',
		title: 'Local Planning Authority',
		validators: [new RequiredValidator('You need to select a planning authority')],
		disableAccessibleAutocomplete: true
	},
	checkLpas: {
		type: CUSTOM_COMPONENTS.CUSTOM_MANAGE_LIST,
		title: 'Planning authorities',
		titleSingular: 'Local Planning Authority',
		singularLowerCase: 'planning authority',
		multipleLowerCase: 'planning authorities',
		emptyListText: 'No planning authorities added',
		showManageListQuestions: true,
		fieldName: 'checkLpas',
		url: 'check-lpas',
		showAnswersInSummary: true,
		question: 'Check Local Planning Authorities',
		validators: [
			new ManageListValidator({
				minimumAnswers: 1,
				errorMessages: { minimumAnswers: 'You need to add a planning authority' }
			})
		]
	},
	caseOfficer: {
		type: COMPONENT_TYPES.SELECT,
		options: retrieveDefaultCaseOfficers(),
		question: 'Who is the case officer?',
		fieldName: 'caseOfficer',
		url: 'case-officer',
		title: 'Case officer',
		validators: [new RequiredValidator('Select a case officer')],
		disableAccessibleAutocomplete: true
	},
	contactDetails: {
		type: CUSTOM_COMPONENTS.CUSTOM_MULTI_FIELD_INPUT,
		inputFields: [
			{
				type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
				fieldName: 'firstName',
				label: 'First name',
				title: 'First name',
				attributes: { 'data-cy': 'contact-first-name' }
			},
			{
				type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
				fieldName: 'lastName',
				label: 'Last name',
				title: 'Last name',
				attributes: { 'data-cy': 'contact-last-name' }
			},
			{
				type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
				fieldName: 'email',
				label: 'Email address',
				title: 'Email address',
				attributes: { 'data-cy': 'contact-email' }
			},
			{
				type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
				fieldName: 'phone',
				label: 'Phone number (optional)',
				title: 'Phone number',
				attributes: { 'data-cy': 'contact-phone' }
			},
			{
				type: COMPONENT_TYPES.RADIO,
				fieldName: 'lpaContact',
				legend: 'Select the organisation for this contact',
				title: 'Planning authority',
				options: []
			}
		],
		validators: [
			new MultiFieldInputValidator({
				fields: [
					{
						fieldName: 'firstName',
						validators: [new RequiredValidator('Enter a first name')]
					},
					{
						fieldName: 'lastName',
						validators: [new RequiredValidator('Enter a last name')]
					},
					{
						fieldName: 'email',
						validators: [new RequiredValidator('Enter an email address')]
					},
					{
						fieldName: 'lpaContact',
						validators: [new RequiredValidator('Select a planning authority')]
					}
				]
			})
		],
		question: 'What are the main contact details for the Local Planning Authority?',
		fieldName: 'contactDetails',
		url: 'contact-details',
		title: 'Contact details'
	},
	checkContactDetails: {
		type: CUSTOM_COMPONENTS.CUSTOM_MANAGE_LIST,
		title: 'Contact details',
		titleSingular: 'Contact',
		singularLowerCase: 'contact',
		multipleLowerCase: 'contacts',
		emptyListText: 'No contacts added',
		showManageListQuestions: true,
		fieldName: 'contactDetails',
		url: 'check-contact-details',
		showAnswersInSummary: true,
		question: 'Check contact details',
		validators: [
			new ManageListValidator({
				minimumAnswers: 1,
				errorMessages: { minimumAnswers: 'You need to add a contact' }
			})
		]
	},
	examinationWebsite: {
		type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
		question: 'What is the address of the examination website?',
		fieldName: 'examinationWebsite',
		inputAttributes: { 'data-cy': 'examination-website' },
		url: 'examination-website',
		title: 'Examination website',
		validators: [new RequiredValidator('Input an examination website')]
	},
	assessorGateway2: {
		type: COMPONENT_TYPES.SELECT,
		question: 'Who is the Gateway 2 assessor?',
		options: [
			{ value: '', text: '' },
			{ value: 'assessor-1', text: 'Assessor 1' },
			{ value: 'assessor-2', text: 'Assessor 2' },
			{ value: 'assessor-3', text: 'Assessor 3' },
			{ value: 'assessor-4', text: 'Assessor 4' }
		],
		fieldName: 'assessorName',
		url: 'assessor-gateway-2',
		title: 'Assessor Gateway 2',
		validators: [new RequiredValidator('Select a name')],
		inputAttributes: { 'data-cy': 'gateway-2-assessor' }
	},
	assessorGateway3: {
		type: COMPONENT_TYPES.SELECT,
		question: 'Who is the Gateway 3 assessor?',
		options: [
			{ value: '', text: '' },
			{ value: 'assessor-1', text: 'Assessor 1' },
			{ value: 'assessor-2', text: 'Assessor 2' },
			{ value: 'assessor-3', text: 'Assessor 3' },
			{ value: 'assessor-4', text: 'Assessor 4' }
		],
		fieldName: 'gateway3AssessorName',
		url: 'assessor-gateway-3',
		title: 'Assessor Gateway 3',
		validators: [new RequiredValidator('Select a name')],
		inputAttributes: { 'data-cy': 'gateway-3-assessor' }
	},
	examiningInspector1: {
		type: COMPONENT_TYPES.SELECT,
		question: 'Which Inspector is assigned for Examination?',
		options: [
			{ value: '', text: '' },
			{ value: 'inspector-1', text: 'Inspector 1' },
			{ value: 'inspector-2', text: 'Inspector 2' },
			{ value: 'inspector-3', text: 'Inspector 3' },
			{ value: 'inspector-4', text: 'Inspector 4' }
		],
		fieldName: 'examiningInspector1',
		url: 'examining-inspector-1',
		title: 'Examining Inspector 1',
		validators: [
			new RequiredValidator('Input Examining Inspector 1'),
			uniqueExaminingInspectorValidator('examiningInspector1')
		]
	},
	examiningInspector2: {
		type: COMPONENT_TYPES.SELECT,
		question: 'Which Inspector is assigned for Examination?',
		options: [
			{ value: '', text: '' },
			{ value: 'inspector-1', text: 'Inspector 1' },
			{ value: 'inspector-2', text: 'Inspector 2' },
			{ value: 'inspector-3', text: 'Inspector 3' },
			{ value: 'inspector-4', text: 'Inspector 4' }
		],
		fieldName: 'examiningInspector2',
		url: 'examining-inspector-2',
		title: 'Examining Inspector 2',
		validators: [
			new RequiredValidator('Input Examining Inspector 2'),
			uniqueExaminingInspectorValidator('examiningInspector2')
		]
	},
	examiningInspector3: {
		type: COMPONENT_TYPES.SELECT,
		question: 'Which Inspector is assigned for Examination?',
		options: [
			{ value: '', text: '' },
			{ value: 'inspector-1', text: 'Inspector 1' },
			{ value: 'inspector-2', text: 'Inspector 2' },
			{ value: 'inspector-3', text: 'Inspector 3' },
			{ value: 'inspector-4', text: 'Inspector 4' }
		],
		fieldName: 'examiningInspector3',
		url: 'examining-inspector-3',
		title: 'Examining Inspector 3',
		validators: [
			new RequiredValidator('Input Examining Inspector 3'),
			uniqueExaminingInspectorValidator('examiningInspector3')
		]
	},
	qaInspector1: {
		type: COMPONENT_TYPES.SELECT,
		question: 'Which Inspector is assigned for QA?',
		options: [
			{ value: '', text: '' },
			{ value: 'inspector-1', text: 'Inspector 1' },
			{ value: 'inspector-2', text: 'Inspector 2' },
			{ value: 'inspector-3', text: 'Inspector 3' },
			{ value: 'inspector-4', text: 'Inspector 4' }
		],
		fieldName: 'qaInspector1',
		url: 'qa-inspector-1',
		title: 'QA Inspector 1',
		validators: [new RequiredValidator('Input QA Inspector 1')],
		inputAttributes: { 'data-cy': 'inspector-qa-1' }
	},
	qaInspector2: {
		type: COMPONENT_TYPES.SELECT,
		question: 'Which Inspector is assigned for QA?',
		options: [
			{ value: '', text: '' },
			{ value: 'inspector-1', text: 'Inspector 1' },
			{ value: 'inspector-2', text: 'Inspector 2' },
			{ value: 'inspector-3', text: 'Inspector 3' },
			{ value: 'inspector-4', text: 'Inspector 4' }
		],
		fieldName: 'qaInspector2',
		url: 'qa-inspector-2',
		title: 'QA Inspector 2',
		validators: [new RequiredValidator('Input QA Inspector 2')],
		inputAttributes: { 'data-cy': 'inspector-qa-2' }
	},
	qaInspector3: {
		type: COMPONENT_TYPES.SELECT,
		question: 'Which Inspector is assigned for QA?',
		options: [
			{ value: '', text: '' },
			{ value: 'inspector-1', text: 'Inspector 1' },
			{ value: 'inspector-2', text: 'Inspector 2' },
			{ value: 'inspector-3', text: 'Inspector 3' },
			{ value: 'inspector-4', text: 'Inspector 4' }
		],
		fieldName: 'qaInspector3',
		url: 'qa-inspector-3',
		title: 'QA Inspector 3',
		validators: [new RequiredValidator('Input QA Inspector 3')],
		inputAttributes: { 'data-cy': 'inspector-qa-3' }
	},

	//gateway 1
	noticeOfIntentionPublishDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When was the Notice of Intention published?',
		fieldName: 'noticeOfIntention',
		url: 'notice-of-intention-publish-date',
		title: 'Notice of Intention publish date',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'notice-of-intention-publish-date' }
	},
	gateway1ExpectedDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'What is the expected Gateway 1 date?',
		fieldName: 'expectedGateway1Date',
		url: 'expected-gateway-1-date',
		title: 'Expected',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'expected-gateway-1-date' }
	},
	gateway1ActualDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When was Gateway 1 completed?',
		fieldName: 'completedGateway1Date',
		url: 'completed-gateway-1-date',
		title: 'Submission received',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'completed-gateway-1-date' }
	},
	slaSentDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When was the SLA sent?',
		fieldName: 'slaSentDate',
		url: 'sla-sent-date',
		title: 'SLA sent date',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'sla-sent-date' }
	},
	signedSla: {
		type: CUSTOM_COMPONENTS.FILE_UPLOADER,
		title: 'Signed SLA',
		question: 'Upload signed SLA',
		fieldName: 'signedSla',
		url: 'signed-sla',
		allowedFileExtensions: SIGNED_SLA_ALLOWED_EXTENSIONS,
		allowedMimeTypes: Object.keys(MIME_TYPE_MAP)
			.filter((key) => SIGNED_SLA_ALLOWED_EXTENSIONS.includes(key))
			.map((key) => MIME_TYPE_MAP[key])
			.flat(),
		maxFileSizeBytes: SIGNED_SLA_FILE_UPLOAD_LIMIT_BYTES,
		maxFileSizeLabel: formatByteCountIntoHumanReadableMemoryUnit(SIGNED_SLA_FILE_UPLOAD_LIMIT_BYTES),
		maxFilesPerUpload: MAX_NO_OF_FILES_TO_UPLOAD,
		maxTotalUploadSizeBytes: TOTAL_FILE_UPLOAD_LIMIT,
		maxTotalUploadSizeLabel: formatByteCountIntoHumanReadableMemoryUnit(TOTAL_FILE_UPLOAD_LIMIT),
		multiple: true,
		text: {
			caption: 'Signed SLA',
			introduction: 'Upload a file',
			fileRequirementsText: `Each file must be a ${formatFileExtensionsIntoHumanReadableList(SIGNED_SLA_ALLOWED_EXTENSIONS)} and smaller than ${formatByteCountIntoHumanReadableMemoryUnit(SIGNED_SLA_FILE_UPLOAD_LIMIT_BYTES)}.`,
			chooseFilesButtonText: 'Choose files',
			dropInstructionText: 'or drop files',
			continueButtonText: 'Continue'
		},
		validators: [
			new FileUploadRequiredValidator('signedSla', 'Upload at least one signed SLA document before continuing')
		]
	},
	slaReceivedDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When was the SLA received?',
		fieldName: 'slaReceivedDate',
		url: 'sla-received-date',
		title: 'SLA received date',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'sla-received-date' }
	},
	dsaCheck: {
		type: COMPONENT_TYPES.RADIO,
		question: 'Does the LPA have a Data Sharing Agreement (DSA)?',
		fieldName: 'dsaChecked',
		url: 'dsa-checked',
		title: 'Data Sharing Agreement (DSA) check',
		options: [
			{ value: DSA_CHECKED_ID.YES, text: 'Yes' },
			{ value: DSA_CHECKED_ID.NO, text: 'No' }
		],
		validators: [new RequiredValidator('Select an option')]
	},
	programmeOfficerDetails: {
		type: CUSTOM_COMPONENTS.CUSTOM_MULTI_FIELD_INPUT,
		inputFields: [
			{
				type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
				fieldName: 'programmeOfficerFirstName',
				label: 'First name',
				title: 'Programme Officer first name',
				attributes: { 'data-cy': 'programme-officer-first-name' }
			},
			{
				type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
				fieldName: 'programmeOfficerLastName',
				label: 'Last name',
				title: 'Programme Officer last name',
				attributes: { 'data-cy': 'programme-officer-last-name' }
			},
			{
				type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
				fieldName: 'programmeOfficerEmail',
				label: 'Email address',
				title: 'Programme Officer email address',
				attributes: { 'data-cy': 'programme-officer-email' }
			}
		],
		validators: [
			new MultiFieldInputValidator({
				fields: [
					{
						fieldName: 'programmeOfficerFirstName',
						validators: [new RequiredValidator('Input a first name')]
					},
					{
						fieldName: 'programmeOfficerLastName',
						validators: [new RequiredValidator('Input a last name')]
					},
					{
						fieldName: 'programmeOfficerEmail',
						validators: [new RequiredValidator('Input an email address')]
					}
				]
			})
		],
		question: 'Programme Officer details',
		fieldName: 'programmeOfficerDetails',
		url: 'programme-officer',
		title: 'Programme officer'
	},
	examinationDocumentsCheck: {
		type: CUSTOM_COMPONENTS.CUSTOM_EXAMINATION_DOCUMENTS_VIEW,
		title: 'Examination documents',
		question: 'Examination documents',
		fieldName: 'examinationDocuments',
		url: 'examination-documents'
	},
	programmeOfficerDetailsExam: {
		type: CUSTOM_COMPONENTS.CUSTOM_MULTI_FIELD_INPUT,
		inputFields: [
			{
				type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
				fieldName: 'programmeOfficerFirstName',
				label: 'First name',
				title: 'Programme Officer first name',
				attributes: { 'data-cy': 'programme-officer-first-name' }
			},
			{
				type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
				fieldName: 'programmeOfficerLastName',
				label: 'Last name',
				title: 'Programme Officer last name',
				attributes: { 'data-cy': 'programme-officer-last-name' }
			},
			{
				type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
				fieldName: 'programmeOfficerEmail',
				label: 'Email address',
				title: 'Programme Officer email address',
				attributes: { 'data-cy': 'programme-officer-email' }
			},
			{
				type: COMPONENT_TYPES.SINGLE_LINE_INPUT,
				fieldName: 'programmeOfficerPhone',
				label: 'Phone number (optional)',
				title: 'Programme officer phone number',
				excludeFromSummary: true,
				attributes: { 'data-cy': 'programme-officer-phone' }
			}
		],
		validators: [
			new MultiFieldInputValidator({
				fields: [
					{
						fieldName: 'programmeOfficerFirstName',
						validators: [new RequiredValidator('Input a first name')]
					},
					{
						fieldName: 'programmeOfficerLastName',
						validators: [new RequiredValidator('Input a last name')]
					},
					{
						fieldName: 'programmeOfficerEmail',
						validators: [new RequiredValidator('Input an email address')]
					}
				]
			})
		],
		question: 'Programme officer details',
		fieldName: 'programmeOfficerDetails',
		url: 'programme-officer',
		title: 'Programme officer'
	},
	//gateway 2
	gateway2ExpectedDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'What is the expected Gateway 2 date?',
		fieldName: 'expectedDate',
		url: 'gateway-2-expected-date',
		title: 'Expected',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'gateway-2-expected-date' }
	},
	gateway2ActualDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When was Gateway 2 completed?',
		fieldName: 'actualDate',
		url: 'gateway-2-actual-date',
		title: 'Submission received',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'gateway-2-actual-date' }
	},
	gateway2Documents: {
		type: CUSTOM_COMPONENTS.CUSTOM_FILE_REVIEWER,
		title: 'Submission documents',
		question: 'Submitted GW2 documents',
		fieldName: 'gateway2Documents'
	},
	digitalSupportingMaterial: {
		...FRONT_OFFICE_GW2_TEXT_QUESTIONS.digitalSupportingMaterial,
		html: undefined
	},
	gateway2AssessorsName: {
		type: COMPONENT_TYPES.SELECT,
		question: 'Who is the Gateway 2 assessor?',
		options: [
			{ value: '', text: '' },
			{ value: 'assessor-1', text: 'Assessor 1' },
			{ value: 'assessor-2', text: 'Assessor 2' },
			{ value: 'assessor-3', text: 'Assessor 3' },
			{ value: 'assessor-4', text: 'Assessor 4' }
		],
		fieldName: 'assessorName',
		url: 'assessor-gateway-2',
		title: 'Assessor',
		viewData: { continueButtonText: 'Continue' },
		validators: [new RequiredValidator('Select a name')],
		inputAttributes: { 'data-cy': 'gateway-2-assessor' }
	},
	assessorDateOfAppointment: {
		type: COMPONENT_TYPES.DATE,
		question: 'When was the Gateway 2 assessor appointed?',
		fieldName: 'assessorAppointmentDate',
		url: 'gateway-2-assessor-appointed',
		title: 'Appointed',
		validators: [new DateValidator('a valid date')],
		inputAttributes: { 'data-cy': 'gateway-2-assessor-appointed' }
	},
	gateway2WorkshopDocuments: {
		type: CUSTOM_COMPONENTS.FILE_UPLOADER,
		title: 'Workshop documents',
		question: 'Upload workshop documents',
		fieldName: 'gateway2WorkshopDocuments',
		url: 'gateway-2-workshop-documents',
		notStartedText: 'Not provided',
		allowedFileExtensions: GATEWAY_2_WORKSHOP_DOCUMENTS_ALLOWED_EXTENSIONS,
		allowedMimeTypes: Object.keys(MIME_TYPE_MAP)
			.filter((key) => GATEWAY_2_WORKSHOP_DOCUMENTS_ALLOWED_EXTENSIONS.includes(key))
			.map((key) => MIME_TYPE_MAP[key])
			.flat(),
		maxFileSizeBytes: GATEWAY_2_WORKSHOP_DOCUMENTS_FILE_UPLOAD_LIMIT_BYTES,
		maxFileSizeLabel: formatByteCountIntoHumanReadableMemoryUnit(GATEWAY_2_WORKSHOP_DOCUMENTS_FILE_UPLOAD_LIMIT_BYTES),
		maxFilesPerUpload: MAX_NO_OF_FILES_TO_UPLOAD,
		maxTotalUploadSizeBytes: TOTAL_FILE_UPLOAD_LIMIT,
		maxTotalUploadSizeLabel: formatByteCountIntoHumanReadableMemoryUnit(TOTAL_FILE_UPLOAD_LIMIT),
		multiple: true,
		text: {
			caption: undefined, //written to in journey.ts
			introduction: 'Upload a file',
			fileRequirementsText: `Each file must be a ${formatFileExtensionsIntoHumanReadableList(GATEWAY_2_WORKSHOP_DOCUMENTS_ALLOWED_EXTENSIONS)} and smaller than ${formatByteCountIntoHumanReadableMemoryUnit(GATEWAY_2_WORKSHOP_DOCUMENTS_FILE_UPLOAD_LIMIT_BYTES)}.<br><br>The total size of your uploaded files must be smaller than 1GB.`,
			chooseFilesButtonText: 'Choose files',
			dropInstructionText: 'or drop files',
			continueButtonText: 'Continue'
		},
		validators: [
			new FileUploadRequiredValidator(
				'gateway2WorkshopDocuments',
				'Upload at least one tbd workshop document before continuing'
			)
		]
	},
	...gateway2WorkshopQuestions,
	gateway2WorkshopDates: {
		type: CUSTOM_COMPONENTS.CUSTOM_WORKSHOP_DATES,
		title: 'Workshop dates',
		question: 'Workshop dates',
		fieldName: 'workshops',
		url: 'gateway-2-workshop-dates'
	},
	reportIssuedDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When was the report issued?',
		fieldName: 'reportIssuedDate',
		url: 'gateway-2-report-issued-date',
		title: 'Report issued',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'gateway-2-report-issued-date' }
	},
	reportPublishedDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When was the report published by the LPA?',
		fieldName: 'reportPublishedByLPA',
		url: 'gateway-2-report-published-date',
		title: 'Report published',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'gateway-2-report-published-date' }
	},
	gateway2Report: {
		type: CUSTOM_COMPONENTS.FILE_UPLOADER,
		title: 'Issue Gateway 2 report',
		question: 'Upload Gateway 2 report',
		fieldName: 'gateway2Report',
		url: 'gateway-2-report',
		allowedFileExtensions: GATEWAY_SUBMISSION_ALLOWED_EXTENSIONS,
		allowedMimeTypes: Object.keys(MIME_TYPE_MAP)
			.filter((key) => GATEWAY_SUBMISSION_ALLOWED_EXTENSIONS.includes(key))
			.map((key) => MIME_TYPE_MAP[key])
			.flat(),
		maxFileSizeBytes: GATEWAY_SUBMISSION_FILE_UPLOAD_LIMIT_BYTES,
		maxFileSizeLabel: formatByteCountIntoHumanReadableMemoryUnit(GATEWAY_SUBMISSION_FILE_UPLOAD_LIMIT_BYTES),
		maxFilesPerUpload: 1,
		maxTotalUploadSizeBytes: TOTAL_FILE_UPLOAD_LIMIT,
		maxTotalUploadSizeLabel: formatByteCountIntoHumanReadableMemoryUnit(TOTAL_FILE_UPLOAD_LIMIT),
		multiple: true,
		text: {
			caption: 'Issue report',
			introduction: 'Upload a file',
			fileRequirementsText: `Each file must be a ${formatFileExtensionsIntoHumanReadableList(GATEWAY_SUBMISSION_ALLOWED_EXTENSIONS)} and smaller than 250MB.`,
			totalUploadSizeText: 'The total size of your uploaded files must be smaller than 1GB.',
			chooseFilesButtonText: 'Choose files',
			dropInstructionText: 'or drop files',
			continueButtonText: 'Continue'
		},
		validationMessages: {
			noFile: 'Please upload your Gateway 2 report',
			incompatibleFileType: 'Please upload a compatible file type',
			fileTooLarge: 'File too large',
			totalFileSizeTooLarge: 'Total file size is too large'
		},
		validators: [new FileUploadRequiredValidator('gateway2Report', 'Please upload your Gateway 2 report')]
	},
	gateway2ReportManage: {
		type: CUSTOM_COMPONENTS.CUSTOM_FILE_MANAGER,
		title: 'Manage Gateway 2 report documents',
		question: 'Examination report',
		fieldName: 'gateway2Report',
		url: 'gateway-2-report-manage',
		viewData: { uploadQuestionUrl: 'gateway-2-report' }
	},
	//gateway 3
	gateway3ExpectedDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'What is the expected Gateway 3 date?',
		fieldName: 'expectedDate',
		url: 'gateway-3-expected-date',
		title: 'Expected',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'gateway-3-expected-date' }
	},
	gateway3ActualDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When was Gateway 3 completed?',
		fieldName: 'actualDate',
		url: 'gateway-3-actual-date',
		title: 'Submission received',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'gateway-3-actual-date' }
	},
	gateway3AssessorsName: {
		type: COMPONENT_TYPES.SELECT,
		question: 'Who is the Gateway 3 assessor?',
		options: [
			{ value: '', text: '' },
			{ value: 'assessor-1', text: 'Assessor 1' },
			{ value: 'assessor-2', text: 'Assessor 2' },
			{ value: 'assessor-3', text: 'Assessor 3' },
			{ value: 'assessor-4', text: 'Assessor 4' }
		],
		fieldName: 'assessorName',
		url: 'gateway-3-assessor-name',
		title: 'Assessor',
		viewData: { continueButtonText: 'Continue' },
		validators: [new RequiredValidator('Select a name')],
		inputAttributes: { 'data-cy': 'gateway-3-assessor' }
	},
	gateway3AssessorDateOfAppointment: {
		type: COMPONENT_TYPES.DATE,
		question: 'When was the Gateway 3 assessor appointed?',
		fieldName: 'assessorAppointmentDate',
		url: 'gateway-3-assessor-date-of-appointment',
		title: 'Appointed',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'gateway-3-assessor-date-of-appointment' }
	},
	// Examination
	expectedSubmissionForExaminationDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When is the expected examination date?',
		fieldName: 'expectedSubmissionForExaminationDate',
		url: 'examination-expected-submission-date',
		title: 'Expected',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'examination-expected-submission-date' }
	},
	submissionForExaminationDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When is the actual examination date?',
		fieldName: 'submissionForExaminationDate',
		url: 'examination-actual-submission-date',
		title: 'Submission received',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'examination-actual-submission-date' }
	},
	examiningInspectorAppointmentDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When were the examining Inspectors appointed?',
		fieldName: 'examiningInspectorAppointmentDate',
		url: 'examination-examining-inspector-appointment-date',
		title: 'Examining Inspector(s) appointment date',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'examination-examining-inspector-appointment-date' }
	},
	...examinationHearingQuestions,
	letterSentToMHCLGDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When was the 48-hour protocol letter sent to MHCLG?',
		fieldName: 'letterSentToMHCLGDate',
		url: 'letter-sent-to-mhclg-date',
		title: 'Letter sent to MHCLG date',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'letter-sent-to-mhclg-date' }
	},
	letterIssueDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When was the letter sent to the LPA?',
		fieldName: 'letterIssueDate',
		url: 'letter-issue-date',
		title: 'Letter issue date',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'letter-issue-date' }
	},
	qaDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When was the report sent to the QA inspector?',
		fieldName: 'QADate',
		url: 'qa-date',
		title: 'Report sent to QA inspector',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'qa-date' }
	},
	sentToPanelDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When was the report sent to the panel?',
		fieldName: 'reportSentToPanelDate',
		url: 'report-sent-to-panel-date',
		title: 'Sent to panel date',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'report-sent-to-panel-date' }
	},
	panelResponseSentToInspector: {
		type: COMPONENT_TYPES.DATE,
		question: 'When did the panel send its QA response to the Inspector?',
		fieldName: 'panelResponseToInspectorDate',
		url: 'panel-response-to-inspector-date',
		title: 'QA panel response sent to Inspector',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'rpanel-response-to-inspector-date' }
	},
	factCheckDateReceivedFromInspector: {
		type: COMPONENT_TYPES.DATE,
		question: 'When did the Inspector issue the Fact Check?',
		fieldName: 'factCheckDateReceivedFromInspector',
		url: 'fact-check-date-received-from-inspector',
		title: 'Fact Check date received from Inspector',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'fact-check-date-received-from-inspector' }
	},
	factCheckDueDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When is the Fact Check expected to be sent to the LPA?',
		fieldName: 'factCheckDueDate',
		url: 'fact-check-due-date',
		title: 'Fact Check due date',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'fact-check-due-date' }
	},
	factCheckActualDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When was the Fact Check actually sent to the LPA?',
		fieldName: 'factCheckActualDate',
		url: 'fact-check-actual-date',
		title: 'Fact Check actual date',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'fact-check-actual-date' }
	},
	factCheckReceivedBackFromLPADate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When was the Fact Check returned?',
		fieldName: 'factCheckReceivedBackFromLPADate',
		url: 'fact-check-received-back-from-lpa-date',
		title: 'Fact Check received back from LPA',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'fact-check-received-back-from-lpa-date' }
	},
	finalReportIssueDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When was the final report issued?',
		fieldName: 'finalReportIssueDate',
		url: 'final-report-issue-date',
		title: 'Final report issue date',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'final-report-issue-date' }
	},
	withdrawnDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When was the plan withdrawn?',
		fieldName: 'withdrawnDate',
		url: 'withdrawn-date',
		title: 'Withdrawn date',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'withdrawn-date-date' }
	},
	isSound: {
		type: COMPONENT_TYPES.RADIO,
		options: [
			{ text: 'Sound', value: 'sound' },
			{ text: 'Sound with modifications', value: 'sound-with-modifications' },
			{ text: 'Unsound', value: 'unsound' }
		],
		question: 'Plan outcome',
		fieldName: 'isSound',
		url: 'plan-outcome',
		title: 'Outcome',
		validators: [new RequiredValidator('Select a plan outcome')],
		inputAttributes: { 'data-cy': 'plan-outcome' }
	},
	soundUnsoundDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When was the plan confirmed as sound or unsound?',
		fieldName: 'soundUnsoundDate',
		url: 'sound-unsound-date',
		title: 'Report issued',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'sound-unsound-date' }
	},
	adoptionDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When was the plan adopted?',
		fieldName: 'adoptionDate',
		url: 'adoption-date',
		title: 'Adoption date',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'adoption-date-date' }
	},
	approvedForCILDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When was the plan approved for CIL?',
		fieldName: 'approvedForCILDate',
		url: 'approved-for-cil-date',
		title: 'Approved for CIL date',
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'approved-for-cil-date' }
	},
	caseNotes: {
		type: CUSTOM_COMPONENTS.CUSTOM_NOTE_INPUT,
		question: 'Case notes',
		fieldName: 'notes',
		title: 'Case notes',
		titleSingular: 'Case note',
		url: 'case-notes',
		showManageListQuestions: true,
		showAnswersInSummary: true,
		validators: [
			new StringValidator({
				minLength: {
					minLength: 1,
					minLengthMessage: 'Please ensure your note contains text'
				},
				maxLength: {
					maxLength: 500,
					maxLengthMessage: 'Please ensure your note contains up to 500 characters'
				}
			})
		]
	},
	examinationReport: {
		type: CUSTOM_COMPONENTS.FILE_UPLOADER,
		title: 'Examination report',
		question: 'Upload final report and supporting documents',
		fieldName: 'examinationReport',
		url: 'examination-report',
		formatSummaryValue: ({ answer }: { answer: unknown }) => {
			const count = Array.isArray(answer) ? answer.length : 0;
			return count === 0 ? 'Not provided' : `${count} document${count === 1 ? '' : 's'} added`;
		},
		allowedFileExtensions: GATEWAY_SUBMISSION_ALLOWED_EXTENSIONS,
		allowedMimeTypes: Object.keys(MIME_TYPE_MAP)
			.filter((key) => GATEWAY_SUBMISSION_ALLOWED_EXTENSIONS.includes(key))
			.map((key) => MIME_TYPE_MAP[key])
			.flat(),
		maxFileSizeBytes: GATEWAY_SUBMISSION_FILE_UPLOAD_LIMIT_BYTES,
		maxFileSizeLabel: formatByteCountIntoHumanReadableMemoryUnit(GATEWAY_SUBMISSION_FILE_UPLOAD_LIMIT_BYTES),
		maxFilesPerUpload: 10,
		maxTotalUploadSizeBytes: TOTAL_FILE_UPLOAD_LIMIT,
		maxTotalUploadSizeLabel: formatByteCountIntoHumanReadableMemoryUnit(TOTAL_FILE_UPLOAD_LIMIT),
		multiple: true,
		text: {
			caption: 'Examination outcome',
			introduction: 'You should add the final report and main modifications as separate documents.',
			fileRequirementsText: `Each file must be a ${formatFileExtensionsIntoHumanReadableList(GATEWAY_SUBMISSION_ALLOWED_EXTENSIONS)} and smaller than 250MB.`,
			totalUploadSizeText: 'The total size of your uploaded files must be smaller than 1GB.',
			chooseFilesButtonText: 'Choose files',
			dropInstructionText: 'or drop files',
			continueButtonText: 'Continue'
		},
		validationMessages: {
			noFile: 'Please upload the examination report',
			incompatibleFileType: 'Please upload a compatible file type',
			fileTooLarge: 'File too large',
			totalFileSizeTooLarge: 'Total file size is too large'
		},
		validators: [new FileUploadRequiredValidator('examinationReport', 'Please upload the examination report')]
	},
	examinationReportManage: {
		type: CUSTOM_COMPONENTS.CUSTOM_FILE_MANAGER,
		title: 'Manage report and main modifications',
		question: 'Examination report',
		fieldName: 'examinationReport',
		url: 'examination-report-manage',
		viewData: { uploadQuestionUrl: 'examination-report' }
	},
	hearingDates: {
		type: CUSTOM_COMPONENTS.CUSTOM_HEARING_DATES,
		title: 'Hearing dates',
		question: 'Hearing dates',
		fieldName: 'hearings',
		url: 'examination-hearing-dates'
	},
	miqs: {
		type: CUSTOM_COMPONENTS.FILE_UPLOADER,
		title: 'MIQs',
		question: 'Upload MIQ documents',
		fieldName: 'miqs',
		url: 'miqs',
		allowedFileExtensions: MIQ_DOCUMENTS_ALLOWED_EXTENSIONS,
		allowedMimeTypes: Object.keys(MIME_TYPE_MAP)
			.filter((key) => MIQ_DOCUMENTS_ALLOWED_EXTENSIONS.includes(key))
			.map((key) => MIME_TYPE_MAP[key])
			.flat(),
		maxFileSizeBytes: MIQ_DOCUMENTS_FILE_UPLOAD_LIMIT_BYTES,
		maxFileSizeLabel: formatByteCountIntoHumanReadableMemoryUnit(MIQ_DOCUMENTS_FILE_UPLOAD_LIMIT_BYTES),
		maxFilesPerUpload: MAX_NO_OF_FILES_TO_UPLOAD,
		maxTotalUploadSizeBytes: TOTAL_FILE_UPLOAD_LIMIT,
		maxTotalUploadSizeLabel: formatByteCountIntoHumanReadableMemoryUnit(TOTAL_FILE_UPLOAD_LIMIT),
		multiple: true,
		text: {
			caption: 'MIQs',
			introduction: 'Upload files',
			fileRequirementsText: `Each file must be a ${formatFileExtensionsIntoHumanReadableList(MIQ_DOCUMENTS_ALLOWED_EXTENSIONS)} and smaller than ${formatByteCountIntoHumanReadableMemoryUnit(MIQ_DOCUMENTS_FILE_UPLOAD_LIMIT_BYTES)}.`,
			chooseFilesButtonText: 'Choose files',
			dropInstructionText: 'or drop files',
			continueButtonText: 'Continue',
			totalUploadSizeText: 'The total size of your uploaded files must be smaller than 1GB.'
		},
		validators: [new FileUploadRequiredValidator('miqs', 'Choose a file to upload')]
	},
	qaInspectorName: {
		type: COMPONENT_TYPES.SELECT,
		question: 'Who is the QA inspector?',
		options: [
			{ value: '', text: '' },
			{ value: 'inspector-1', text: 'Inspector 1' },
			{ value: 'inspector-2', text: 'Inspector 2' },
			{ value: 'inspector-3', text: 'Inspector 3' },
			{ value: 'inspector-4', text: 'Inspector 4' }
		],
		fieldName: 'qaInspectorName',
		url: 'who-is-the-qa-inspector',
		title: 'Who is the QA inspector?',
		validators: [new RequiredValidator('Select a QA inspector')],
		inputAttributes: { 'data-cy': 'qa-inspector-name' }
	},
	qaInspectorAppointmentDate: {
		type: COMPONENT_TYPES.DATE,
		question: 'When was the QA inspector appointed?',
		fieldName: 'qaInspectorAppointmentDate',
		url: 'when-was-the-qa-inspector-appointed',
		title: 'When was the QA inspector appointed?',
		// DateValidator already requires the field and shows 'Enter a valid date';
		// RequiredValidator must not be used on date questions because it checks
		// req.body[fieldName], which the _day/_month/_year inputs never set
		validators: [new DateValidator(' a valid date')],
		inputAttributes: { 'data-cy': 'qa-inspector-appointment-date' }
	},
	...examinationPauseQuestions,
	...gateway3Questions,
	...gw2QuestionsWithContinue
};

// LP-1018: the examination tab's Inspectors section replaces the numbered legacy
// inspector rows with a single add-inspector journey. The questions are cloned with
// their own urls so the new journey is distinct from the legacy rows; the error
// messaging stays the same as the existing pages
caseQuestions.examiningInspectorExam = {
	...caseQuestions.examiningInspector1,
	question: 'Who is the examining inspector?',
	url: 'who-is-the-examining-inspector',
	title: 'Who is the examining inspector?',
	validators: [new RequiredValidator('Input Examining Inspector 1')]
};
caseQuestions.examiningInspectorAppointmentDateExam = {
	...caseQuestions.examiningInspectorAppointmentDate,
	question: 'When was the inspector appointed?',
	url: 'when-was-the-inspector-appointed',
	title: 'When was the inspector appointed?'
};

// Some questions require copies in order to be used in different conditions.
// e.g. isSoundNavigation and isSoundOutcome are used in different areas but are the same field/question.
for (const key of ['isSound', 'soundUnsoundDate', 'adoptionDate', 'approvedForCILDate']) {
	caseQuestions[`${key}Outcome`] = { ...caseQuestions[key] };
}
caseQuestions.isSoundNavigation = { ...caseQuestions.isSound };

caseQuestions.timetableGateway3ExpectedDate = {
	...caseQuestions.gateway3ExpectedDate,
	fieldName: 'gateway3ExpectedDate'
};
caseQuestions.timetableGateway3ActualDate = {
	...caseQuestions.gateway3ActualDate,
	fieldName: 'gateway3ActualDate'
};
caseQuestions.timetableGateway3CompletionDate = {
	...gateway3BaseQuestions.gateway3CompletionDate,
	fieldName: 'gateway3CompletionDate',
	url: 'timetable-gateway-3-completion-date'
};

// LPBO-478: the Examination tab's simplified QA and Fact-check sections use copy that
// differs from the shared questions, which are also rendered by the Timetable journey
// (title is the row heading shown on the tab). Clone with the Examination tab titles so
// edits here do not affect other journeys.
caseQuestions.qaDateExam = { ...caseQuestions.qaDate, title: 'Report sent to QA inspector', url: 'qa-date-exam' };
caseQuestions.sentToPanelDateExam = {
	...caseQuestions.sentToPanelDate,
	title: 'Report sent to QA panel',
	url: 'report-sent-to-panel-date-exam'
};
caseQuestions.panelResponseSentToInspectorExam = {
	...caseQuestions.panelResponseSentToInspector,
	title: 'QA response sent to Inspector',
	url: 'panel-response-to-inspector-date-exam'
};
caseQuestions.factCheckDateReceivedFromInspectorExam = {
	...caseQuestions.factCheckDateReceivedFromInspector,
	title: 'Report sent to QA for fact-check',
	url: 'fact-check-date-received-from-inspector-exam'
};
caseQuestions.factCheckDueDateExam = {
	...caseQuestions.factCheckDueDate,
	title: 'LPA response due',
	url: 'fact-check-due-date-exam'
};
caseQuestions.factCheckReceivedBackFromLPADateExam = {
	...caseQuestions.factCheckReceivedBackFromLPADate,
	title: 'LPA response received',
	url: 'fact-check-received-back-from-lpa-date-exam'
};

export const fileUploadQuestionProperties = Object.fromEntries(
	Object.entries(caseQuestions).filter(([, v]) => v.type === CUSTOM_COMPONENTS.FILE_UPLOADER)
) as Record<string, FileUploaderQuestionProps>;

function exposeViewDataOnQuestion(question: Question) {
	const toViewModel = question.toViewModel.bind(question);
	question.toViewModel = (options) => {
		const viewModel = toViewModel(options);
		Object.assign(viewModel.question, { viewData: question.viewData });
		return viewModel;
	};
}

export const questions = createQuestions(
	caseQuestions,
	allQuestionClasses,
	{},
	{ continueButtonText: 'Save and continue' }
);

Object.values(questions).forEach(exposeViewDataOnQuestion);

/**
 * Create a gateway 3 decision question. Stored here due to needing access to gateway3Questions.
 * @param submissionId - the number of the submission.
 * @param pageCaption - the page caption shown above the question title.
 * @returns a Question object for the gateway 3 decision question.
 */
export function createGateway3DecisionQuestion(submissionId: number, pageCaption: string): Question {
	const questionKey = `gateway3Decision-${submissionId}`;
	const questionConfig = gateway3Questions[questionKey];

	const decisionQuestion = createQuestions(
		{
			[questionKey]: {
				...questionConfig,
				viewData: { ...questionConfig.viewData, pageCaption }
			}
		},
		allQuestionClasses,
		{},
		{ continueButtonText: 'Continue' }
	)[questionKey];

	exposeViewDataOnQuestion(decisionQuestion);
	return decisionQuestion;
}

/**
 * Create the add QA inspector questions with the plan reference as the page caption.
 * Created per request so the shared questions are not changed; forms-question.njk shows
 * `question.viewData.pageCaption` above the question heading.
 * @param pageCaption - the page caption shown above the question title.
 * @returns the qaInspectorName and qaInspectorAppointmentDate questions.
 */
export function createQaInspectorQuestions(pageCaption: string): Record<string, Question> {
	const qaQuestions = createQuestions(
		Object.fromEntries(
			['qaInspectorName', 'qaInspectorAppointmentDate'].map((key) => [
				key,
				{ ...caseQuestions[key], viewData: { ...caseQuestions[key].viewData, pageCaption } }
			])
		),
		allQuestionClasses,
		{},
		{ continueButtonText: 'Save and continue' }
	);

	Object.values(qaQuestions).forEach(exposeViewDataOnQuestion);
	return qaQuestions;
}

// LPBO-478: unanswered rows in the Examination tab's simplified QA/Fact-check sections show 'Not provided'
// (these clones are only used by the examination journey, so the text override does not affect other journeys)
for (const key of [
	'qaDateExam',
	'sentToPanelDateExam',
	'panelResponseSentToInspectorExam',
	'factCheckDateReceivedFromInspectorExam',
	'factCheckDueDateExam',
	'factCheckReceivedBackFromLPADateExam'
]) {
	questions[key].notStartedText = 'Not provided';
}
// Some questions require different submit button text
for (const prefix of ['examinationPauseDetail', 'examinationRestartDetail']) {
	const questionsStartingWithPrefix = Object.fromEntries(
		Object.entries(questions).filter(([k]) => k.startsWith(prefix))
	);
	for (const question of Object.values(questionsStartingWithPrefix)) {
		question.continueButtonText = 'Submit';
	}
}

Object.keys(examinationHearingQuestions).forEach((key) => {
	questions[key].continueButtonText = 'Continue';
});

Object.keys(gateway2WorkshopQuestions).forEach((key) => {
	questions[key].continueButtonText = 'Continue';
});

// The plan outcome / is sound question appears before the file upload so it's row must be hidden.
questions.isSoundNavigation.taskList = false;
questions.examinationReportManage.taskList = false;

// Only editable once a submission has proceeded to examination (i.e. a date is present)
const timetableGateway3CompletionDate = questions.timetableGateway3CompletionDate;
const defaultGetAction = timetableGateway3CompletionDate.getAction;
timetableGateway3CompletionDate.getAction = function (sectionSegment: string, journey: any, answer: unknown) {
	if (!answer) return undefined;
	return defaultGetAction.call(this, sectionSegment, journey, answer);
};

questions.examinationWebsite.formatAnswerForSummary = function (sectionSegment: string, journey: any, answer: string) {
	// Prepend https:// to the answer if it doesn't already start with http:// or https://
	const href = answer && !/^https?:\/\//i.test(answer) ? `https://${answer}` : answer;

	const value = answer
		? `<a href="${href}" class="govuk-link" rel="noreferrer noopener" target="_blank">${answer}</a>`
		: this.notStartedText;
	return [{ key: this.title, value, action: this.getAction(sectionSegment, journey, answer) }];
};

export async function updateQuestionsWithOptions(service: ManageService, req: Request, questions: Record<string, any>) {
	await loadCaseOfficerOptions(service, req, questions);
	await loadInspectorOptions(service, req, questions);
	questions.lpa.options = await loadLpaOptions(service, true);
}

export async function getQuestions(
	service: ManageService,
	req: Request
): Promise<Record<string, ManageQuestionConfig>> {
	await updateQuestionsWithOptions(service, req, questions);

	const rawReference = req.params?.reference;
	const reference = Array.isArray(rawReference) ? rawReference[0] : rawReference;

	let lpaCount = 0;

	if (reference) {
		const currentCase = await service.db.case.findUnique({
			where: { reference },
			select: { _count: { select: { lpas: true } } }
		});

		lpaCount = currentCase ? currentCase._count.lpas : 0;
	}

	questions.checkLpas.title = lpaCount > 1 ? 'Planning authorities' : 'Planning authority';

	return questions;
}

Object.entries(questions)
	.filter(([key]) => key.startsWith('gateway2WorkshopDateAndTime'))
	.map(([, value]) => value)
	.forEach((question) => {
		question.formatAnswerForSummary = function (sectionSegment: string, journey: any) {
			const workshopId = Number(String(question.url).split('-').at(-1));
			const answersFull = journey.response.answers;
			const workshopDetails = sortByDateColumn(answersFull.workshops, 'createdDate')[workshopId - 1];
			let workshopDateValue = workshopDetails.workshopDate;
			if (typeof workshopDetails.workshopDate == 'string') {
				workshopDateValue = parseDate(workshopDateValue);
			}
			const workshopDate = {
				key: 'Workshop date',
				value:
					workshopDateValue && typeof workshopDateValue != 'string'
						? formatDateToString(workshopDateValue)
						: workshopDetails.workshopDate,
				action: this.getAction(sectionSegment, journey, workshopDateValue)
			};

			const workshopStartTime = {
				key: 'Workshop start time',
				value: workshopDetails.workshopTime,
				action: this.getAction(sectionSegment, journey, workshopDetails.workshopTime)
			};

			if (workshopDetails.workshopEndTime != null) {
				const workshopEndTime = {
					key: 'Workshop end time',
					value: workshopDetails.workshopEndTime,
					action: this.getAction(sectionSegment, journey, workshopDetails.workshopEndTime)
				};
				return [workshopDate, workshopStartTime, workshopEndTime];
			} else {
				return [workshopDate, workshopStartTime];
			}
		};
	});

Object.entries(questions)
	.filter(([key]) => key.startsWith('gateway2WorkshopExpectedDays'))
	.map(([, value]) => value)
	.forEach((question) => {
		question.formatAnswerForSummary = function (sectionSegment: string, journey: any, answer: string) {
			const workshopId = Number(String(question.url).split('-').at(-1));
			const answersFull = journey.response.answers;
			const workshopDetails = sortByDateColumn(answersFull.workshops, 'createdDate')[workshopId - 1];
			const expectedDaysKnown = {
				key: 'Do you know the estimated number of days?',
				value: workshopDetails.workshopExpectedDaysKnown,
				action: this.getAction(sectionSegment, journey, answer)
			};

			if (workshopDetails.workshopExpectedDaysKnown != 'no') {
				const expectedDays = {
					key: 'Estimated number of days',
					value: workshopDetails.workshopExpectedDays,
					action: this.getAction(sectionSegment, journey, answer)
				};

				return [expectedDaysKnown, expectedDays];
			} else {
				return [expectedDaysKnown];
			}
		};
	});

Object.entries(questions)
	.filter(([key]) => key.startsWith('gateway2WorkshopLocationType'))
	.map(([, value]) => value)
	.forEach((question) => {
		question.formatAnswerForSummary = function (sectionSegment: string, journey: any, answer: string) {
			const workshopId = Number(String(question.url).split('-').at(-1));
			const answersFull = journey.response.answers;
			const workshopDetails = sortByDateColumn(answersFull.workshops, 'createdDate')[workshopId - 1];
			const locationType = {
				key: 'Gateway 2 location type',
				value: workshopDetails.workshopLocationType,
				action: this.getAction(sectionSegment, journey, answer)
			};

			return [locationType];
		};
	});

Object.entries(questions)
	.filter(([key]) => key.startsWith('examinationHearingDateAndTime'))
	.map(([, value]) => value)
	.forEach((question) => {
		question.formatAnswerForSummary = function (sectionSegment: string, journey: any) {
			const hearingId = Number(String(question.url).split('-').at(-1));
			const answersFull = journey.response.answers;
			const hearingDetails = sortByDateColumn(answersFull.hearings, 'createdDate')[hearingId - 1];

			let hearingDateValue = hearingDetails.hearingDate;
			if (typeof hearingDetails.hearingDate == 'string') {
				hearingDateValue = parseDate(hearingDateValue);
			}
			const hearingDate = {
				key: 'Hearing date',
				value:
					hearingDateValue && typeof hearingDateValue != 'string'
						? formatDateToString(hearingDateValue)
						: hearingDetails.hearingDate,
				action: this.getAction(sectionSegment, journey, hearingDateValue)
			};

			const hearingStartTime = {
				key: 'Hearing time',
				value: hearingDetails.hearingTime,
				action: this.getAction(sectionSegment, journey, hearingDetails.hearingTime)
			};

			return [hearingDate, hearingStartTime];
		};
	});

Object.entries(questions)
	.filter(([key]) => key.startsWith('examinationHearingExpectedDays'))
	.map(([, value]) => value)
	.forEach((question) => {
		question.formatAnswerForSummary = function (sectionSegment: string, journey: any, answer: string) {
			const hearingId = Number(String(question.url).split('-').at(-1));
			const answersFull = journey.response.answers;
			const hearingDetails = sortByDateColumn(answersFull.hearings, 'createdDate')[hearingId - 1];
			const expectedDaysKnown = {
				key: this.title,
				value:
					this.options.find((option: { value: string }) => option.value === hearingDetails.hearingExpectedDaysKnown)
						?.text ?? hearingDetails.hearingExpectedDaysKnown,
				action: this.getAction(sectionSegment, journey, answer)
			};

			if (hearingDetails.hearingExpectedDaysKnown != 'no') {
				const expectedDays = {
					key: 'Estimated number of days',
					value: hearingDetails.hearingExpectedDays,
					action: this.getAction(sectionSegment, journey, answer)
				};

				return [expectedDaysKnown, expectedDays];
			} else {
				return [expectedDaysKnown];
			}
		};
	});

Object.entries(questions)
	.filter(([key]) => key.startsWith('examinationHearingLocationType'))
	.map(([, value]) => value)
	.forEach((question) => {
		question.formatAnswerForSummary = function (sectionSegment: string, journey: any, answer: string) {
			const hearingId = Number(String(question.url).split('-').at(-1));
			const answersFull = journey.response.answers;
			const hearingDetails = sortByDateColumn(answersFull.hearings, 'createdDate')[hearingId - 1];
			const locationType = {
				key: this.title,
				value:
					this.options.find((option: { value: string }) => option.value === hearingDetails.hearingLocationType)?.text ??
					hearingDetails.hearingLocationType,
				action: this.getAction(sectionSegment, journey, answer)
			};

			return [locationType];
		};
	});
