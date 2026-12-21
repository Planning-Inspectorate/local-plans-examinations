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
import { questions } from './questions.ts';
import { createQaInspectorJourney } from './journey.ts';
import { formatDateToString, parseDate } from '../../util/date.ts';
import { loadInspectorOptions } from '../../util/options-helper.ts';
import { pushAlertToSession } from '../../util/alert.ts';
import {
	addQaInspector,
	getQaInspectorRemoveUrl,
	getQaInspectorUrls,
	getQaInspectors,
	removeQaInspector,
	resolveQaInspectorDisplayName,
	updateQaInspector
} from './qa-inspector-helper.ts';
import { escapeHtml } from './assessor-helper.ts';

const CONFIRM_TEMPLATE = 'views/layouts/submit-documents-check-your-answers';
const REMOVE_TEMPLATE = 'views/layouts/remove-qa-inspector.njk';

type QaInspectorCase = { id: string; planTitle: string | null };
type QaInspectorDraft = { name: string; appointmentDate?: Date; inspectorId?: string; returnTo?: 'overview' };

const SESSION_KEY = 'qaInspectorDrafts';

function draftKey(reference: string) {
	return reference;
}

function getDrafts(req: Request): Record<string, QaInspectorDraft> | undefined {
	return (req.session as unknown as Record<string, any> | undefined)?.[SESSION_KEY];
}

function getDraft(req: Request, reference: string): QaInspectorDraft | undefined {
	const draft = getDrafts(req)?.[draftKey(reference)];
	const appointmentDate = draft && toDate(draft.appointmentDate ?? (draft as any).appointedDate);
	if (!draft || typeof draft.name !== 'string') return undefined;
	return {
		name: draft.name,
		...(appointmentDate ? { appointmentDate } : {}),
		...(typeof draft.inspectorId === 'string' ? { inspectorId: draft.inspectorId } : {}),
		...(draft.returnTo === 'overview' ? { returnTo: draft.returnTo } : {})
	};
}

function toDate(value: unknown): Date | undefined {
	if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
	if (typeof value !== 'string' || !value) return undefined;
	try {
		const parsed = value.includes('/') ? parseDate(value) : new Date(value);
		return Number.isNaN(parsed.getTime()) ? undefined : parsed;
	} catch {
		return undefined;
	}
}

function setDraft(req: Request, reference: string, draft: QaInspectorDraft) {
	const session = req.session as unknown as Record<string, any>;
	session[SESSION_KEY] = { ...session[SESSION_KEY], [draftKey(reference)]: draft };
}

function clearDraft(req: Request, reference: string) {
	const drafts = getDrafts(req);
	if (drafts) delete drafts[draftKey(reference)];
}

function getCurrentUser(req: Request): string {
	return authSession.getAccount(req.session)?.name ?? 'Unknown';
}

