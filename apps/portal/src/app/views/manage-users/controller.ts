import type { Request, RequestHandler, Response } from 'express';
import type { AsyncRequestHandler } from '@planning-inspectorate/core/util';
import type { PortalService } from '#service';
import {
	addPortalUser,
	canManageUsers,
	getLpaPortalUser,
	getPortalUserMemberships,
	isPortalRole,
	listLpaPortalUsers,
	PortalUserPermissionError,
	removePortalUser,
	ROLES,
	updatePortalUserDetails,
	updatePortalUserRole,
	portalUserFullName
} from '@pins/local-plans-lib/services/portal-users.service.ts';
import type { LpaPortalUser } from '@pins/local-plans-lib/services/portal-users.service.ts';

const MANAGE_USERS_PATH = '/manage-users';
const ADD_USER_SESSION_KEY = 'manageUsersNewUser';
/** A SQL Server uniqueidentifier, so malformed ids never reach the database query. */
const USER_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type NewUserSession = { firstName: string; lastName: string; email: string };

/** The signed-in user's context for user management. */
type ActorContext = {
	email: string;
	memberships: { lpaCode: string; role: string }[];
	isAdmin: boolean;
	/** The first LPA the actor holds the admin role on. */
	adminLpaCode?: string;
};

async function resolveActorContext(service: PortalService, req: Request): Promise<ActorContext | null> {
	const email = req.session?.authenticatedEmail;
	if (!email) {
		return null;
	}
	const memberships = await getPortalUserMemberships(service.db, email);
	const adminMembership = memberships.find((membership) => canManageUsers(membership.role));
	return {
		email,
		memberships,
		isAdmin: Boolean(adminMembership),
		adminLpaCode: adminMembership?.lpaCode
	};
}

/** Renders the view used by both the "add user" and "change details" journeys. */
function renderUserDetailsPage(
	res: Response,
	options: {
		pageTitle: string;
		formAction: string;
		backLinkUrl: string;
		values?: Partial<NewUserSession>;
		errors?: Record<string, { msg: string }>;
	}
): void {
	const data: Record<string, unknown> = {
		pageTitle: options.pageTitle,
		pageHeading: options.pageTitle,
		formAction: options.formAction,
		backLinkUrl: options.backLinkUrl,
		values: options.values ?? {}
	};
	// only pass an errors object when there is something to show, otherwise the
	// layout renders an empty error summary box
	const errors = options.errors ?? {};
	if (Object.keys(errors).length > 0) {
		data.errors = errors;
		data.errorSummaryTitle = 'There is a problem';
		data.errorSummary = buildErrorSummary(errors);
	}
	res.render('views/manage-users/enter-user-details.njk', data);
}

type FieldErrors = Record<string, { msg: string }>;

function buildErrorSummary(errors: FieldErrors): { text: string; href: string }[] {
	const anchorFor: Record<string, string> = {
		firstName: '#first-name',
		lastName: '#last-name',
		email: '#email',
		role: '#role'
	};
	return Object.entries(errors).map(([field, error]) => ({ text: error.msg, href: anchorFor[field] ?? '#first-name' }));
}

function validEmail(email: string | undefined): email is string {
	if (!email) {
		return false;
	}
	const normalised = email.trim().toLowerCase();
	const atIndex = normalised.indexOf('@');
	const dotIndex = normalised.lastIndexOf('.');
	return atIndex > 0 && dotIndex > atIndex + 1 && dotIndex < normalised.length - 1;
}

function roleDisplay(role: string): string {
	return isPortalRole(role) && role === ROLES.admin ? 'Admin' : 'Editor';
}

