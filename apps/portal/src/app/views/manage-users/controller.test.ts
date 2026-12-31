// @ts-nocheck

import assert from 'node:assert';
import { describe, it, mock } from 'node:test';
import { configureNunjucks } from '../../nunjucks.ts';
import {
	buildManageUsersPage,
	buildAddUserDetailsPage,
	buildSaveAddUserDetails,
	buildChangeUserDetailsPage
} from './controller.ts';

const templateData = {
	config: { styleFile: 'style.css', headerTitle: '', footerLinks: [], primaryNavigationLinks: [] }
};

const admin = {
	userId: 'user-1',
	fullName: 'Ada Lovelace',
	email: 'ada@lpa.gov.uk',
	roleDisplay: 'Admin',
	isSelf: true,
	canChangeDetails: false,
	canChangeRole: false,
	canRemove: false
};

const editor = {
	userId: 'user-2',
	fullName: 'Ben Editor',
	email: 'ben@lpa.gov.uk',
	roleDisplay: 'Editor',
	isSelf: false,
	canChangeDetails: true,
	canChangeRole: true,
	canRemove: true
};

describe('manage users page template', () => {
	it('renders the title, the copy and the Add user button', () => {
		const nunjucks = configureNunjucks();
		const html = nunjucks.render('views/manage-users/manage-users.njk', {
			...templateData,
			pageTitle: 'Manage users',
			pageHeading: 'Manage users',
			addCopy: 'Add, edit or remove users',
			showAddUser: true,
			cards: []
		});
		assert.ok(html.includes('Manage users'), 'expected Manage users heading');
		assert.ok(html.includes('Add, edit or remove users'), 'expected the add copy');
		assert.ok(html.includes('href="/manage-users/add-user"'), 'expected a link to add a user');
		assert.ok(html.includes('Add user'), 'expected the Add user button');
	});

	it('hides the Add user button when the signed-in user is not an admin', () => {
		const nunjucks = configureNunjucks();
		const html = nunjucks.render('views/manage-users/manage-users.njk', {
			...templateData,
			addCopy: 'Add, edit or remove users',
			showAddUser: false,
			cards: []
		});
		assert.ok(!html.includes('href="/manage-users/add-user"'), 'expected no Add user link');
	});

	it('renders a card with the full name, Name, Email address and Role rows', () => {
		const nunjucks = configureNunjucks();
		const html = nunjucks.render('views/manage-users/manage-users.njk', {
			...templateData,
			addCopy: 'Add, edit or remove users',
			showAddUser: true,
			cards: [admin, editor]
		});
		assert.ok(html.includes('Ada Lovelace'), 'expected the user full name as the card title');
		for (const row of ['Name', 'Email address', 'Role']) {
			assert.ok(html.includes(row), `expected a ${row} row`);
		}
		assert.ok(html.includes('ada@lpa.gov.uk'), 'expected the email address');
		assert.ok(html.includes('Admin'), 'expected the role');
	});

	it('shows the Remove link and Change links for an admin', () => {
		const nunjucks = configureNunjucks();
		const html = nunjucks.render('views/manage-users/manage-users.njk', {
			...templateData,
			addCopy: 'Add, edit or remove users',
			showAddUser: true,
			cards: [admin, editor]
		});
		assert.ok(html.includes('/manage-users/user-2/remove'), 'expected a Remove link');
		assert.ok(html.includes('/manage-users/user-2/details'), 'expected a Change link for details');
		assert.ok(html.includes('/manage-users/user-2/role'), 'expected a Change link for role');
	});

	it("the signed-in user's own card has no Change or Remove links and ends with (you)", () => {
		const nunjucks = configureNunjucks();
		const html = nunjucks.render('views/manage-users/manage-users.njk', {
			...templateData,
			addCopy: 'Add, edit or remove users',
			showAddUser: true,
			cards: [admin]
		});
		assert.ok(!html.includes('/manage-users/user-1/remove'), 'expected no Remove link for self');
		assert.ok(!html.includes('/manage-users/user-1/role'), 'expected no Change link for own role');
		assert.ok(!html.includes('/manage-users/user-1/details'), 'expected no Change link for own details');
		assert.ok(html.includes('Ada Lovelace (you)'), 'expected the signed-in user card title to end with (you)');
	});

	it('a non-admin sees no Change or Remove links', () => {
		const nunjucks = configureNunjucks();
		const html = nunjucks.render('views/manage-users/manage-users.njk', {
			...templateData,
			addCopy: 'Add, edit or remove users',
			showAddUser: false,
			cards: [{ ...editor, canChangeDetails: false, canChangeRole: false, canRemove: false }]
		});
		assert.ok(!html.includes('Change'), 'expected no Change links');
		assert.ok(!html.includes('Remove'), 'expected no Remove link');
	});
});

