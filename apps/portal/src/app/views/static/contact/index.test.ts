// @ts-nocheck

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import express from 'express';
import { TestServer } from '@planning-inspectorate/core/testing';
import { configureNunjucks } from '../../../nunjucks.ts';
import { createContactRoutes } from './index.ts';
import type { TestContext } from 'node:test';

function createApp() {
	const app = express();

	const nunjucksEnv = configureNunjucks();
	nunjucksEnv.express(app);
	app.set('view engine', 'njk');

	app.use('/', createContactRoutes());
	return app;
}

async function createTestServer(ctx: TestContext): Promise<TestServer> {
	const server = new TestServer(createApp());
	await server.start();
	ctx.after(async () => await server.stop());
	return server;
}

describe('GET /contact', () => {
	it('returns 200 and renders page', async (ctx) => {
		const server = await createTestServer(ctx);
		const res = await server.get('/contact');
		assert.equal(res.status, 200);
		const html = await res.text();
		assert.ok(html.includes('Contact us'));
		assert.ok(html.includes('Phone: 0303 444 5000'));
		assert.ok(html.includes('Monday to Friday, 9am to 4pm (except public holidays)'));
		assert.ok(html.includes('Find out about call charges'));
	});
});
