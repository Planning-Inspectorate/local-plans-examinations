import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import {
	addPortalUser,
	ADMIN_ROLE,
	canManageDocuments,
	canManageUsers,
	countAdminUsers,
	getPortalUserByEmail,
	getPortalUserRoleOnLpa,
	getLpaPortalUser,
	isPortalRole,
	listLpaPortalUsers,
	MAXIMUM_ADMIN_ADMINS,
	PortalUserPermissionError,
	removePortalUser,
	updatePortalUserDetails,
	updatePortalUserRole,
	portalUserFullName
} from './portal-users.service.ts';

type RoleRow = { id: string; lpaCode: string; role: string; userEmail: string; createdDate: Date };

type UserRow = {
	id: string;
	email: string;
	firstName: string | null;
	lastName: string | null;
	createdBy: string | null;
	createdDate: Date;
};

let rowCounter = 0;

function createDb(initialRoles: { email: string; lpaCode: string; role: string }[] = []) {
	const users: UserRow[] = [];
	const memberships: RoleRow[] = [];

	for (const initialRole of initialRoles) {
		const email = initialRole.email.toLowerCase();
		let user = users.find((item) => item.email === email);
		if (!user) {
			user = {
				id: `user-${++rowCounter}`,
				email,
				firstName: null,
				lastName: null,
				createdBy: null,
				createdDate: new Date()
			};
			users.push(user);
		}
		memberships.push({
			id: `membership-${++rowCounter}`,
			lpaCode: initialRole.lpaCode,
			role: initialRole.role,
			userEmail: email,
			createdDate: new Date()
		});
	}

	const findUserByEmail = ({ where }: { where: { email?: string; id?: string } }) =>
		where.email
			? users.find((item) => item.email === where.email?.toLowerCase())
			: users.find((item) => item.id === where.id);

	const db = {
		portalUser: {
			count: mock.fn(async () => users.length),
			findUnique: mock.fn(async (args: { where: { email?: string; id?: string }; select?: unknown }) => {
				const user = findUserByEmail(args);
				if (!user) return null;
				if (args.select) {
					return {
						...user,
						lpaRoles: memberships.filter((membership) => membership.userEmail === user.email)
					};
				}
				return { ...user };
			}),
			findMany: mock.fn(async () => [...users]),
			upsert: mock.fn(
				async ({
					where,
					create
				}: {
					where: { email: string };
					create: { email: string; firstName?: string; lastName?: string; createdBy?: string | null };
				}) => {
					const existing = users.find((item) => item.email === where.email.toLowerCase());
					if (existing) return existing;
					const user: UserRow = {
						id: `user-${++rowCounter}`,
						email: (create.email as string).toLowerCase(),
						firstName: create.firstName ?? null,
						lastName: create.lastName ?? null,
						createdBy: (create.createdBy as string | null) ?? null,
						createdDate: new Date()
					};
					users.push(user);
					return user;
				}
			),
			update: mock.fn(async ({ where, data }: { where: { id: string }; data: Partial<UserRow> }) => {
				const user = users.find((item) => item.id === where.id);
				if (!user) throw new Error('record not found');
				const previousEmail = user.email;
				Object.assign(user, data);
				// keep memberships pointing at the user, the way a real FK would
				const membershipsOfUser = memberships.filter((membership) => membership.userEmail === previousEmail);
				for (const membership of membershipsOfUser) {
					membership.userEmail = user.email;
				}
				return user;
			}),
			delete: mock.fn(async ({ where }: { where: { id: string } }) => {
				const index = users.findIndex((user) => user.id === where.id);
				if (index === -1) throw new Error('record not found');
				return users.splice(index, 1)[0];
			})
		},
		portalUserLpa: {
			count: mock.fn(
				async ({
					where
				}: {
					where?: { lpaCode?: string; role?: string; portalUserLink?: { email?: { not: string } } };
				} = {}) =>
					memberships.filter(
						(membership) =>
							(!where?.lpaCode || membership.lpaCode === where.lpaCode) &&
							(!where?.role || membership.role === where.role) &&
							(!where?.portalUserLink?.email?.not || membership.userEmail !== where.portalUserLink.email.not) &&
							(!where?.lpaCode || membership.lpaCode === where.lpaCode)
					).length
			),
			create: mock.fn(
				async ({
					data
				}: {
					data: {
						role: string;
						portalUserLink: { connect: { id: string } };
						lpa?: { connect: { lpaCode: string } };
					};
				}) => {
					const user = users.find((item) => item.id === data.portalUserLink.connect.id);
					if (!user) throw new Error('record not found');
					const membership: RoleRow = {
						id: `membership-${++rowCounter}`,
						lpaCode: data.lpa?.connect.lpaCode ?? '',
						role: data.role,
						userEmail: user.email,
						createdDate: new Date()
					};
					memberships.push(membership);
					return membership;
				}
			),
			findFirst: mock.fn(
				async ({
					where
				}: {
					where: {
						lpaCode: string;
						portalUserLink: { email?: string; id?: string };
						select?: { portalUserLink?: { select?: Record<string, boolean> } };
					};
				}) => {
					const membership = memberships.find(
						(membership) =>
							membership.lpaCode === where.lpaCode &&
							((where.portalUserLink.email && membership.userEmail === where.portalUserLink.email.toLowerCase()) ||
								(where.portalUserLink.id &&
									users.find((user) => user.id === where.portalUserLink.id)?.email === membership.userEmail))
					);
					if (!membership) return null;
					return {
						...membership,
						portalUserLink: users.find((user) => user.email === membership.userEmail)
					};
				}
			),
			findMany: mock.fn(
				async ({ where, orderBy }: { where?: { lpaCode?: string }; orderBy?: { createdDate?: string } } = {}) =>
					memberships
						.filter((membership) => !where?.lpaCode || membership.lpaCode === where.lpaCode)
						.map((membership) => ({
							...membership,
							portalUserLink: users.find((user) => user.email === membership.userEmail)
						}))
						.sort((a, b) =>
							orderBy?.createdDate === 'asc'
								? a.createdDate.getTime() - b.createdDate.getTime()
								: b.createdDate.getTime() - a.createdDate.getTime()
						)
			),
			update: mock.fn(async ({ where, data }: { where: { id: string }; data: { role: string } }) => {
				const membership = memberships.find((item) => item.id === where.id);
				if (!membership) throw new Error('record not found');
				membership.role = data.role;
				return membership;
			}),
			delete: mock.fn(async ({ where }: { where: { id: string } }) => {
				const index = memberships.findIndex((membership) => membership.id === where.id);
				if (index === -1) throw new Error('record not found');
				return memberships.splice(index, 1)[0];
			})
		},
		$transaction: mock.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(db))
	};
	return { db, users, memberships };
}