/** GET /manage-users */
export function buildManageUsersPage(service: PortalService): AsyncRequestHandler {
	return async (req, res) => {
		const actor = await resolveActorContext(service, req);
		if (!actor) {
			return res.redirect('/login');
		}

		// roles are scoped per LPA, so the users shown come from every LPA the
		// signed-in user belongs to, de-duplicated on the user
		const usersOnLpas = await Promise.all(
			actor.memberships.map((membership) => listLpaPortalUsers(service.db, membership.lpaCode))
		);
		const roleForUser = new Map<string, { role: string; lpaCode: string }>();
		const userById = new Map<string, LpaPortalUser>();
		for (const [index, users] of usersOnLpas.entries()) {
			const { lpaCode } = actor.memberships[index];
			for (const user of users) {
				if (userById.has(user.id)) {
					continue;
				}
				userById.set(user.id, user);
				roleForUser.set(user.id, { role: user.role, lpaCode });
			}
		}

		const cards = [...userById.values()].map((user) => {
			const isSelf = user.email === actor.email;
			const { role, lpaCode } = roleForUser.get(user.id)!;
			const actorIsAdminOnLpa = canManageUsers(actor.memberships.find((m) => m.lpaCode === lpaCode)?.role);
			return {
				userId: user.id,
				fullName: portalUserFullName(user) || 'Unknown user',
				email: user.email,
				roleDisplay: roleDisplay(role),
				isSelf,
				// your own card has no Change or Remove links: an admin cannot change
				// their own role or remove themselves, and cannot edit their own details here
				canChangeDetails: actorIsAdminOnLpa && !isSelf,
				canChangeRole: actorIsAdminOnLpa && !isSelf,
				canRemove: actorIsAdminOnLpa && !isSelf
			};
		});

		// the signed-in user first, then the others in alphabetical order
		cards.sort((a, b) => {
			if (a.isSelf !== b.isSelf) {
				return a.isSelf ? -1 : 1;
			}
			const byName = a.fullName.localeCompare(b.fullName, 'en', { sensitivity: 'base' });
			return byName !== 0 ? byName : a.email.localeCompare(b.email);
		});

		return res.render('views/manage-users/manage-users.njk', {
			pageTitle: 'Manage users',
			pageHeading: 'Manage users',
			addCopy: 'Add, edit or remove users',
			cards,
			showAddUser: actor.isAdmin
		});
	};
}

/** GET /manage-users/add-user */
export function buildAddUserDetailsPage(): RequestHandler {
	return async (req, res) => {
		const stored = (req.session?.[ADD_USER_SESSION_KEY] as NewUserSession | undefined) ?? {};
		renderUserDetailsPage(res, {
			pageTitle: "Enter the user's details",
			formAction: `${MANAGE_USERS_PATH}/add-user`,
			backLinkUrl: MANAGE_USERS_PATH,
			values: stored
		});
	};
}

/** POST /manage-users/add-user — saves the details in the session and moves on to the role question. */
export function buildSaveAddUserDetails(): RequestHandler {
	return async (req: Request, res: Response) => {
		const { firstName, lastName, email } = req.body as Partial<NewUserSession>;
		const errors: FieldErrors = {};
		if (!firstName || !String(firstName).trim()) {
			errors.firstName = { msg: 'Enter a first name' };
		}
		if (!lastName || !String(lastName).trim()) {
			errors.lastName = { msg: 'Enter a last name' };
		}
		if (!validEmail(email)) {
			errors.email = { msg: 'Enter an email address in the correct format, like name@example.com' };
		}

		const values = {
			firstName: String(firstName ?? ''),
			lastName: String(lastName ?? ''),
			email: String(email ?? '')
		};

		if (Object.keys(errors).length > 0) {
			return renderUserDetailsPage(res, {
				pageTitle: "Enter the user's details",
				formAction: `${MANAGE_USERS_PATH}/add-user`,
				backLinkUrl: MANAGE_USERS_PATH,
				values,
				errors
			});
		}

		req.session[ADD_USER_SESSION_KEY] = {
			firstName: values.firstName.trim(),
			lastName: values.lastName.trim(),
			email: values.email.trim().toLowerCase()
		};
		return res.redirect(`${MANAGE_USERS_PATH}/add-user/role`);
	};
}

