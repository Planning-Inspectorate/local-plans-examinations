import type { PrismaClient } from '@pins/local-plans-database/src/client/client.ts';

/**
 * LP-1025: the Admin and Editor roles for the front office (portal). Roles are
 * scoped per LPA — a user holds one role per LPA on their PortalUserLpa rows.
 *
 * Admin of an LPA — can manage documents (upload, delete, submit) for the LPA
 * and manage users (add, remove, update and change the permissions of other
 * users of the LPA). There are a maximum of 3 admins per LPA, and the first 3
 * users added through the back office for an LPA are automatically assigned
 * the Admin role. An admin cannot change their own permissions, only those of
 * other users.
 *
 * Editor of an LPA — can only manage documents for the LPA. No limit on
 * numbers, and they cannot change any permissions.
 *
 * Removal: removing a user from an LPA deletes the user entirely only when it
 * is their last LPA, otherwise the user keeps their other LPA roles.
 */

export const EDITOR_ROLE = 'editor';
export const ADMIN_ROLE = 'admin';

/** The portal roles by name: Admin and Editor (LP-1025). */
export const ROLES = { admin: ADMIN_ROLE, editor: EDITOR_ROLE } as const;

/** Read-only list of every portal role. */
const PORTAL_ROLES: readonly PortalRole[] = Object.values(ROLES);

/** The maximum number of admin users an LPA can have. */
export const MAXIMUM_ADMIN_ADMINS = 3;

export type PortalRole = typeof ADMIN_ROLE | typeof EDITOR_ROLE;

/** Reason codes the user management actions can fail with. */
export type PortalUserPermissionReason = 'not-admin' | 'self-edit' | 'admin-limit';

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

/** @param reason why the action was refused: `not-admin` (the actor lacks the manage-users permission on the LPA), `self-edit` (the actor attempted to change their own permissions) or `admin-limit` (the maximum number of admin users has been reached). */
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
export type PortalUserDb = Pick<PrismaClient, 'portalUser' | 'portalUserLpa' | '$transaction'>;

export type PortalUser = {
	id: string;
	email: string;
	createdBy: string | null;
	createdDate: Date;
};

