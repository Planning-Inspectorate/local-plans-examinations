import type { PrismaClient } from '@pins/local-plans-database/src/client/client.ts';

/**
 * LP-1025: the Admin and Editor roles for the front office (portal).
 *
 * Admin — can manage documents (upload, delete, submit) and manage users
 * (add, remove, update and change the permissions of other users). There is a
 * maximum of 3 admins and the first 3 users added through the back office are
 * automatically assigned the Admin role. An admin cannot change their own
 * permissions, only those of other users.
 *
 * Editor — can only manage documents. No limit on numbers, and they cannot
 * change any permissions.
 */

export const EDITOR_ROLE = 'editor';
export const ADMIN_ROLE = 'admin';

/** The maximum number of admin users the front office can have. */
export const MAXIMUM_ADMIN_ADMINS = 3;

export type PortalRole = typeof ADMIN_ROLE | typeof EDITOR_ROLE;

const PORTAL_ROLES: readonly PortalRole[] = [ADMIN_ROLE, EDITOR_ROLE];

/** Reason codes the user management actions can fail with. */
export type PortalUserPermissionReason = 'not-admin' | 'self-edit' | 'admin-limit';

/** @param reason why the action was refused: `not-admin` (the actor lacks the manage-users permission), `self-edit` (the actor attempted to change their own permissions) or `admin-limit` (the maximum number of admin users has been reached). */
export class PortalUserPermissionError extends Error {
	public readonly reason: PortalUserPermissionReason;

	constructor(reason: PortalUserPermissionReason) {
		super(messageForReason(reason));
		this.name = 'PortalUserPermissionError';
		this.reason = reason;
	}
}

function normalizeRole(role: string | null | undefined): string {
	return String(role ?? '')
		.trim()
		.toLowerCase();
}

function messageForReason(reason: PortalUserPermissionReason): string {
	switch (reason) {
		case 'not-admin':
			return 'Only admin users can manage portal users';
		case 'self-edit':
			return 'You cannot change your own permissions';
		case 'admin-limit':
			return 'The maximum number of admin users has been reached';
	}
}

/** Whether a role is a known portal role. */
export function isPortalRole(role: string | null | undefined): role is PortalRole {
	return (PORTAL_ROLES as readonly string[]).includes(normalizeRole(role));
}

/** Whether a role can manage documents (upload, delete and submit) — both roles can. */
export function canManageDocuments(role: string | null | undefined): boolean {
	return isPortalRole(role);
}

/** Whether a role can manage users (add, remove, update and change permissions) — admins only. */
export function canManageUsers(role: string | null | undefined): boolean {
	return normalizeRole(role) === ADMIN_ROLE;
}

function normaliseEmail(email: string): string {
	if (!email || typeof email !== 'string') {
		throw new Error('A valid email address is required');
	}
	const normalised = email.trim().toLowerCase();
	if (!normalised.includes('@') || !normalised.split('@')[1]?.includes('.')) {
		throw new Error('A valid email address is required');
	}
	return normalised;
}

/** Database shape the service works with. */
export type PortalUserDb = Pick<PrismaClient, 'portalUser'>;

export type PortalUser = {
	id: string;
	email: string;
	role: string;
	createdBy: string | null;
	createdDate: Date;
};

/** Count of users holding the admin role, optionally excluding one user. */
export async function countAdminUsers(dbClient: PortalUserDb, excludeEmail?: string): Promise<number> {
	return dbClient.portalUser.count({
		where: { role: ADMIN_ROLE, ...(excludeEmail ? { email: { not: excludeEmail } } : {}) }
	});
}

/** Get a portal user by their email address, or null. */
export async function getPortalUserByEmail(dbClient: PortalUserDb, email: string): Promise<PortalUser | null> {
	return dbClient.portalUser.findUnique({ where: { email: normaliseEmail(email) } });
}