export function registerQaInspectorJourney(router: IRouter, service: ManageService): void {
	const basePath = `/examination/${COMMON_CONSTS.QA_INSPECTOR_BASE_PATH}`;

	const loadCase = asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
		const reference = getParam(req.params.reference);
		const caseRecord = await service.db.case.findUnique({
			where: { reference },
			select: { id: true, planTitle: true }
		});
		if (!caseRecord) return res.status(404).render('views/errors/404.njk');

		res.locals.planTitle = caseRecord.planTitle;
		res.locals.reference = reference;
		res.locals.qaInspectorCase = caseRecord;
		next();
	});

	const resolveQuestions = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
		await loadInspectorOptions(service, req, questions);
		next();
	});

	const setCancelLink = (req: Request, res: Response, next: NextFunction) => {
		const draft = getDraft(req, getParam(req.params.reference));
		res.locals.cancelLink =
			draft?.returnTo === 'overview' || req.query.returnTo === 'overview'
				? `${req.baseUrl}/${COMMON_CONSTS.OVERVIEW}`
				: `${req.baseUrl}/${COMMON_CONSTS.EXAMINATION_JOURNEY_ID}`;
		next();
	};

	const getJourneyResponse = asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
		const reference = getParam(req.params.reference);
		let draft = getDraft(req, reference);
		const inspectorId = String(req.query.inspectorId ?? '');
		if (!draft && inspectorId) {
			const caseRecord = res.locals.qaInspectorCase as QaInspectorCase;
			const inspector = (await getQaInspectors(service.db, caseRecord.id)).find((item) => item.id === inspectorId);
			if (inspector) {
				draft = {
					name: inspector.name,
					appointmentDate: inspector.appointmentDate ?? new Date(),
					inspectorId: inspector.id,
					...(req.query.returnTo === 'overview' ? { returnTo: 'overview' as const } : {})
				};
				setDraft(req, reference, draft);
			}
		}
		res.locals.journeyResponse = new JourneyResponse(
			COMMON_CONSTS.QA_INSPECTOR_JOURNEY_ID,
			'',
			draft ? { qaInspectorName: draft.name, qaInspectorAppointmentDate: draft.appointmentDate } : {}
		);
		next();
	});

	const getJourney = buildGetJourney((req, journeyResponse) =>
		createQaInspectorJourney(req, journeyResponse, questions)
	);

	const saveDraft: SaveDataFn = async ({ req, data }: { req: Request; data: Record<string, any> }) => {
		const reference = getParam(req.params.reference);
		const existing = getDraft(req, reference);
		const name = String(data.answers?.qaInspectorName ?? existing?.name ?? '').trim();
		const appointmentDate = toDate(data.answers?.qaInspectorAppointmentDate) ?? existing?.appointmentDate ?? new Date();
		if (name) {
			setDraft(req, reference, {
				name,
				appointmentDate,
				...(existing?.inspectorId ? { inspectorId: existing.inspectorId } : {}),
				...(existing?.returnTo || req.query.returnTo === 'overview' ? { returnTo: 'overview' } : {})
			});
		}
	};

	const getConfirm = asyncHandler(async (req: Request, res: Response) => {
		const reference = getParam(req.params.reference);
		const urls = getQaInspectorUrls(reference);
		const draft = getDraft(req, reference);
		if (!draft) return res.redirect(urls.questionUrl);

		const displayName = await resolveQaInspectorDisplayName(service, req, draft.name);
		res.render(CONFIRM_TEMPLATE, {
			caseReference: reference,
			journeyId: COMMON_CONSTS.QA_INSPECTOR_JOURNEY_ID,
			section: COMMON_CONSTS.QA_INSPECTOR_SECTION,
			titleHeading: 'Confirm QA inspector details',
			backLink: urls.questionUrl,
			answersToReview: [
				{
					name: 'QA inspector',
					value: escapeHtml(displayName),
					url: `${urls.questionUrl}?returnTo=check`
				},
				{
					name: 'Date appointed',
					value: formatDateToString(draft.appointmentDate ?? new Date()),
					url: `${urls.appointmentDateUrl}?returnTo=check`
				}
			],
			notificationTextLPA: '',
			submitButtonText: 'Save and continue'
		});
	});

	const postConfirm = asyncHandler(async (req: Request, res: Response) => {
		const reference = getParam(req.params.reference);
		const urls = getQaInspectorUrls(reference);
		const draft = getDraft(req, reference);
		if (!draft) return res.redirect(urls.questionUrl);

		const caseRecord = res.locals.qaInspectorCase as QaInspectorCase;
		const displayName = await resolveQaInspectorDisplayName(service, req, draft.name);
		if (draft.inspectorId) {
			const existing = await getQaInspectors(service.db, caseRecord.id);
			if (existing.some((inspector) => inspector.id !== draft.inspectorId && inspector.name === draft.name)) {
				return res.redirect(urls.questionUrl);
			}
			const updated = await updateQaInspector(service.db, caseRecord.id, draft.inspectorId, {
				name: displayName,
				appointmentDate: draft.appointmentDate ?? new Date()
			});
			if (!updated) return res.redirect(urls.questionUrl);
			clearDraft(req, reference);
			await updateCaseHistory(service, req, service.db, { qaInspectorName: null }, {}, reference, getCurrentUser(req), {
				qaInspectorName: `QA inspector ${displayName} changed`
			});
			pushAlertToSession(req, 'success', 'QA inspector changed');
			return res.redirect(draft.returnTo === 'overview' ? `${req.baseUrl}/${COMMON_CONSTS.OVERVIEW}` : urls.tabUrl);
		}

		const existing = await getQaInspectors(service.db, caseRecord.id);
		if (existing.some((inspector) => inspector.name === draft.name)) return res.redirect(urls.questionUrl);
		await addQaInspector(service.db, caseRecord.id, {
			name: displayName,
			appointmentDate: draft.appointmentDate ?? new Date()
		});
		clearDraft(req, reference);

		await updateCaseHistory(service, req, service.db, { qaInspectorName: null }, {}, reference, getCurrentUser(req), {
			qaInspectorName: `QA inspector ${displayName} added`
		});
		pushAlertToSession(req, 'success', 'QA inspector added');
		res.redirect(draft.returnTo === 'overview' ? `${req.baseUrl}/${COMMON_CONSTS.OVERVIEW}` : urls.tabUrl);
	});

	const findInspector = async (req: Request, res: Response) => {
		const caseRecord = res.locals.qaInspectorCase as QaInspectorCase;
		return (await getQaInspectors(service.db, caseRecord.id)).find(
			(inspector) => inspector.id === getParam(req.params.qaInspectorId)
		);
	};

	const getRemove = asyncHandler(async (req: Request, res: Response) => {
		const reference = getParam(req.params.reference);
		const urls = getQaInspectorUrls(reference);
		const inspector = await findInspector(req, res);
		if (!inspector) return res.redirect(urls.tabUrl);

		res.render(REMOVE_TEMPLATE, {
			reference,
			qaInspectorName: await resolveQaInspectorDisplayName(service, req, inspector.name),
			qaInspectorValue: inspector.name,
			backLink: urls.tabUrl,
			cancelLink: urls.tabUrl,
			formAction: getQaInspectorRemoveUrl(reference, inspector.id)
		});
	});

	const postRemove = asyncHandler(async (req: Request, res: Response) => {
		const reference = getParam(req.params.reference);
		const urls = getQaInspectorUrls(reference);
		const caseRecord = res.locals.qaInspectorCase as QaInspectorCase;
		const inspector = await findInspector(req, res);
		if (!inspector || String(req.body?.qaInspector ?? '') !== inspector.name) return res.redirect(urls.tabUrl);

		const removed = await removeQaInspector(service.db, caseRecord.id, inspector.id);
		if (!removed) return res.redirect(urls.tabUrl);

		const displayName = await resolveQaInspectorDisplayName(service, req, removed.name);
		await updateCaseHistory(service, req, service.db, { qaInspectorName: null }, {}, reference, getCurrentUser(req), {
			qaInspectorName: `QA inspector ${displayName} removed`
		});
		pushAlertToSession(req, 'success', 'QA inspector removed');
		res.redirect(urls.tabUrl);
	});

	router.get(`${basePath}/check`, loadCase, resolveQuestions, getConfirm);
	router.post(`${basePath}/check`, loadCase, resolveQuestions, postConfirm);
	router.get(`${basePath}/remove/:qaInspectorId`, loadCase, resolveQuestions, getRemove);
	router.post(`${basePath}/remove/:qaInspectorId`, loadCase, resolveQuestions, postRemove);
	router.get(
		`${basePath}/:section/:question`,
		loadCase,
		resolveQuestions,
		getJourneyResponse,
		getJourney,
		setCancelLink,
		question
	);
	router.post(
		`${basePath}/:section/:question`,
		loadCase,
		resolveQuestions,
		getJourneyResponse,
		getJourney,
		setCancelLink,
		validate,
		validationErrorHandler,
		(req, res, next) =>
			buildSave(saveDraft, req.query.returnTo === 'check' || req.params.question === questions.qaInspectorName.url)(
				req,
				res,
				next
			)
	);
}