/** GET /manage-users/add-user/role */
export function buildAddUserRolePage(service: PortalService): AsyncRequestHandler {
	return async (req, res) => {
		const actor = await resolveActorContext(service, req);
		const stored = req.session?.[ADD_USER_SESSION_KEY] as NewUserSession | undefined;
		if (!actor?.isAdmin || !stored) {
			return res.redirect(MANAGE_USERS_PATH);
		}
		res.render('views/manage-users/user-role.njk', {
			pageTitle: `Which role should ${portalUserFullName(stored) || 'this user'} have?`,
			pageHeading: `Which role should ${portalUserFullName(stored) || 'this user'} have?`,
			formAction: `${MANAGE_USERS_PATH}/add-user/role`,
			backLinkUrl: `${MANAGE_USERS_PATH}/add-user`,
			values: {},
			roleItems: roleOptions()
		});
	};
}

function roleOptions(selectedRole?: string): {
	value: string;
	text: string;
	hint: { text: string };
	checked: boolean;
}[] {
	return [
		{
			value: ROLES.admin,
			text: 'Admin',
			hint: { text: 'Can manage documents and add, edit or remove users' },
			checked: selectedRole === ROLES.admin
		},
		{
			value: ROLES.editor,
			text: 'Editor',
			hint: { text: 'Can only manage documents' },
			checked: selectedRole === ROLES.editor
		}
	];
}

/** POST /manage-users/add-user/role */
export function buildSaveAddUserRole(service: PortalService): AsyncRequestHandler {
	const { logger } = service;
	return async (req: Request, res: Response) => {
		const actor = await resolveActorContext(service, req);
		const stored = req.session?.[ADD_USER_SESSION_KEY] as NewUserSession | undefined;
		if (!actor?.isAdmin || !stored) {
			return res.redirect(MANAGE_USERS_PATH);
		}

		const role = String(req.body?.role ?? '');
		if (!isPortalRole(role)) {
			return res.render('views/manage-users/user-role.njk', {
				pageTitle: `Which role should ${portalUserFullName(stored) || 'this user'} have?`,
				pageHeading: `Which role should ${portalUserFullName(stored) || 'this user'} have?`,
				formAction: `${MANAGE_USERS_PATH}/add-user/role`,
				backLinkUrl: `${MANAGE_USERS_PATH}/add-user`,
				values: { role },
				roleItems: roleOptions(role),
				errors: { role: { msg: 'Select a role' } },
				errorSummaryTitle: 'There is a problem',
				errorSummary: [{ text: 'Select a role', href: '#role' }]
			});
		}

		try {
			await addPortalUser(service.db, {
				email: stored.email,
				lpaCode: actor.adminLpaCode!,
				role,
				firstName: stored.firstName,
				lastName: stored.lastName,
				createdBy: actor.email
			});
		} catch (error) {
			logger.error({ error }, 'Failed to add portal user');
			return res.render('views/manage-users/user-role.njk', {
				pageTitle: `Which role should ${portalUserFullName(stored) || 'this user'} have?`,
				pageHeading: `Which role should ${portalUserFullName(stored) || 'this user'} have?`,
				formAction: `${MANAGE_USERS_PATH}/add-user/role`,
				backLinkUrl: `${MANAGE_USERS_PATH}/add-user`,
				values: { role },
				roleItems: roleOptions(role),
				errors: { role: { msg: 'Something went wrong. Please try again later.' } },
				errorSummaryTitle: 'There is a problem',
				errorSummary: [{ text: 'Something went wrong. Please try again later.', href: '#role' }]
			});
		}

		delete req.session[ADD_USER_SESSION_KEY];
		return res.redirect(MANAGE_USERS_PATH);
	};
}

