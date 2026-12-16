import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import {
	addPortalUser,
	ADMIN_ROLE,
	canManageDocuments,
	canManageUsers,
	countAdminUsers,
	getPortalUserByEmail,
	isPortalRole,
	MAXIMUM_ADMIN_ADMINS,
	PortalUserPermissionError,
	removePortalUser,
	updatePortalUserRole
} from './portal-users.service.ts';

type UserRow = { id: string; email: string; role: string; createdBy: string | null; createdDate: Date };

function createDb(initialUsers: { email: string; role: string }[] = []) {
	const rows: UserRow[] = initialUsers.map((user) => ({
		id: `id-${crypto.randomUUID().slice(0, 8)}`,
		email: user.email.toLowerCase(),
		role: user.role,
		createdBy: null,
		createdDate: new Date()
	}));

	const db = {
		portalUser: {
			count: mock.fn(
				async ({ where }: { where?: { role?: string; email?: { not: string } } } = {}) =>
					rows.filter(
						(row) => (!where?.role || row.role === where.role) && (!where?.email || row.email !== where.email.not)
					).length
			),
			findUnique: mock.fn(
				async ({ where }: { where: { email: string } }) =>
					rows.find((row) => row.email === where.email.toLowerCase()) ?? null
			),
			findMany: mock.fn(async () => [...rows]),
			create: mock.fn(async ({ data }: { data: Record<string, any> }) => {
				const row: UserRow = {
					id: `id-${crypto.randomUUID().slice(0, 8)}`,
					email: data.email,
					role: data.role,
					createdBy: data.createdBy ?? null,
					createdDate: new Date()
				};
				rows.push(row);
				return row;
			}),
			update: mock.fn(async ({ where, data }: { where: { email: string }; data: { role: string } }) => {
				const row = rows.find((item) => item.email === where.email.toLowerCase());
				if (!row) throw new Error('record not found');
				row.role = data.role;
				return row;
			}),
			delete: mock.fn(async ({ where }: { where: { email: string } }) => {
				const index = rows.findIndex((item) => item.email === where.email.toLowerCase());
				if (index === -1) throw new Error('record not found');
				return rows.splice(index, 1)[0];
			})
		}
	};
	return { db, rows };
}

function permissionError(reason: string) {
	return new PortalUserPermissionError(reason as never);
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

	it('the maximum number of admin users is 3', () => {
		assert.equal(MAXIMUM_ADMIN_ADMINS, 3);
	});

	it('the first three users added are automatically designated Admin', async () => {
		const { db, rows } = createDb();

		await addPortalUser(db as never, { email: 'one@lpa.gov.uk', role: 'editor' });
		await addPortalUser(db as never, { email: 'Two@LPA.gov.uk', role: 'editor' });
		await addPortalUser(db as never, { email: '  three@lpa.gov.uk ', createdBy: 'back-office' });
		await addPortalUser(db as never, { email: 'four@lpa.gov.uk', role: 'editor' });

		assert.deepEqual(
			rows.map((user) => ({ email: user.email, role: user.role })),
			[
				{ email: 'one@lpa.gov.uk', role: ADMIN_ROLE },
				{ email: 'two@lpa.gov.uk', role: ADMIN_ROLE },
				{ email: 'three@lpa.gov.uk', role: ADMIN_ROLE },
				{ email: 'four@lpa.gov.uk', role: 'editor' }
			]
		);
	});

	it('emails are normalised for lookups', async () => {
		const { db } = createDb([{ email: 'admin@lpa.gov.uk', role: 'admin' }]);

		const user = await getPortalUserByEmail(db as never, '  Admin@LPA.gov.uk ');

		assert.equal(user?.role, 'admin');
	});

	it('refuses more than three admins', async () => {
		const { db, rows } = createDb([
			{ email: 'admin-1@lpa.gov.uk', role: ADMIN_ROLE },
			{ email: 'admin-2@lpa.gov.uk', role: ADMIN_ROLE },
			{ email: 'admin-3@lpa.gov.uk', role: ADMIN_ROLE }
		]);
		assert.equal(await countAdminUsers(db as never), MAXIMUM_ADMIN_ADMINS);

		await assert.rejects(
			() => addPortalUser(db as never, { email: 'fourth@lpa.gov.uk', role: ADMIN_ROLE }),
			permissionError('admin-limit')
		);
		assert.equal(rows.length, 3);
	});

	it('an admin can update another user’s role between admin and editor', async () => {
		const { db, rows } = createDb([
			{ email: 'admin@lpa.gov.uk', role: ADMIN_ROLE },
			{ email: 'editor@lpa.gov.uk', role: 'editor' }
		]);

		await updatePortalUserRole(db as never, {
			actorEmail: 'admin@lpa.gov.uk',
			email: 'editor@lpa.gov.uk',
			role: ADMIN_ROLE
		});
		assert.equal(rows.find((user) => user.email === 'editor@lpa.gov.uk')?.role, ADMIN_ROLE);

		await updatePortalUserRole(db as never, {
			actorEmail: 'admin@lpa.gov.uk',
			email: 'editor@lpa.gov.uk',
			role: 'editor'
		});
		assert.equal(rows.find((user) => user.email === 'editor@lpa.gov.uk')?.role, 'editor');
	});

	it('an editor cannot manage users', async () => {
		const { db, rows } = createDb([
			{ email: 'admin@lpa.gov.uk', role: ADMIN_ROLE },
			{ email: 'editor@lpa.gov.uk', role: 'editor' }
		]);

		await assert.rejects(
			() =>
				updatePortalUserRole(db as never, {
					actorEmail: 'editor@lpa.gov.uk',
					email: 'admin@lpa.gov.uk',
					role: 'editor'
				}),
			permissionError('not-admin')
		);
		await assert.rejects(
			() => removePortalUser(db as never, { actorEmail: 'editor@lpa.gov.uk', email: 'admin@lpa.gov.uk' }),
			permissionError('not-admin')
		);
		assert.equal(rows.length, 2);
	});

	it('an admin cannot change their own role or remove themselves', async () => {
		const { db, rows } = createDb([
			{ email: 'admin@lpa.gov.uk', role: ADMIN_ROLE },
			{ email: 'editor@lpa.gov.uk', role: 'editor' }
		]);

		await assert.rejects(
			() =>
				updatePortalUserRole(db as never, {
					actorEmail: 'admin@lpa.gov.uk',
					email: 'admin@lpa.gov.uk',
					role: 'editor'
				}),
			permissionError('self-edit')
		);
		await assert.rejects(
			() => removePortalUser(db as never, { actorEmail: 'admin@lpa.gov.uk', email: 'admin@lpa.gov.uk' }),
			permissionError('self-edit')
		);
		assert.equal(rows.length, 2);
	});

	it('removing a user keeps the other users in place', async () => {
		const { db, rows } = createDb([
			{ email: 'admin@lpa.gov.uk', role: ADMIN_ROLE },
			{ email: 'leaver@lpa.gov.uk', role: 'editor' }
		]);

		const removed = await removePortalUser(db as never, {
			actorEmail: 'admin@lpa.gov.uk',
			email: 'Leaver@LPA.gov.uk'
		});
		assert.equal(removed.email, 'leaver@lpa.gov.uk');
		assert.deepEqual(
			rows.map((user) => user.email),
			['admin@lpa.gov.uk']
		);
	});
});