/** Count of users holding the admin role on an LPA, optionally excluding one user. */
export async function countAdminUsers(dbClient: PortalUserDb, lpaCode: string, excludeEmail?: string): Promise<number> {
	return dbClient.portalUserLpa.count({
		where: {
			lpaCode,
			role: ADMIN_ROLE,
			...(excludeEmail ? { portalUserLink: { email: { not: excludeEmail } } } : {})
		}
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

/** The LPA role a user holds, or null when they have none on that LPA. */
export async function getPortalUserRoleOnLpa(
	dbClient: PortalUserDb,
	email: string,
	lpaCode: string
): Promise<string | null> {
	const user = await dbClient.portalUser.findUnique({
		where: { email: normaliseEmail(email) },
		select: { lpaRoles: { select: { role: true, lpaCode: true } } }
	});
	return user?.lpaRoles.find((item) => item.lpaCode === lpaCode)?.role ?? null;
}

/**
 * Adds a user to the LPA's portal users. The first three users added through the
 * back office for an LPA are automatically assigned the Admin role; after that the
 * requested role applies, with the maximum of 3 admins per LPA enforced.
 */
export async function addPortalUser(
	dbClient: PortalUserDb,
	{
		email,
		lpaCode,
		role = EDITOR_ROLE,
		createdBy
	}: {
		email: string;
		lpaCode: string;
		role?: string;
		createdBy?: string;
	}
): Promise<void> {
	const normalisedEmail = normaliseEmail(email);
	const membershipCount = await dbClient.portalUserLpa.count({ where: { lpaCode } });
	// the first three users added in the back office for an LPA are automatically Admins
	const effectiveRole = membershipCount < MAXIMUM_ADMIN_ADMINS ? ADMIN_ROLE : normalizeRole(role);
	if (!isPortalRole(effectiveRole)) {
		throw new Error('A valid portal role is required');
	}
	if (effectiveRole === ADMIN_ROLE) {
		await assertAdminCapacity(dbClient, lpaCode);
	}
	// find the user, creating their row on their first LPA
	const user = await dbClient.portalUser.upsert({
		where: { email: normalisedEmail },
		update: {},
		create: { email: normalisedEmail, createdBy }
	});
	const alreadyOnLpa = await dbClient.portalUserLpa.findFirst({
		where: { lpaCode, portalUserLink: { email: normalisedEmail } }
	});
	if (alreadyOnLpa) {
		throw new Error('The user already has a role on this LPA');
	}
	await dbClient.portalUserLpa.create({
		data: {
			portalUserLink: { connect: { id: user.id } },
			lpa: { connect: { lpaCode } },
			role: effectiveRole
		}
	});
}

/** Throws the `admin-limit` error when appointing another admin of the LPA (excluding the given user) would exceed the maximum of 3. */
async function assertAdminCapacity(dbClient: PortalUserDb, lpaCode: string, excludeEmail?: string): Promise<void> {
	if ((await countAdminUsers(dbClient, lpaCode, excludeEmail)) >= MAXIMUM_ADMIN_ADMINS) {
		throw new PortalUserPermissionError('admin-limit');
	}
}

/** Resolves the role the calling user holds on the LPA, or null when they are not a user of it. */
async function actorRole(dbClient: PortalUserDb, actorEmail: string, lpaCode: string): Promise<string | null> {
	return getPortalUserRoleOnLpa(dbClient, actorEmail, lpaCode);
}

/**
 * Updates a user's role on the LPA. Only admins of the LPA can do this, and an
 * admin cannot change their own role; the maximum of 3 admins per LPA is enforced.
 */
export async function updatePortalUserRole(
	dbClient: PortalUserDb,
	{
		actorEmail,
		lpaCode,
		email,
		role
	}: {
		/** The email of the user attempting the change — must be an admin of the LPA. */
		actorEmail: string;
		lpaCode: string;
		email: string;
		role: string;
	}
): Promise<void> {
	if (!canManageUsers(await actorRole(dbClient, actorEmail, lpaCode))) {
		throw new PortalUserPermissionError('not-admin');
	}
	const targetEmail = normaliseEmail(email);
	if (targetEmail === normaliseEmail(actorEmail)) {
		throw new PortalUserPermissionError('self-edit');
	}
	const target = await dbClient.portalUser.findUnique({
		where: { email: targetEmail },
		select: { lpaRoles: { select: { id: true, role: true, lpaCode: true } } }
	});
	const membership = target?.lpaRoles.find((item) => item.lpaCode === lpaCode);
	if (!target || !membership) {
		throw new Error('Portal user not found on the LPA');
	}
	const newRole = normalizeRole(role);
	if (!isPortalRole(newRole)) {
		throw new Error('A valid portal role is required');
	}
	if (newRole === ADMIN_ROLE) {
		await assertAdminCapacity(dbClient, lpaCode, targetEmail);
	}
	await dbClient.portalUserLpa.update({
		where: { id: membership.id },
		data: { role: newRole }
	});
}

type PortalUserWithMemberships = {
	id: string;
	email: string;
	lpaRoles: { id: string; role: string; lpaCode: string }[];
};

/**
 * Removes a user's role on the LPA. Only admins of the LPA can do this, and an
 * admin cannot remove themselves (removing yourself changes your own permissions).
 * The user row is deleted entirely only when it was the user's last LPA, so users
 * assigned to several LPAs in the future keep their other roles.
 */
export async function removePortalUser(
	dbClient: PortalUserDb,
	{
		actorEmail,
		lpaCode,
		email
	}: {
		/** The email of the user attempting the removal — must be an admin of the LPA. */
		actorEmail: string;
		lpaCode: string;
		email: string;
	}
): Promise<{ userDeleted: boolean }> {
	if (!canManageUsers(await actorRole(dbClient, actorEmail, lpaCode))) {
		throw new PortalUserPermissionError('not-admin');
	}
	const targetEmail = normaliseEmail(email);
	if (targetEmail === normaliseEmail(actorEmail)) {
		throw new PortalUserPermissionError('self-edit');
	}
	const target = (await dbClient.portalUser.findUnique({
		where: { email: targetEmail },
		select: {
			id: true,
			email: true,
			lpaRoles: { select: { id: true, role: true, lpaCode: true } }
		}
	})) as PortalUserWithMemberships | null;
	const membership = target?.lpaRoles.find((item) => item.lpaCode === lpaCode);
	if (!target || !membership) {
		throw new Error('Portal user not found on the LPA');
	}

	// delete the user only when the LPA being removed is their last one
	const userDeleted = target.lpaRoles.length === 1;

	await dbClient.$transaction(async (tx) => {
		await tx.portalUserLpa.delete({ where: { id: membership.id } });
		if (userDeleted) {
			await tx.portalUser.delete({ where: { id: target.id } });
		}
	});

	return { userDeleted };
}