const LPA = 'LPA-1';

function permissionError(reason: string) {
	return new PortalUserPermissionError(reason as never);
}

function roleOn(memberships: RoleRow[], email: string, lpaCode = LPA) {
	return memberships.find((membership) => membership.userEmail === email && membership.lpaCode === lpaCode)?.role;
}

describe('portal roles (LP-1025)', () => {
	it('both roles can manage documents, only admins can manage users', () => {
		assert.equal(canManageDocuments(ADMIN_ROLE), true);
		assert.equal(canManageDocuments('editor'), true);
		assert.equal(canManageDocuments(''), false);
		assert.equal(canManageUsers(ADMIN_ROLE), true);
		assert.equal(canManageUsers('editor'), false);
		assert.equal(canManageUsers(null), false);
		assert.equal(isPortalRole('editor'), true);
		assert.equal(isPortalRole('unknown-role'), false);
	});

	it('the maximum number of admin users an LPA can have is 3', () => {
		assert.equal(MAXIMUM_ADMIN_ADMINS, 3);
	});

	it('the first three users added for an LPA are automatically designated Admin, per LPA', async () => {
		const { db, memberships } = createDb();

		await addPortalUser(db as never, { email: 'one@lpa.gov.uk', lpaCode: LPA, role: 'editor' });
		await addPortalUser(db as never, { email: 'Two@LPA.gov.uk', lpaCode: LPA, role: 'editor' });
		await addPortalUser(db as never, { email: '  three@lpa.gov.uk ', lpaCode: LPA, createdBy: 'back-office' });
		await addPortalUser(db as never, { email: 'four@lpa.gov.uk', lpaCode: LPA, role: 'editor' });
		// a different LPA starts its own first-three sequence
		await addPortalUser(db as never, { email: 'one@lpa.gov.uk', lpaCode: 'LPA-2', role: 'editor' });

		assert.deepEqual(
			memberships
				.filter((membership) => membership.lpaCode === LPA)
				.map((membership) => ({ email: membership.userEmail, role: membership.role })),
			[
				{ email: 'one@lpa.gov.uk', role: ADMIN_ROLE },
				{ email: 'two@lpa.gov.uk', role: ADMIN_ROLE },
				{ email: 'three@lpa.gov.uk', role: ADMIN_ROLE },
				{ email: 'four@lpa.gov.uk', role: 'editor' }
			]
		);
		assert.equal(roleOn(memberships, 'one@lpa.gov.uk', 'LPA-2'), ADMIN_ROLE);
	});

	it('adds a user already known to the service to another LPA without duplicating the user', async () => {
		const { db, users, memberships } = createDb();

		await addPortalUser(db as never, { email: 'One@LPA.gov.uk', lpaCode: LPA, role: 'editor' });
		await addPortalUser(db as never, { email: 'one@lpa.gov.uk', lpaCode: 'LPA-2', role: 'editor' });

		assert.equal(users.filter((user) => user.email === 'one@lpa.gov.uk').length, 1);
		assert.equal(memberships.filter((membership) => membership.userEmail === 'one@lpa.gov.uk').length, 2);
	});

	it('cannot add the same user to the same LPA twice', async () => {
		const { db, memberships } = createDb();

		await addPortalUser(db as never, { email: 'one@lpa.gov.uk', lpaCode: LPA, role: 'editor' });

		await assert.rejects(
			() => addPortalUser(db as never, { email: 'one@lpa.gov.uk', lpaCode: LPA, role: 'editor' }),
			/The user already has a role on this LPA/
		);
		assert.equal(memberships.length, 1);
	});

	it('emails are normalised for lookups', async () => {
		const { db } = createDb([{ email: 'admin@lpa.gov.uk', lpaCode: LPA, role: ADMIN_ROLE }]);

		const user = await getPortalUserByEmail(db as never, '  Admin@LPA.gov.uk ');
		assert.equal(user?.email, 'admin@lpa.gov.uk');
		assert.equal(await getPortalUserRoleOnLpa(db as never, 'Admin@LPA.gov.uk', LPA), ADMIN_ROLE);
		assert.equal(await getPortalUserRoleOnLpa(db as never, 'admin@lpa.gov.uk', 'LPA-OTHER'), null);
	});

	it('refuses more than three admins on an LPA', async () => {
		const { db } = createDb([
			{ email: 'admin-1@lpa.gov.uk', lpaCode: LPA, role: ADMIN_ROLE },
			{ email: 'admin-2@lpa.gov.uk', lpaCode: LPA, role: ADMIN_ROLE },
			{ email: 'admin-3@lpa.gov.uk', lpaCode: LPA, role: ADMIN_ROLE }
		]);
		assert.equal(await countAdminUsers(db as never, LPA), MAXIMUM_ADMIN_ADMINS);

		await assert.rejects(
			() => addPortalUser(db as never, { email: 'fourth@lpa.gov.uk', lpaCode: LPA, role: ADMIN_ROLE }),
			permissionError('admin-limit')
		);
		// the maximum applies per LPA, so another LPA can still appoint admins
		const otherLpa = createDb();
		await addPortalUser(otherLpa.db as never, { email: 'fourth@lpa.gov.uk', lpaCode: 'LPA-2', role: ADMIN_ROLE });
	});

	it('an admin of the LPA can update another user’s role between admin and editor', async () => {
		const adminEmail = 'admin@lpa.gov.uk';
		const { db, memberships } = createDb([
			{ email: adminEmail, lpaCode: LPA, role: ADMIN_ROLE },
			{ email: 'editor@lpa.gov.uk', lpaCode: LPA, role: 'editor' }
		]);

		await updatePortalUserRole(db as never, {
			actorEmail: adminEmail,
			lpaCode: LPA,
			email: 'editor@lpa.gov.uk',
			role: ADMIN_ROLE
		});
		assert.equal(roleOn(memberships, 'editor@lpa.gov.uk'), ADMIN_ROLE);

		await updatePortalUserRole(db as never, {
			actorEmail: adminEmail,
			lpaCode: LPA,
			email: 'editor@lpa.gov.uk',
			role: 'editor'
		});
		assert.equal(roleOn(memberships, 'editor@lpa.gov.uk'), 'editor');
	});

	it('only admins of the LPA can manage its users', async () => {
		const { db, memberships } = createDb([
			{ email: 'admin@lpa.gov.uk', lpaCode: LPA, role: ADMIN_ROLE },
			{ email: 'editor@lpa.gov.uk', lpaCode: LPA, role: 'editor' },
			// an admin of a different LPA is not an admin of this one
			{ email: 'other-admin@lpa.gov.uk', lpaCode: 'LPA-OTHER', role: ADMIN_ROLE }
		]);

		for (const actorEmail of ['editor@lpa.gov.uk', 'other-admin@lpa.gov.uk']) {
			await assert.rejects(
				() =>
					updatePortalUserRole(db as never, {
						actorEmail,
						lpaCode: LPA,
						email: 'admin@lpa.gov.uk',
						role: 'editor'
					}),
				permissionError('not-admin')
			);
			await assert.rejects(
				() =>
					removePortalUser(db as never, {
						actorEmail,
						lpaCode: LPA,
						email: 'admin@lpa.gov.uk'
					}),
				permissionError('not-admin')
			);
		}
		assert.equal(memberships.length, 3);
	});

	it('an admin cannot change their own role or remove themselves', async () => {
		const { db, memberships } = createDb([{ email: 'admin@lpa.gov.uk', lpaCode: LPA, role: ADMIN_ROLE }]);

		await assert.rejects(
			() =>
				updatePortalUserRole(db as never, {
					actorEmail: 'admin@lpa.gov.uk',
					lpaCode: LPA,
					email: 'admin@lpa.gov.uk',
					role: 'editor'
				}),
			permissionError('self-edit')
		);
		await assert.rejects(
			() => removePortalUser(db as never, { actorEmail: 'admin@lpa.gov.uk', lpaCode: LPA, email: 'admin@lpa.gov.uk' }),
			permissionError('self-edit')
		);
		assert.equal(memberships.length, 1);
	});

	it('removing the last LPA deletes the user, other LPAs keep the user’s roles', async () => {
		const singleLpa = createDb([
			{ email: 'leaver@lpa.gov.uk', lpaCode: LPA, role: 'editor' },
			{ email: 'admin@lpa.gov.uk', lpaCode: LPA, role: ADMIN_ROLE }
		]);

		const removed = await removePortalUser(singleLpa.db as never, {
			actorEmail: 'admin@lpa.gov.uk',
			lpaCode: LPA,
			email: 'Leaver@LPA.gov.uk'
		});
		assert.deepEqual(removed, { userDeleted: true });
		assert.deepEqual(
			singleLpa.users.map((user) => user.email),
			['admin@lpa.gov.uk']
		);

		const multiLpa = createDb([
			{ email: 'admin@lpa.gov.uk', lpaCode: LPA, role: ADMIN_ROLE },
			{ email: 'leaver@lpa.gov.uk', lpaCode: LPA, role: 'editor' },
			{ email: 'leaver@lpa.gov.uk', lpaCode: 'LPA-2', role: ADMIN_ROLE }
		]);

		const kept = await removePortalUser(multiLpa.db as never, {
			actorEmail: 'admin@lpa.gov.uk',
			lpaCode: LPA,
			email: 'Leaver@LPA.gov.uk'
		});
		assert.deepEqual(kept, { userDeleted: false });
		assert.deepEqual(
			multiLpa.memberships
				.filter((membership) => membership.userEmail === 'leaver@lpa.gov.uk')
				.map((membership) => membership.lpaCode),
			['LPA-2']
		);
	});
});

