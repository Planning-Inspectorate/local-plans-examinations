import { defineConfig } from 'cypress';
import cypressSplit from 'cypress-split';
import fixCypressOn from 'cypress-on-fix';
import { loadEnvFile } from 'node:process';
import { plugin as cypressGrepPlugin } from '@cypress/grep/plugin';
import { exec } from 'node:child_process';
import { waitForNotifyEmailByReference, waitForNotifyEmailsByReference } from './cypress/tasks/notify.ts';
import { seedCy } from './packages/database/src/seed/seed-cy.ts';
import { seedPortalCases } from './packages/database/src/seed/seed-otp.ts';
import { seedGateway3DeclarationDocuments } from './packages/database/src/seed/seed-gateway-3-declaration.ts';
import { seedExaminationDeclarationDocuments } from './packages/database/src/seed/seed-examination-declaration.ts';
import { seedGateway3Submitted } from './packages/database/src/seed/seed-gateway-3-submitted.ts';
import { seedUpdateGateway2Workshop } from './packages/database/src/seed/seed-update-gateway-2-workshop.ts';
import { seedExaminationReadyToStart } from './packages/database/src/seed/seed-examination-ready-to-start.ts';
import { seedGateway3TriggerResubmission } from './packages/database/src/seed/seed-gateway-3-trigger-resubmission.ts';
import { existsSync, rmSync, mkdirSync } from 'fs';
import { setDocumentVirusCheckStatus } from './packages/database/src/seed/set-virus-check-status.ts';
import {
	clearExaminationReportFiles,
	seedExaminationReport,
	seedExaminationReportIssuedDocuments,
	seedExaminationSubmissionDocuments
} from './cypress/tasks/examination.ts';
import { seedGateway2SubmittedDocuments } from './cypress/tasks/gateway-2.ts';
import { seedGateway3SubmissionDocuments } from './cypress/tasks/gateway-3.ts';
import { seedExaminationInExamination } from './packages/database/src/seed/seed-examination-in-examination.ts';
import { seedExaminationReportIssued } from './packages/database/src/seed/seed-examination-report-issued.ts';
import { seedPaginationCases, clearPaginationCases } from './packages/database/src/seed/seed-pagination.ts';

// prettier-ignore
try { loadEnvFile(); } catch {/* ignore errors*/}

const target = process.env.TEST_TARGET || 'portal';
const baseUrls: Record<string, string> = {
	'cross-service': process.env.MANAGE_BASE_URL || 'http://localhost:8090',
	'full-journey': process.env.MANAGE_BASE_URL || 'http://localhost:8090',
	manage: process.env.MANAGE_BASE_URL || 'http://localhost:8090',
	portal: process.env.PORTAL_BASE_URL || 'http://localhost:8080'
};
const specPatterns: Record<string, string> = {
	'cross-service': 'cypress/e2e/cross-service/**/*',
	'full-journey': 'cypress/e2e/full-journey/**/*',
	manage: 'cypress/e2e/manage/**/*',
	portal: 'cypress/e2e/portal/**/*'
};

const baseUrl = baseUrls[target];
const specPattern = specPatterns[target];
const environmentSmoke = process.env.ENVIRONMENT_SMOKE === 'true';

if (!baseUrl || !specPattern) {
	throw new Error(`Unsupported TEST_TARGET "${target}". Expected one of: ${Object.keys(baseUrls).join(', ')}`);
}

const runCommand = (command: string, env: NodeJS.ProcessEnv = {}): Promise<string> =>
	new Promise((resolve, reject) => {
		exec(command, { cwd: process.cwd(), env: { ...process.env, ...env } }, (err, stdout, stderr) => {
			if (err) {
				console.error(stderr || err);
				reject(err);
				return;
			}
			resolve(stdout);
		});
	});

const validateCaseReference = (reference: unknown) => {
	if (typeof reference !== 'string' || !/^PLAN-\d+$/.test(reference)) {
		throw new Error('Expected a case reference like PLAN-123456');
	}

	return reference;
};