/** Shared gate for the change/remove journeys: the actor must be an admin of their LPA, and the user must be on it. */
async function resolveTarget(
	service: PortalService,
	req: Request
): Promise<{ actor: ActorContext; target: LpaPortalUser } | { redirect: string } | { notFound: true }> {
	const actor = await resolveActorContext(service, req);
	if (!actor) {
		return { redirect: '/login' };
	}
	if (!actor.isAdmin) {
		return { redirect: MANAGE_USERS_PATH };
	}
	const requestUserId = String(req.params.userId);
	if (!USER_ID_PATTERN.test(requestUserId)) {
		return { notFound: true };
	}
	const target = await getLpaPortalUser(service.db, actor.adminLpaCode!, requestUserId);
	if (!target) {
		return { notFound: true };
	}
	return { actor, target };
}

/** GET /manage-users/:userId/details */
export function buildChangeUserDetailsPage(service: PortalService): AsyncRequestHandler {
	return async (req, res) => {
		const outcome = await resolveTarget(service, req);
		if ('redirect' in outcome) {
			return res.redirect(outcome.redirect);
		}
		if ('notFound' in outcome) {
			return res.status(404).render('views/static/error/404-error');
		}
		renderUserDetailsPage(res, {
			pageTitle: "Enter the user's details",
			formAction: `${MANAGE_USERS_PATH}/${outcome.target.id}/details`,
			backLinkUrl: MANAGE_USERS_PATH,
			values: {
				firstName: outcome.target.firstName ?? '',
				lastName: outcome.target.lastName ?? '',
				email: outcome.target.email
			}
		});
	};
}

/** POST /manage-users/:userId/details */
export function buildSaveChangeUserDetails(service: PortalService): AsyncRequestHandler {
	return async (req: Request, res: Response) => {
		const outcome = await resolveTarget(service, req);
		if ('redirect' in outcome) {
			return res.redirect(outcome.redirect);
		}
		if ('notFound' in outcome) {
			return res.status(404).render('views/static/error/404-error');
		}
		const { firstName, lastName, email } = req.body as Partial<NewUserSession>;
		const errors: FieldErrors = {};
		if (!firstName || !String(firstName).trim()) {
			errors.firstName = { msg: 'Enter a first name' };
		}
		if (!lastName || !String(lastName).trim()) {
			errors.lastName = { msg: 'Enter a last name' };
		}
		if (!validEmail(email)) {
			errors.email = { msg: 'Enter an email address in the correct format, like name@example.com' };
		}

		const values = {
			firstName: String(firstName ?? ''),
			lastName: String(lastName ?? ''),
			email: String(email ?? '')
		};

		if (Object.keys(errors).length > 0) {
			return renderUserDetailsPage(res, {
				pageTitle: "Enter the user's details",
				formAction: `${MANAGE_USERS_PATH}/${outcome.target.id}/details`,
				backLinkUrl: MANAGE_USERS_PATH,
				values,
				errors
			});
		}

		await updatePortalUserDetails(service.db, {
			actorEmail: outcome.actor.email,
			lpaCode: outcome.actor.adminLpaCode!,
			userId: outcome.target.id,
			firstName: values.firstName,
			lastName: values.lastName,
			email: values.email
		});
		return res.redirect(MANAGE_USERS_PATH);
	};
}

/** GET /manage-users/:userId/role */
export function buildChangeUserRolePage(service: PortalService): AsyncRequestHandler {
	return async (req, res) => {
		const outcome = await resolveTarget(service, req);
		if ('redirect' in outcome) {
			return res.redirect(outcome.redirect);
		}
		if ('notFound' in outcome) {
			return res.status(404).render('views/static/error/404-error');
		}
		// an admin cannot change their own role
		if (outcome.target.email === outcome.actor.email) {
			return res.redirect(MANAGE_USERS_PATH);
		}
		const name = portalUserFullName(outcome.target) || 'this user';
		res.render('views/manage-users/user-role.njk', {
			pageTitle: `Which role should ${name} have?`,
			pageHeading: `Which role should ${name} have?`,
			formAction: `${MANAGE_USERS_PATH}/${outcome.target.id}/role`,
			backLinkUrl: MANAGE_USERS_PATH,
			values: { role: outcome.target.role },
			roleItems: roleOptions(outcome.target.role)
		});
	};
}