describe('buildManageUsersPage', () => {
	function fakeDb() {
		return {
			portalUser: {
				findUnique: mock.fn(async ({ where }) => {
					if (where.email !== 'ada@lpa.gov.uk') {
						return null;
					}
					return {
						lpaRoles: [{ lpaCode: 'LPA-1', role: 'admin' }]
					};
				})
			},
			portalUserLpa: {
				findMany: mock.fn(async ({ where }) => {
					if (where.lpaCode !== 'LPA-1') {
						return [];
					}
					return [
						{
							role: 'admin',
							portalUserLink: { id: 'user-1', email: 'ada@lpa.gov.uk', firstName: 'Ada', lastName: 'Lovelace' }
						},
						{
							role: 'editor',
							portalUserLink: { id: 'user-2', email: 'zoe@lpa.gov.uk', firstName: 'Zoe', lastName: 'Editor' }
						},
						{
							role: 'editor',
							portalUserLink: { id: 'user-3', email: 'ben@lpa.gov.uk', firstName: 'Ben', lastName: 'Alpha' }
						}
					];
				})
			}
		};
	}

	const service = { db: fakeDb() };

	it('lists the users with the signed-in user first and the rest in alphabetical order', async () => {
		const res = {
			render: mock.fn(async (view, data) => ({ view, data })),
			redirect: mock.fn(async () => {})
		};
		const req = { session: { isAuthenticated: true, authenticatedEmail: 'ada@lpa.gov.uk' } };

		await buildManageUsersPage(service)(req, res);

		assert.strictEqual(res.render.mock.callCount(), 1);
		const [view, data] = res.render.mock.calls[0].arguments;
		assert.strictEqual(view, 'views/manage-users/manage-users.njk');
		assert.deepEqual(
			data.cards.map((card) => card.fullName),
			['Ada Lovelace', 'Ben Alpha', 'Zoe Editor']
		);
		assert.ok(data.showAddUser, 'an admin sees the Add user button');
		assert.ok(data.cards[0].isSelf, 'the signed-in user is marked as self');
		assert.ok(!data.cards[0].canChangeDetails, 'the signed-in user has no Change link on their own card');
	});

	it('a signed-in editor sees the users but no Add user button and no Change links', async () => {
		const res = {
			render: mock.fn(async (view, data) => ({ view, data })),
			redirect: mock.fn(async () => {})
		};
		const req = { session: { isAuthenticated: true, authenticatedEmail: 'ada@lpa.gov.uk' } };
		const editorService = {
			db: {
				portalUser: {
					findUnique: mock.fn(async ({ where }) => {
						if (where.email !== 'ada@lpa.gov.uk') {
							return null;
						}
						return { lpaRoles: [{ lpaCode: 'LPA-1', role: 'editor' }] };
					})
				},
				portalUserLpa: {
					findMany: mock.fn(async () => [
						{
							role: 'editor',
							portalUserLink: { id: 'user-1', email: 'ada@lpa.gov.uk', firstName: 'Ada', lastName: 'Lovelace' }
						}
					])
				}
			}
		};

		await buildManageUsersPage(editorService)(req, res);

		const [view, data] = res.render.mock.calls[0].arguments;
		assert.strictEqual(view, 'views/manage-users/manage-users.njk');
		assert.strictEqual(data.showAddUser, false);
		assert.deepEqual(data.cards[0].canChangeDetails, false);
		assert.deepEqual(data.cards[0].canChangeRole, false);
		assert.deepEqual(data.cards[0].canRemove, false);
	});
});