export default defineConfig({
	reporter: 'cypress-mochawesome-reporter',
	reporterOptions: {
		reportDir: 'cypress/reports',
		charts: true,
		reportPageTitle: 'Cypress Test Report',
		embeddedScreenshots: true,
		inlineAssets: true
	},

	e2e: {
		baseUrl,
		env: {
			authPassword: process.env.CYPRESS_AUTH_PASSWORD,
			authUserId: process.env.CYPRESS_AUTH_USER_ID,
			authUsername: process.env.CYPRESS_AUTH_USERNAME,
			environmentSmoke,
			manageBaseUrl: baseUrls.manage,
			notifySmokeEmail: process.env.CYPRESS_NOTIFY_SMOKE_EMAIL,
			portalBaseUrl: baseUrls.portal,
			portalSmokeOtp: process.env.CYPRESS_PORTAL_SMOKE_OTP
		},
		specPattern,
		screenshotsFolder: 'cypress/reports/screenshots',
		async setupNodeEvents(cypressOn, config) {
			// The reporter and splitter both need their after:run hooks.
			const on = process.env.SPLIT ? fixCypressOn(cypressOn) : cypressOn;
			const mochawesome = (await import('cypress-mochawesome-reporter/plugin')) as {
				default: (on: Cypress.PluginEvents) => void;
			};
			mochawesome.default(on);
			cypressGrepPlugin(config);
			if (process.env.SPLIT) cypressSplit(on, config);

			on('task', {
				log: (message: string) => {
					console.log(message);
					return null;
				},
				table: (message: unknown) => {
					console.table(message);
					return null;
				},
				seedDb: seedCy,
				seedExaminationReport,
				seedExaminationReportIssuedDocuments,
				seedExaminationSubmissionDocuments,
				clearExaminationReportFiles,
				setDocumentVirusCheckStatus,
				seedGateway2SubmittedDocuments,
				seedGateway3DeclarationDocuments,
				seedPaginationCases,
				clearPaginationCases,
				seedGateway3SubmissionDocuments,
				seedGateway3Submitted,
				seedExaminationReadyToStart,
				seedExaminationDeclarationDocuments,
				seedExaminationInExamination,
				seedExaminationReportIssued,
				seedGateway3TriggerResubmission,
				seedUpdateGateway2Workshop: async ({ reference, workshopData }: { reference: string; workshopData: any }) => {
					return seedUpdateGateway2Workshop({ reference, workshopData });
				},
				seedStaticData: async () => {
					await runCommand('node packages/database/src/seed/seed-prod.ts');
					return null;
				},
				seedCase: async (options?: { singleLpa?: boolean; contactEmail?: string }) => {
					await seedPortalCases({ caseOnly: true, ...options });
					return null;
				},
				seedAssignedToMeCase: async () => {
					const stdout = await runCommand('node packages/database/src/seed/seed-assigned-to-me.ts');
					const jsonLine = stdout.split('\n').find((line) => line.trim().startsWith('{'));
					if (!jsonLine) {
						throw new Error('Assigned to me seed script did not return a result');
					}
					return JSON.parse(jsonLine);
				},
				seedGateway3Resubmission: async () => {
					await runCommand('node packages/database/src/seed/seed-gw3-resubmission-dev.ts');
					return null;
				},
				seedPortalSmokeCase: async (options?: { email?: string; stage?: 'in-examination' }) => {
					const stdout = await runCommand('node packages/database/src/seed/seed-portal-smoke.ts', {
						...(options?.email && { CYPRESS_PORTAL_SMOKE_EMAIL: options.email }),
						...(options?.stage && { CYPRESS_SMOKE_STAGE: options.stage })
					});
					const jsonLine = stdout.split('\n').find((line) => line.trim().startsWith('{'));
					if (!jsonLine) {
						throw new Error('Portal smoke seed script did not return a result');
					}
					return JSON.parse(jsonLine);
				},
				softDeleteCaseByReference: async (reference: string) => {
					const caseReference = validateCaseReference(reference);
					await runCommand('node packages/database/src/seed/soft-delete-case.ts', {
						SOFT_DELETE_CASE_REFERENCE: caseReference
					});
					return null;
				},
				waitForNotifyEmailByReference,
				waitForNotifyEmailsByReference,
				clearDb: async () => {
					if (environmentSmoke) {
						return null;
					}

					await runCommand('node packages/database/src/seed/clear-db.ts');
					return null;
				},
				clearDownloads: () => {
					const downloadsFolderPath = config.downloadsFolder;
					if (existsSync(downloadsFolderPath)) {
						rmSync(downloadsFolderPath, { recursive: true, force: true });
					}
					mkdirSync(downloadsFolderPath, { recursive: true });
					return null;
				}
			});

			return config;
		}
	},

	expose: {
		grepFilterSpecs: false,
		grepOmitFiltered: true
	}
});