describe('portal user details (LP-1024)', () => {
	it('lists the users of an LPA with the role each holds on it', async () => {
		const { db } = createDb([
			{ email: 'admin@lpa.gov.uk', lpaCode: LPA, role: ADMIN_ROLE },
			{ email: 'editor@lpa.gov.uk', lpaCode: LPA, role: 'editor' },
			{ email: 'elsewhere@lpa.gov.uk', lpaCode: 'LPA-OTHER', role: ADMIN_ROLE }
		]);

		const users = await listLpaPortalUsers(db as never, LPA);
		assert.deepEqual(
			users.map((user) => ({ email: user.email, role: user.role })),
			[
				{ email: 'admin@lpa.gov.uk', role: ADMIN_ROLE },
				{ email: 'editor@lpa.gov.uk', role: 'editor' }
			]
		);
		assert.equal(users[0].firstName, null);
		assert.equal(users[0].lastName, null);
	});

	it('gets one user of the LPA by id, and null for a user who is not on the LPA', async () => {
		const { db, users } = createDb([{ email: 'admin@lpa.gov.uk', lpaCode: LPA, role: ADMIN_ROLE }]);

		const found = await getLpaPortalUser(db as never, LPA, users[0].id);
		assert.equal(found?.email, 'admin@lpa.gov.uk');
		assert.equal(found?.role, ADMIN_ROLE);
		assert.deepEqual(await getLpaPortalUser(db as never, 'LPA-OTHER', users[0].id), null);
	});

	it('stores the name of a user added for their first LPA', async () => {
		const { db, users } = createDb();

		await addPortalUser(db as never, {
			email: 'New.User@lpa.gov.uk',
			lpaCode: LPA,
			firstName: 'New',
			lastName: 'User'
		});

		assert.equal(users[0].email, 'new.user@lpa.gov.uk');
		assert.equal(users[0].firstName, 'New');
		assert.equal(users[0].lastName, 'User');
	});

	it('an admin of the LPA can update another user’s name and email', async () => {
		const { db, memberships, users } = createDb([
			{ email: 'admin@lpa.gov.uk', lpaCode: LPA, role: ADMIN_ROLE },
			{ email: 'editor@lpa.gov.uk', lpaCode: LPA, role: 'editor' }
		]);
		const target = users.find((user) => user.email === 'editor@lpa.gov.uk');

		await updatePortalUserDetails(db as never, {
			actorEmail: 'admin@lpa.gov.uk',
			lpaCode: LPA,
			userId: target?.id ?? '',
			firstName: ' Edith ',
			lastName: 'Editor',
			email: '  Edith@LPA.gov.uk '
		});

		assert.deepEqual(
			memberships.map((membership) => membership.userEmail),
			['admin@lpa.gov.uk', 'edith@lpa.gov.uk']
		);
		assert.deepEqual(
			{ ...target, createdDate: undefined },
			{
				id: target?.id,
				email: 'edith@lpa.gov.uk',
				firstName: 'Edith',
				lastName: 'Editor',
				createdBy: null,
				createdDate: undefined
			}
		);
	});

	it('only admins of the LPA can update a user’s details', async () => {
		const { db, users } = createDb([
			{ email: 'admin@lpa.gov.uk', lpaCode: LPA, role: ADMIN_ROLE },
			{ email: 'editor@lpa.gov.uk', lpaCode: LPA, role: 'editor' }
		]);
		const target = users.find((user) => user.email === 'admin@lpa.gov.uk');

		await assert.rejects(
			() =>
				updatePortalUserDetails(db as never, {
					actorEmail: 'editor@lpa.gov.uk',
					lpaCode: LPA,
					userId: target?.id ?? '',
					firstName: 'Changed'
				}),
			permissionError('not-admin')
		);
	});

	it('refuses to update the details of a user who does not exist', async () => {
		const { db } = createDb([{ email: 'admin@lpa.gov.uk', lpaCode: LPA, role: ADMIN_ROLE }]);

		await assert.rejects(
			() =>
				updatePortalUserDetails(db as never, {
					actorEmail: 'admin@lpa.gov.uk',
					lpaCode: LPA,
					userId: 'missing-user',
					firstName: 'Changed'
				}),
			/Portal user not found/
		);
	});

	it('the full name skips missing parts', () => {
		assert.equal(portalUserFullName({ firstName: 'Ada', lastName: 'Lovelace' }), 'Ada Lovelace');
		assert.equal(portalUserFullName({ firstName: null, lastName: 'Lovelace' }), 'Lovelace');
		assert.equal(portalUserFullName({ firstName: '', lastName: null }), '');
		assert.equal(portalUserFullName({ firstName: undefined, lastName: undefined }), '');
	});
});
