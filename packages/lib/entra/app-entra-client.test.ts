// @ts-nocheck

import { mockLogger } from '@planning-inspectorate/core/testing';
import assert from 'node:assert';
import { describe, it, mock } from 'node:test';
import { AppEntraClient, initAppEntraClient } from './app-entra-client.ts';

function createCredential(token = { token: 'graph-token', expiresOnTimestamp: Date.now() + 60_000 }) {
	return { getToken: mock.fn(async () => token) };
}

function jsonResponse(status, body = {}) {
	return { status, ok: status >= 200 && status < 300, json: async () => body };
}

describe('AppEntraClient.getUserEmail', () => {
	it('requests the user from Microsoft Graph with an app token', async () => {
		const credential = createCredential();
		const fetchImpl = mock.fn(async () => jsonResponse(200, { mail: 'jane.officer@pins.gov.uk' }));
		const client = new AppEntraClient(credential, fetchImpl);

		await client.getUserEmail('officer-id');

		assert.deepStrictEqual(credential.getToken.mock.calls[0].arguments, ['https://graph.microsoft.com/.default']);
		const [url, init] = fetchImpl.mock.calls[0].arguments;
		assert.strictEqual(url, 'https://graph.microsoft.com/v1.0/users/officer-id?$select=mail,userPrincipalName');
		assert.strictEqual(init.headers.Authorization, 'Bearer graph-token');
	});

	it('returns the mail address', async () => {
		const client = new AppEntraClient(
			createCredential(),
			mock.fn(async () =>
				jsonResponse(200, { mail: ' jane.officer@pins.gov.uk ', userPrincipalName: 'jo@pins.gov.uk' })
			)
		);

		assert.strictEqual(await client.getUserEmail('officer-id'), 'jane.officer@pins.gov.uk');
	});

	it('falls back to the user principal name when there is no mail address', async () => {
		const client = new AppEntraClient(
			createCredential(),
			mock.fn(async () => jsonResponse(200, { mail: null, userPrincipalName: 'jo@pins.gov.uk' }))
		);

		assert.strictEqual(await client.getUserEmail('officer-id'), 'jo@pins.gov.uk');
	});

	it('returns undefined when the user has no address', async () => {
		const client = new AppEntraClient(
			createCredential(),
			mock.fn(async () => jsonResponse(200, { mail: '', userPrincipalName: null }))
		);

		assert.strictEqual(await client.getUserEmail('officer-id'), undefined);
	});

	it('returns undefined when the user does not exist', async () => {
		const client = new AppEntraClient(
			createCredential(),
			mock.fn(async () => jsonResponse(404))
		);

		assert.strictEqual(await client.getUserEmail('missing-id'), undefined);
	});

	it('encodes the user id in the URL', async () => {
		const fetchImpl = mock.fn(async () => jsonResponse(404));
		const client = new AppEntraClient(createCredential(), fetchImpl);

		await client.getUserEmail('a/b?c');

		assert.match(fetchImpl.mock.calls[0].arguments[0], /\/users\/a%2Fb%3Fc\?/);
	});

	it('throws when Graph returns an error', async () => {
		const client = new AppEntraClient(
			createCredential(),
			mock.fn(async () => jsonResponse(403))
		);

		await assert.rejects(client.getUserEmail('officer-id'), /status 403/);
	});

	it('throws when no token can be obtained', async () => {
		const fetchImpl = mock.fn();
		const client = new AppEntraClient(createCredential(null), fetchImpl);

		await assert.rejects(client.getUserEmail('officer-id'), /access token/);
		assert.strictEqual(fetchImpl.mock.callCount(), 0);
	});
});

describe('initAppEntraClient', () => {
	it('returns a client when the app registration is configured', () => {
		const logger = mockLogger();
		const client = initAppEntraClient({ clientId: 'client', clientSecret: 'secret', tenantId: 'tenant' }, logger);

		assert.ok(client instanceof AppEntraClient);
		assert.strictEqual(logger.warn.mock.callCount(), 0);
	});

	for (const missing of ['clientId', 'clientSecret', 'tenantId']) {
		it(`returns null and warns when ${missing} is not set`, () => {
			const logger = mockLogger();
			const config = { clientId: 'client', clientSecret: 'secret', tenantId: 'tenant', [missing]: '' };

			assert.strictEqual(initAppEntraClient(config, logger), null);
			assert.strictEqual(logger.warn.mock.callCount(), 1);
		});
	}
});