describe('enter the user details template', () => {
	it('renders the title, the three inputs and prefilled values', () => {
		const nunjucks = configureNunjucks();
		const html = nunjucks.render('views/manage-users/enter-user-details.njk', {
			...templateData,
			pageTitle: "Enter the user's details",
			pageHeading: "Enter the user's details",
			formAction: '/manage-users/add-user',
			backLinkUrl: '/manage-users',
			values: { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@lpa.gov.uk' }
		});
		for (const label of ['First name', 'Last name', 'Email address']) {
			assert.ok(html.includes(label), `expected a ${label} input`);
		}
		assert.ok(html.includes('value="Ada"'), 'expected the first name to be populated');
		assert.ok(html.includes('value="Lovelace"'), 'expected the last name to be populated');
		assert.ok(html.includes('value="ada@lpa.gov.uk"'), 'expected the email address to be populated');
		// the heading is HTML-escaped, so "user's" appears as "user&#39;s"
		assert.ok(html.includes('Enter the user&#39;s details'), 'expected the page heading');
	});

	it('renders a validation error', () => {
		const nunjucks = configureNunjucks();
		const html = nunjucks.render('views/manage-users/enter-user-details.njk', {
			...templateData,
			pageTitle: "Enter the user's details",
			pageHeading: "Enter the user's details",
			formAction: '/manage-users/add-user',
			backLinkUrl: '/manage-users',
			values: {},
			errors: { firstName: { msg: 'Enter a first name' } },
			errorSummary: [{ text: 'Enter a first name', href: '#first-name' }]
		});
		assert.ok(html.includes('Enter a first name'), 'expected the error message');
	});

	it('shows no error summary when there are no errors', () => {
		const nunjucks = configureNunjucks();
		const html = nunjucks.render('views/manage-users/enter-user-details.njk', {
			...templateData,
			pageTitle: "Enter the user's details",
			pageHeading: "Enter the user's details",
			formAction: '/manage-users/add-user',
			backLinkUrl: '/manage-users',
			values: {}
		});
		assert.ok(!html.includes('There is a problem'), 'expected no error summary box');
	});
});

describe('manage users journeys', () => {
	it('the add user details page is populated from the previously entered answers', async () => {
		const res = {
			render: mock.fn(async (view, data) => ({ view, data })),
			redirect: mock.fn(async () => {})
		};
		const req = {
			session: {
				isAuthenticated: true,
				manageUsersNewUser: { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@lpa.gov.uk' }
			}
		};

		await buildAddUserDetailsPage()(req, res);

		const [view, data] = res.render.mock.calls[0].arguments;
		assert.strictEqual(view, 'views/manage-users/enter-user-details.njk');
		assert.equal(data.values.firstName, 'Ada');
		assert.equal(data.values.lastName, 'Lovelace');
		assert.equal(data.values.email, 'ada@lpa.gov.uk');
		assert.ok(!('errors' in data), 'expected no errors data on the page');
	});

	it('saving valid add user details stores them in the session and moves on to the role question', async () => {
		const res = {
			render: mock.fn(async (view, data) => ({ view, data })),
			redirect: mock.fn(async (path) => path)
		};
		const req = {
			session: { isAuthenticated: true },
			body: { firstName: 'Ada', lastName: 'Lovelace', email: 'Ada@LPA.gov.uk' }
		};

		await buildSaveAddUserDetails()(req, res);

		assert.strictEqual(res.redirect.mock.callCount(), 1);
		assert.strictEqual(res.redirect.mock.calls[0].arguments[0], '/manage-users/add-user/role');
		assert.deepEqual(req.session.manageUsersNewUser, {
			firstName: 'Ada',
			lastName: 'Lovelace',
			email: 'ada@lpa.gov.uk'
		});
	});

	it('invalid add user details re-render the page with errors and the entered answers', async () => {
		const res = {
			render: mock.fn(async (view, data) => ({ view, data })),
			redirect: mock.fn(async (path) => path)
		};
		const req = {
			session: { isAuthenticated: true },
			body: { lastName: 'Lovelace', email: 'not-an-email' }
		};

		await buildSaveAddUserDetails()(req, res);

		assert.strictEqual(res.render.mock.callCount(), 1);
		const [view, data] = res.render.mock.calls[0].arguments;
		assert.strictEqual(view, 'views/manage-users/enter-user-details.njk');
		assert.ok(data.errors.firstName);
		assert.ok(data.errors.email);
		assert.equal(data.values.lastName, 'Lovelace');
		assert.ok(data.errorSummary.some((error) => error.text === 'Enter a first name'));
	});

	it('a malformed user id in the change details url renders the not found page', async () => {
		const res = {
			render: mock.fn(async (view) => view),
			redirect: mock.fn(async (path) => path),
			status: mock.fn((code) => res)
		};
		const req = {
			session: { isAuthenticated: true, authenticatedEmail: 'ada@lpa.gov.uk' },
			params: { userId: 'not-a-guid' }
		};
		const adminService = {
			db: {
				portalUser: {
					findUnique: mock.fn(async () => ({ lpaRoles: [{ lpaCode: 'LPA-1', role: 'admin' }] }))
				}
			}
		};

		await buildChangeUserDetailsPage(adminService)(req, res);

		assert.strictEqual(res.status.mock.callCount(), 1);
		assert.strictEqual(res.status.mock.calls[0].arguments[0], 404);
	});
});
