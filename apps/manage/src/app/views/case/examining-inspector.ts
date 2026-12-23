import type { IRouter, NextFunction, Request, Response } from 'express';
import type { ManageService } from '#service';
import * as authSession from '@planning-inspectorate/core/auth';
import { asyncHandler } from '@planning-inspectorate/core/util';
import {
	buildGetJourney,
	buildSave,
	question,
	validate,
	validationErrorHandler,
	JourneyResponse,
	type SaveDataFn
} from '@planning-inspectorate/dynamic-forms';
import { COMMON_CONSTS } from '../../classes/common-consts.ts';
import { getParam, updateCaseHistory } from './controller.ts';
import { questions, getQuestions } from './questions.ts';
import { createExaminingInspectorJourney } from './journey.ts';
import { formatDateToString } from '../../util/date.ts';
import { pushAlertToSession } from '../../util/alert.ts';
import { sendExaminationNotifyEmail } from '../../notify/notify-helper.ts';
import {
	addExaminingInspector,
	buildDuplicateExaminingInspectorValidator,
	clearExaminingInspectorDraft,
	escapeHtml,
	examiningInspectorDraftAnswers,
	getExaminingInspectorDraft,
	getExaminingInspectorRemoveUrl,
	getExaminingInspectorUrls,
	getExaminingInspectors,
	getExaminingInspectorEditDateUrl,
	isExistingInspectingInspector,
	removeExaminingInspector,
	resolveExaminingInspectorDisplayName,
	setExaminingInspectorDraft,
	updateExaminingInspectorAppointmentDate,
	updateExaminingInspectorDraft,
	getExaminingInspectorBackUrl
} from './examining-inspector-helper.ts';

const CONFIRM_TEMPLATE = 'views/layouts/submit-documents-check-your-answers';
const REMOVE_TEMPLATE = 'views/layouts/remove-examining-inspector.njk';
const EDIT_DATE_TEMPLATE = 'views/layouts/edit-examining-inspector-date.njk';

type InspectorCase = { id: string; planTitle: string | null };

function getCurrentUser(req: Request): string {
	return authSession.getAccount(req.session)?.name ?? 'Unknown';
}

/**
 * The add examining inspector journey for the examination tab's Inspectors section
 * (LP-1018), following the gateway assessor journeys: the answer is kept in the
 * session and only written to the database once it has been confirmed, which also
 * sends the appointed inspector notification.
 */
