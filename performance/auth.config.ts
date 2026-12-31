import { defineConfig } from 'cypress';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { settings } from './scripts/settings.ts';

const performance = settings();
const target = process.env.PERFORMANCE_AUTH_TARGET === 'portal' ? 'portal' : 'manage';
const sessions = new Set<string>();

export default defineConfig({
	reporter: 'spec',
	video: false,
	screenshotOnRunFailure: false,
	e2e: {
		baseUrl: target === 'portal' ? performance.portalUrl : performance.manageUrl,
		specPattern: target === 'portal' ? 'performance/prepare-portal-auth.cy.ts' : 'performance/prepare-auth.cy.ts',
		supportFile: 'cypress/support/commands.ts',
		env: {
			environmentSmoke: process.env.PERFORMANCE_LOCAL !== 'true',
			authUsername: process.env.CYPRESS_AUTH_USERNAME,
			authPassword: process.env.CYPRESS_AUTH_PASSWORD,
			portalEmail: performance.portalEmail,
			portalSmokeOtp: process.env.CYPRESS_PORTAL_SMOKE_OTP
		},
		setupNodeEvents(on, config) {
			const references = JSON.parse(readFileSync(join(performance.privateDir, 'references.json'), 'utf8'));
			config.env.manageReferences = references.manage;
			config.env.portalReferences = references.portal;
			on('task', {
				savePerformanceCookies({ index, cookies }: { index: number; cookies: Cypress.Cookie[] }) {
					const session = cookies.find(({ name }) => name === target);
					if (!session) throw new Error(`${target} session cookie missing`);
					if (sessions.has(session.value)) throw new Error('Performance users must have independent sessions');
					sessions.add(session.value);
					// JMeter cookie-file format
					const jar = cookies
						.map((cookie) =>
							[
								cookie.domain,
								cookie.hostOnly ? 'FALSE' : 'TRUE',
								cookie.path,
								String(cookie.secure).toUpperCase(),
								Math.floor(cookie.expiry || 0),
								cookie.name,
								cookie.value
							].join('\t')
						)
						.join('\n');
					writeFileSync(join(performance.privateDir, `${target}-${index + 1}.cookies`), jar + '\n', { mode: 0o600 });
					return null;
				}
			});
			return config;
		}
	}
});