/** List the portal users in the order they were added. */
export async function listPortalUsers(dbClient: PortalUserDb): Promise<PortalUser[]> {
	return dbClient.portalUser.findMany({ orderBy: { createdDate: 'asc' } });
}

/**
 * Adds a front office user. The first three users added through the back office are
 * automatically assigned the Admin role; after that the requested role applies, with
 * the maximum of 3 admins enforced.
 */
export async function addPortalUser(
	dbClient: PortalUserDb,
	{
		email,
		role = EDITOR_ROLE,
		createdBy
	}: {
		email: string;
		role?: string;
		createdBy?: string;
	}
): Promise<PortalUser> {
	const normalisedEmail = normaliseEmail(email);
	const userCount = await dbClient.portalUser.count();
	// the first three users added in the back office are automatically Admins
	const effectiveRole = userCount < MAXIMUM_ADMIN_ADMINS ? ADMIN_ROLE : normalizeRole(role);
	if (!isPortalRole(effectiveRole)) {
		throw new Error('A valid portal role is required');
	}
	if (effectiveRole === ADMIN_ROLE && (await countAdminUsers(dbClient)) >= MAXIMUM_ADMIN_ADMINS) {
		throw new PortalUserPermissionError('admin-limit');
	}
	return dbClient.portalUser.create({
		data: { email: normalisedEmail, role: effectiveRole, createdBy }
	});
}

/** Resolves the role the calling user must hold for user management, or null when they are not found. */
async function actorRole(dbClient: PortalUserDb, actorEmail: string): Promise<string | null | undefined> {
	return (await dbClient.portalUser.findUnique({ where: { email: normaliseEmail(actorEmail) } }))?.role;
}

/**
 * Updates a portal user's role. Only admins can manage users, and admins cannot
 * change their own permissions; the maximum of 3 admins is enforced.
 */
export async function updatePortalUserRole(
	dbClient: PortalUserDb,
	{
		actorEmail,
		email,
		role
	}: {
		/** The email of the user attempting the change — must be an admin. */
		actorEmail: string;
		email: string;
		role: string;
	}
): Promise<PortalUser> {
	if (!canManageUsers(await actorRole(dbClient, actorEmail))) {
		throw new PortalUserPermissionError('not-admin');
	}
	const targetEmail = normaliseEmail(email);
	if (targetEmail === normaliseEmail(actorEmail)) {
		throw new PortalUserPermissionError('self-edit');
	}
	const target = await dbClient.portalUser.findUnique({ where: { email: targetEmail } });
	if (!target) {
		throw new Error('Portal user not found');
	}
	const newRole = normalizeRole(role);
	if (!isPortalRole(newRole)) {
		throw new Error('A valid portal role is required');
	}
	if (newRole === ADMIN_ROLE && (await countAdminUsers(dbClient, targetEmail)) >= MAXIMUM_ADMIN_ADMINS) {
		throw new PortalUserPermissionError('admin-limit');
	}
	return dbClient.portalUser.update({ where: { email: targetEmail }, data: { role: newRole } });
}

/**
 * Removes a portal user. Only admins can remove users, and an admin cannot remove
 * their own account (removing yourself would change your own permissions).
 */
export async function removePortalUser(
	dbClient: PortalUserDb,
	{
		actorEmail,
		email
	}: {
		actorEmail: string;
		email: string;
	}
): Promise<PortalUser> {
	if (!canManageUsers(await actorRole(dbClient, actorEmail))) {
		throw new PortalUserPermissionError('not-admin');
	}
	const targetEmail = normaliseEmail(email);
	if (targetEmail === normaliseEmail(actorEmail)) {
		throw new PortalUserPermissionError('self-edit');
	}
	const target = await dbClient.portalUser.findUnique({ where: { email: targetEmail } });
	if (!target) {
		throw new Error('Portal user not found');
	}
	return dbClient.portalUser.delete({ where: { email: targetEmail } });
}