/** POST /manage-users/:userId/role */
export function buildSaveChangeUserRole(service: PortalService): AsyncRequestHandler {
	const { logger } = service;
	return async (req: Request, res: Response) => {
		const outcome = await resolveTarget(service, req);
		if ('redirect' in outcome) {
			return res.redirect(outcome.redirect);
		}
		if ('notFound' in outcome) {
			return res.status(404).render('views/static/error/404-error');
		}
		if (outcome.target.email === outcome.actor.email) {
			return res.redirect(MANAGE_USERS_PATH);
		}
		const name = portalUserFullName(outcome.target) || 'this user';
		const role = String(req.body?.role ?? '');
		const viewData = {
			pageTitle: `Which role should ${name} have?`,
			pageHeading: `Which role should ${name} have?`,
			formAction: `${MANAGE_USERS_PATH}/${outcome.target.id}/role`,
			backLinkUrl: MANAGE_USERS_PATH,
			values: { role },
			roleItems: roleOptions(role)
		};
		if (!isPortalRole(role)) {
			return res.render('views/manage-users/user-role.njk', {
				...viewData,
				errors: { role: { msg: 'Select a role' } },
				errorSummaryTitle: 'There is a problem',
				errorSummary: [{ text: 'Select a role', href: '#role' }]
			});
		}

		try {
			await updatePortalUserRole(service.db, {
				actorEmail: outcome.actor.email,
				lpaCode: outcome.actor.adminLpaCode!,
				email: outcome.target.email,
				role
			});
		} catch (error) {
			if (error instanceof PortalUserPermissionError && error.reason === 'admin-limit') {
				const message = 'This LPA already has the maximum number of admins. Select a different role.';
				return res.render('views/manage-users/user-role.njk', {
					...viewData,
					errors: { role: { msg: message } },
					errorSummaryTitle: 'There is a problem',
					errorSummary: [{ text: message, href: '#role' }]
				});
			}
			logger.warn({ error }, 'Failed to update portal user role');
			return res.redirect(MANAGE_USERS_PATH);
		}
		return res.redirect(MANAGE_USERS_PATH);
	};
}

/** GET /manage-users/:userId/remove */
export function buildRemoveUserPage(service: PortalService): AsyncRequestHandler {
	return async (req, res) => {
		const outcome = await resolveTarget(service, req);
		if ('redirect' in outcome) {
			return res.redirect(outcome.redirect);
		}
		if ('notFound' in outcome) {
			return res.status(404).render('views/static/error/404-error');
		}
		// an admin cannot remove themselves
		if (outcome.target.email === outcome.actor.email) {
			return res.redirect(MANAGE_USERS_PATH);
		}
		res.render('views/manage-users/remove-user-confirmation.njk', {
			pageTitle: 'Remove user',
			pageHeading: 'Remove user',
			userName: portalUserFullName(outcome.target) || outcome.target.email,
			formAction: `${MANAGE_USERS_PATH}/${outcome.target.id}/remove`,
			backLinkUrl: MANAGE_USERS_PATH
		});
	};
}

/** POST /manage-users/:userId/remove */
export function buildSaveRemoveUser(service: PortalService): AsyncRequestHandler {
	const { logger } = service;
	return async (req, res) => {
		const outcome = await resolveTarget(service, req);
		if ('redirect' in outcome) {
			return res.redirect(outcome.redirect);
		}
		if ('notFound' in outcome) {
			return res.status(404).render('views/static/error/404-error');
		}
		if (outcome.target.email === outcome.actor.email) {
			return res.redirect(MANAGE_USERS_PATH);
		}
		try {
			await removePortalUser(service.db, {
				actorEmail: outcome.actor.email,
				lpaCode: outcome.actor.adminLpaCode!,
				email: outcome.target.email
			});
		} catch (error) {
			logger.warn({ error }, 'Failed to remove portal user');
		}
		return res.redirect(MANAGE_USERS_PATH);
	};
}