export function registerExaminingInspectorJourney(router: IRouter, service: ManageService): void {
	const basePath = `/examination/${COMMON_CONSTS.EXAMINING_INSPECTOR_BASE_PATH}`;

	const loadCase = asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
		const reference = getParam(req.params.reference);
		const caseRecord = await service.db.case.findUnique({
			where: { reference },
			select: { id: true, planTitle: true }
		});
		if (!caseRecord) {
			return res.status(404).render('views/errors/404.njk');
		}
		res.locals.planTitle = caseRecord.planTitle;
		res.locals.reference = reference;
		res.locals.inspectorCase = caseRecord;
		next();
	});

	const resolveQuestions = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
		await getQuestions(service, req);
		next();
	});

	// the answer is only written to the database once it has been confirmed, so the journey reads it from the session
	const getJourneyResponse = (req: Request, res: Response, next: NextFunction) => {
		const draft = getExaminingInspectorDraft(req, getParam(req.params.reference));
		res.locals.journeyResponse = new JourneyResponse(
			COMMON_CONSTS.EXAMINING_INSPECTOR_JOURNEY_ID,
			'',
			draft ? examiningInspectorDraftAnswers(draft) : {}
		);
		next();
	};

	const getJourney = buildGetJourney((req, journeyResponse) =>
		createExaminingInspectorJourney(req, journeyResponse, questions)
	);

	// the same inspector cannot be added to the examination more than once
	const validateNotDuplicate = buildDuplicateExaminingInspectorValidator(
		service.db,
		(_req, res) => (res.locals.inspectorCase as InspectorCase).id
	);

	const saveDraft: SaveDataFn = async ({ req, data }: { req: Request; data: Record<string, any> }) => {
		const reference = getParam(req.params.reference);
		setExaminingInspectorDraft(
			req,
			reference,
			updateExaminingInspectorDraft(getExaminingInspectorDraft(req, reference), data.answers)
		);
	};

	const getConfirm = asyncHandler(async (req: Request, res: Response) => {
		const reference = getParam(req.params.reference);
		const urls = getExaminingInspectorUrls(reference);
		const draft = getExaminingInspectorDraft(req, reference);
		if (!draft?.inspectorId) {
			return res.redirect(urls.questionUrl);
		}
		const inspectorDisplayName = await resolveExaminingInspectorDisplayName(service, req, draft.inspectorId);
		res.render(CONFIRM_TEMPLATE, {
			caseReference: reference,
			journeyId: COMMON_CONSTS.EXAMINING_INSPECTOR_JOURNEY_ID,
			section: COMMON_CONSTS.EXAMINING_INSPECTOR_SECTION,
			titleHeading: 'Confirm and send notification',
			backLink: draft.lastEdited === 'date' ? `${urls.dateUrl}?returnTo=check` : `${urls.questionUrl}`,
			answersToReview: [
				// the template renders the value as html
				{ name: 'Inspector', value: escapeHtml(inspectorDisplayName), url: `${urls.questionUrl}?returnTo=check` },
				// the appointment date defaults to today and can be changed on the date page
				{
					name: 'Date appointed',
					value: draft.appointedDate
						? formatDateToString(new Date(draft.appointedDate))
						: formatDateToString(new Date()),
					url: `${urls.dateUrl}?returnTo=check`
				}
			],
			notificationTextLPA: 'A notification will be sent to the inspector and the planning authority.',
			submitButtonText: 'Confirm and notify'
		});
	});

	const postConfirm = asyncHandler(async (req: Request, res: Response) => {
		const reference = getParam(req.params.reference);
		const urls = getExaminingInspectorUrls(reference);
		const draft = getExaminingInspectorDraft(req, reference);
		if (!draft?.inspectorId) {
			return res.redirect(urls.questionUrl);
		}
		const caseRecord = res.locals.inspectorCase as InspectorCase;

		// the inspector may have been appointed since the question was answered (e.g. in another tab), so send the
		// user back to the question page, where the duplicate inspector error is shown when they continue
		if (isExistingInspectingInspector(await getExaminingInspectors(service.db, caseRecord.id), draft.inspectorId)) {
			return res.redirect(urls.questionUrl);
		}
		const inspectorDisplayName = await resolveExaminingInspectorDisplayName(service, req, draft.inspectorId);

		// the appointment and its case history entry are written in one transaction so the case
		// is never left with the inspector recorded in one but not the other
		await service.db.$transaction(async (tx) => {
			await addExaminingInspector(tx, caseRecord.id, {
				examiningInspector: draft.inspectorId,
				appointmentDate: draft.appointedDate ? new Date(draft.appointedDate) : new Date()
			});

			await updateCaseHistory(service, req, tx, { examiningInspector1: null }, {}, reference, getCurrentUser(req), {
				examiningInspector1: `Examining inspector ${inspectorDisplayName} added`
			});
		});
		clearExaminingInspectorDraft(req, reference);

		pushAlertToSession(req, 'success', 'Inspector added');

		try {
			// same notification flow as the legacy examination journey: the inspector
			// and the planning authority are emailed about the appointment
			await sendExaminationNotifyEmail(service, reference, 'appointedInspector', {
				request: req,
				inspectorIds: [draft.inspectorId]
			});
			await sendExaminationNotifyEmail(service, reference, 'appointedInspectorLpa', { request: req });
		} catch (error) {
			// the inspector has already been saved, so do not block the user if the notification could not be sent
			service.logger.error({ error, reference }, 'Failed to send examining inspector appointed notification');
		}

		res.redirect(urls.tabUrl);
	});

	const findInspector = async (req: Request, res: Response) => {
		const caseRecord = res.locals.inspectorCase as InspectorCase;
		const inspectorKey = getParam(req.params.inspectorKey);
		const inspectors = await getExaminingInspectors(service.db, caseRecord.id);
		return inspectors.find((inspector) => inspector.key === inspectorKey);
	};

	const getRemove = asyncHandler(async (req: Request, res: Response) => {
		const reference = getParam(req.params.reference);
		const urls = getExaminingInspectorUrls(reference);
		const inspector = await findInspector(req, res);
		if (!inspector) {
			return res.redirect(urls.tabUrl);
		}
		res.render(REMOVE_TEMPLATE, {
			reference,
			inspectorName: await resolveExaminingInspectorDisplayName(service, req, inspector.examiningInspector),
			inspectorValue: inspector.examiningInspector,
			backLink: urls.tabUrl,
			cancelLink: urls.tabUrl,
			formAction: getExaminingInspectorRemoveUrl(reference, inspector.key)
		});
	});

	/** Splits a date into the two-digit D/M/Y (GMT) parts the appointment date page renders */
	const datePartsGmt = (date: Date | null | undefined) => {
		if (!date) {
			return { day: '', month: '', year: '' };
		}
		return {
			day: date.toLocaleDateString('en-GB', { day: '2-digit', timeZone: 'GMT' }),
			month: date.toLocaleDateString('en-GB', { month: '2-digit', timeZone: 'GMT' }),
			year: date.toLocaleDateString('en-GB', { year: 'numeric', timeZone: 'GMT' })
		};
	};

	const getEditDate = asyncHandler(async (req: Request, res: Response) => {
		const reference = getParam(req.params.reference);
		const urls = getExaminingInspectorUrls(reference);
		const inspector = await findInspector(req, res);
		if (!inspector) {
			return res.redirect(urls.tabUrl);
		}
		res.render(EDIT_DATE_TEMPLATE, {
			reference,
			inspectorName: await resolveExaminingInspectorDisplayName(service, req, inspector.examiningInspector),
			dateParts: datePartsGmt(inspector.appointmentDate ? new Date(inspector.appointmentDate) : null),
			backLink: urls.tabUrl,
			formAction: getExaminingInspectorEditDateUrl(reference, inspector.key)
		});
	});

	const postEditDate = asyncHandler(async (req: Request, res: Response) => {
		const reference = getParam(req.params.reference);
		const urls = getExaminingInspectorUrls(reference);
		const caseRecord = res.locals.inspectorCase as InspectorCase;
		// the date inputs post as appointmentDate-day/month/year (see the edit-date template)
		const day = Number(String(req.body?.['appointmentDate-day'] ?? '').trim());
		const month = Number(String(req.body?.['appointmentDate-month'] ?? '').trim());
		const year = Number(String(req.body?.['appointmentDate-year'] ?? '').trim());
		// a valid calendar date: the parsed components must round-trip (e.g. no 31 February)
		const parsed =
			Number.isInteger(day) && Number.isInteger(month) && Number.isInteger(year)
				? new Date(Date.UTC(year, month - 1, day))
				: null;
		const isValid =
			parsed !== null &&
			parsed.getUTCDate() === day &&
			parsed.getUTCMonth() === month - 1 &&
			parsed.getUTCFullYear() === year;

		const inspector = await findInspector(req, res);
		if (!inspector) {
			return res.redirect(urls.tabUrl);
		}

		if (!isValid || !parsed) {
			return res.render(EDIT_DATE_TEMPLATE, {
				reference,
				inspectorName: await resolveExaminingInspectorDisplayName(service, req, inspector.examiningInspector),
				dateParts: {
					day: Number.isInteger(day) ? String(day).padStart(2, '0') : '',
					month: Number.isInteger(month) ? String(month).padStart(2, '0') : '',
					year: Number.isInteger(year) ? String(year) : ''
				},
				errorMessage: 'Enter a valid date',
				backLink: urls.tabUrl,
				formAction: req.originalUrl
			});
		}

		const inspectorName = await resolveExaminingInspectorDisplayName(service, req, inspector.examiningInspector);

		// the date update and its case history entry are written in one transaction
		const updated = await service.db.$transaction(async (tx) => {
			const updatedInspector = await updateExaminingInspectorAppointmentDate(tx, caseRecord.id, inspector.key, parsed);

			await updateCaseHistory(service, req, tx, { examiningInspector1: null }, {}, reference, getCurrentUser(req), {
				examiningInspector1: `Examining inspector ${inspectorName} appointment date updated to ${formatDateToString(parsed)}`
			});
			return updatedInspector;
		});
		if (!updated) {
			return res.redirect(urls.tabUrl);
		}
		pushAlertToSession(req, 'success', 'Appointment date updated');

		res.redirect(urls.tabUrl);
	});

	const postRemove = asyncHandler(async (req: Request, res: Response) => {
		const reference = getParam(req.params.reference);
		const urls = getExaminingInspectorUrls(reference);
		const caseRecord = res.locals.inspectorCase as InspectorCase;
		const inspector = await findInspector(req, res);
		// When the first inspector is removed the next inspector takes its place (and its key), so only remove
		// the inspector if it is still the one the user was asked to confirm
		if (!inspector || String(req.body?.examiningInspector ?? '') !== inspector.examiningInspector) {
			return res.redirect(urls.tabUrl);
		}
		const inspectorDisplayName = await resolveExaminingInspectorDisplayName(service, req, inspector.examiningInspector);

		// the removal and its case history entry are written in one transaction so the case
		// is never left with the inspector recorded in one but not the other
		const removed = await service.db.$transaction(async (tx) => {
			const removedInspector = await removeExaminingInspector(tx, caseRecord.id, inspector.key);
			if (!removedInspector) {
				return null;
			}

			await updateCaseHistory(service, req, tx, { examiningInspector1: null }, {}, reference, getCurrentUser(req), {
				examiningInspector1: `Examining inspector ${inspectorDisplayName} removed`
			});
			return removedInspector;
		});
		if (!removed) {
			return res.redirect(urls.tabUrl);
		}
		pushAlertToSession(req, 'success', 'Examining inspector removed');

		res.redirect(urls.tabUrl);
	});

	const setQuestionBackLink = (req: Request, res: Response, next: NextFunction) => {
		const reference = getParam(req.params.reference);

		const backLink = getExaminingInspectorBackUrl(
			reference,
			typeof req.query.returnTo === 'string' ? req.query.returnTo : undefined
		);

		res.locals.backLink = backLink;
		res.locals.backLinkUrl = backLink;

		next();
	};

	router.get(`${basePath}/check`, loadCase, resolveQuestions, getConfirm);
	router.post(`${basePath}/check`, loadCase, resolveQuestions, postConfirm);

	router.get(`${basePath}/remove/:inspectorKey`, loadCase, resolveQuestions, getRemove);
	router.post(`${basePath}/remove/:inspectorKey`, loadCase, resolveQuestions, postRemove);

	// registered before the generic question route so 'edit-date' is not read as a section name
	router.get(`${basePath}/edit-date/:inspectorKey`, loadCase, getEditDate);
	router.post(`${basePath}/edit-date/:inspectorKey`, loadCase, postEditDate);

	router.get(
		`${basePath}/:section/:question`,
		loadCase,
		resolveQuestions,
		getJourneyResponse,
		getJourney,
		setQuestionBackLink,
		question
	);
	router.post(
		`${basePath}/:section/:question`,
		loadCase,
		resolveQuestions,
		getJourneyResponse,
		getJourney,
		validate,
		validateNotDuplicate,
		validationErrorHandler,
		setQuestionBackLink,
		buildSave(saveDraft, true)
	);
}
