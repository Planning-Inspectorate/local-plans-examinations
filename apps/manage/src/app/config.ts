import { loadEnvFile } from 'node:process';
import path from 'node:path';
import { fileURLToPath } from 'url';
import type { ConfigWithBlob } from '@pins/local-plans-lib/app/config-types.d.ts';

export interface Config extends ConfigWithBlob {
	appHostname: string;
	auth: {
		authority: string;
		clientId: string;
		clientSecret: string;
		disabled: boolean;
		groups: {
			// group ID for accessing the application
			applicationAccess: string;
		};
		redirectUri: string;
		signoutUrl: string;
		rateLimit: {
			windowMs: number;
			max: number;
			message: string;
			standardHeaders: boolean;
			legacyHeaders: boolean;
		};
	};
	entra: {
		cacheTtl: number;
		groupIds: {
			caseOfficers: string;
			inspectors: string;
		};
	};
	govNotify: {
		disabled: boolean;
		apiKey: string;
		webHookToken: string;
		templateIds: {
			authCode?: string;
			gw2Submission?: string;
			gw2SubmissionCo?: string;
			createCase?: string;
			gw2AssessorUpdatedAssessor?: string;
			gw2AssessorUpdatedLpa?: string;
			gw2WorkshopInspector?: string;
			gw2WorkshopLpa?: string;
			gw2WorkshopAgenda?: string;
			gw2ReportUploaded?: string;
			gw3AssessorUpdatedAssessor?: string;
			gw3AssessorUpdatedLpa?: string;
			gw3Pass?: string;
			gw3ResubmissionRequired?: string;
			appointedInspector?: string;
			appointedInspectorLpa?: string;
			examinationOutcomeSound?: string;
			examinationOutcomeUnsound?: string;
		};
		localPlansTeamEmail: string;
	};
	appName: 'manage';
	notifyCallbackEnabled: boolean;
	clarityId?: string;
	environment: string;
	googleAnalyticsId?: string;
}

export type ENVIRONMENT_NAMES = Readonly<{ PROD: string; DEV: string; TEST: string; TRAINING: string }>;

/**
 * The environment names
 */
export const ENVIRONMENT_NAME: ENVIRONMENT_NAMES = Object.freeze({
	DEV: 'dev',
	TEST: 'test',
	TRAINING: 'training',
	PROD: 'prod'
});

export function getAuthRateLimitMax(env = process.env): number {
	const defaultMax = env.NODE_ENV === 'production' ? 600 : 1000;
	if (env.ENVIRONMENT !== ENVIRONMENT_NAME.TEST || !env.AUTH_RATE_LIMIT_MAX) return defaultMax;

	const max = Number(env.AUTH_RATE_LIMIT_MAX);
	if (!Number.isSafeInteger(max) || max < 1) {
		throw new Error('AUTH_RATE_LIMIT_MAX must be a positive integer');
	}
	return max;
}

// cache the config
let config: Config | undefined;

export type GovNotifyConfig = Config['govNotify'];
export type GovTemplateIdsKeys = keyof NonNullable<GovNotifyConfig>['templateIds'];

let govNotifyConfig: GovNotifyConfig | undefined;

export function loadGovNotifyConfig(): GovNotifyConfig {
	if (govNotifyConfig) return govNotifyConfig;

	try {
		loadConfig();
	} catch {
		/*ignore errors */
	}

	const {
		GOV_NOTIFY_DISABLED,
		GOV_NOTIFY_API_KEY,
		GOV_NOTIFY_WEBHOOK_TOKEN,
		GOV_NOTIFY_AUTH_CODE_TEMPLATE_ID,
		GOV_NOTIFY_GW2_SUBMISSION_TEMPLATE_ID,
		GOV_NOTIFY_GW2_SUBMISSION_CO_ID,
		GOV_NOTIFY_CREATE_CASE_TEMPLATE_ID,
		GOV_NOTIFY_GW2_ASSESSOR_UPDATED_ASSESSOR_TEMPLATE_ID,
		GOV_NOTIFY_GW2_ASSESSOR_UPDATED_LPA_TEMPLATE_ID,
		GOV_NOTIFY_GW2_WORKSHOP_INSPECTOR_TEMPLATE_ID,
		GOV_NOTIFY_GW2_WORKSHOP_LPA_TEMPLATE_ID,
		GOV_NOTIFY_GW2_WORKSHOP_AGENDA_TEMPLATE_ID,
		GOV_NOTIFY_GW2_REPORT_UPLOADED_TEMPLATE_ID,
		GOV_NOTIFY_GW3_ASSESSOR_UPDATED_ASSESSOR_TEMPLATE_ID,
		GOV_NOTIFY_GW3_ASSESSOR_UPDATED_LPA_TEMPLATE_ID,
		GOV_NOTIFY_GW3_PASS_TEMPLATE_ID,
		GOV_NOTIFY_GW3_RESUBMISSION_REQUIRED_TEMPLATE_ID,
		GOV_NOTIFY_APPOINTED_INSPECTOR_TEMPLATE_ID,
		GOV_NOTIFY_APPOINTED_INSPECTOR_LPA_TEMPLATE_ID,
		GOV_NOTIFY_EXAMINATION_OUTCOME_SOUND_TEMPLATE_ID,
		GOV_NOTIFY_EXAMINATION_OUTCOME_UNSOUND_TEMPLATE_ID,
		LOCAL_PLANS_TEAM_EMAIL
	} = process.env;

	const disabled = GOV_NOTIFY_DISABLED === 'true';
	if (!disabled) {
		for (const [k, v] of Object.entries({ GOV_NOTIFY_API_KEY, GOV_NOTIFY_WEBHOOK_TOKEN })) {
			if (!v) throw new Error(`${k} must be a non-empty string`);
		}
	}

	govNotifyConfig = {
		disabled: GOV_NOTIFY_DISABLED === 'true',
		apiKey: GOV_NOTIFY_API_KEY || '',
		webHookToken: GOV_NOTIFY_WEBHOOK_TOKEN || '',
		templateIds: {
			authCode: GOV_NOTIFY_AUTH_CODE_TEMPLATE_ID || '',
			gw2Submission: GOV_NOTIFY_GW2_SUBMISSION_TEMPLATE_ID || '',
			gw2SubmissionCo: GOV_NOTIFY_GW2_SUBMISSION_CO_ID || '',
			createCase: GOV_NOTIFY_CREATE_CASE_TEMPLATE_ID || '',
			gw2AssessorUpdatedAssessor: GOV_NOTIFY_GW2_ASSESSOR_UPDATED_ASSESSOR_TEMPLATE_ID || '',
			gw2AssessorUpdatedLpa: GOV_NOTIFY_GW2_ASSESSOR_UPDATED_LPA_TEMPLATE_ID || '',
			gw2WorkshopInspector: GOV_NOTIFY_GW2_WORKSHOP_INSPECTOR_TEMPLATE_ID || '',
			gw2WorkshopLpa: GOV_NOTIFY_GW2_WORKSHOP_LPA_TEMPLATE_ID || '',
			gw2WorkshopAgenda: GOV_NOTIFY_GW2_WORKSHOP_AGENDA_TEMPLATE_ID || '',
			gw2ReportUploaded: GOV_NOTIFY_GW2_REPORT_UPLOADED_TEMPLATE_ID || '',
			gw3AssessorUpdatedAssessor: GOV_NOTIFY_GW3_ASSESSOR_UPDATED_ASSESSOR_TEMPLATE_ID || '',
			gw3AssessorUpdatedLpa: GOV_NOTIFY_GW3_ASSESSOR_UPDATED_LPA_TEMPLATE_ID || '',
			gw3Pass: GOV_NOTIFY_GW3_PASS_TEMPLATE_ID || '',
			gw3ResubmissionRequired: GOV_NOTIFY_GW3_RESUBMISSION_REQUIRED_TEMPLATE_ID || '',
			appointedInspector: GOV_NOTIFY_APPOINTED_INSPECTOR_TEMPLATE_ID || '',
			appointedInspectorLpa: GOV_NOTIFY_APPOINTED_INSPECTOR_LPA_TEMPLATE_ID || '',
			examinationOutcomeSound: GOV_NOTIFY_EXAMINATION_OUTCOME_SOUND_TEMPLATE_ID || '',
			examinationOutcomeUnsound: GOV_NOTIFY_EXAMINATION_OUTCOME_UNSOUND_TEMPLATE_ID || ''
		},
		localPlansTeamEmail: LOCAL_PLANS_TEAM_EMAIL || ''
	};

	return govNotifyConfig;
}

/**
 * Load configuration from the environment
 */
export function loadConfig(): Config {
	if (config) {
		return config;
	}
	// load configuration from .env file into process.env
	// prettier-ignore
	try { loadEnvFile(); } catch {/* ignore errors*/}

	// get values from the environment
	const {
		APP_HOSTNAME,
		AUTH_CLIENT_ID,
		AUTH_CLIENT_SECRET,
		AUTH_DISABLED,
		AUTH_GROUP_APPLICATION_ACCESS,
		AUTH_TENANT_ID,
		CACHE_CONTROL_MAX_AGE,
		ENTRA_GROUP_CACHE_TTL,
		ENTRA_GROUP_ID_CASE_OFFICERS,
		ENTRA_GROUP_ID_INSPECTORS,
		GIT_SHA,
		LOG_LEVEL,
		PORT,
		MANAGED_REDIS_URL,
		NODE_ENV,
		SESSION_SECRET,
		SQL_CONNECTION_STRING,
		GOV_NOTIFY_DISABLED,
		GOV_NOTIFY_API_KEY,
		GOV_NOTIFY_WEBHOOK_TOKEN,
		GOV_NOTIFY_AUTH_CODE_TEMPLATE_ID,
		GOV_NOTIFY_GW2_SUBMISSION_TEMPLATE_ID,
		GOV_NOTIFY_GW2_SUBMISSION_CO_ID,
		GOV_NOTIFY_CREATE_CASE_TEMPLATE_ID,
		GOV_NOTIFY_GW2_ASSESSOR_UPDATED_ASSESSOR_TEMPLATE_ID,
		GOV_NOTIFY_GW2_ASSESSOR_UPDATED_LPA_TEMPLATE_ID,
		GOV_NOTIFY_GW2_WORKSHOP_INSPECTOR_TEMPLATE_ID,
		GOV_NOTIFY_GW2_WORKSHOP_LPA_TEMPLATE_ID,
		GOV_NOTIFY_GW2_WORKSHOP_AGENDA_TEMPLATE_ID,
		GOV_NOTIFY_GW2_REPORT_UPLOADED_TEMPLATE_ID,
		GOV_NOTIFY_GW3_ASSESSOR_UPDATED_ASSESSOR_TEMPLATE_ID,
		GOV_NOTIFY_GW3_ASSESSOR_UPDATED_LPA_TEMPLATE_ID,
		GOV_NOTIFY_GW3_PASS_TEMPLATE_ID,
		GOV_NOTIFY_GW3_RESUBMISSION_REQUIRED_TEMPLATE_ID,
		FEATURE_FLAG_NOTIFY_CALLBACK_ENABLED,
		BLOB_STORE_CONTAINER,
		BLOB_STORE_CONNECTION_STRING,
		BLOB_STORE_ACCOUNT_URL,
		LOCAL_PLANS_TEAM_EMAIL,
		GOV_NOTIFY_APPOINTED_INSPECTOR_TEMPLATE_ID,
		GOV_NOTIFY_APPOINTED_INSPECTOR_LPA_TEMPLATE_ID,
		GOV_NOTIFY_EXAMINATION_OUTCOME_SOUND_TEMPLATE_ID,
		GOV_NOTIFY_EXAMINATION_OUTCOME_UNSOUND_TEMPLATE_ID,
		CLARITY_ID,
		ENVIRONMENT,
		GOOGLE_ANALYTICS_ID,
		ODW_SERVICE_BUS_NAME
	} = process.env;

	const buildConfig = loadBuildConfig();
	const blobStoreAccountUrl = BLOB_STORE_ACCOUNT_URL || undefined;
	const shouldUseDevelopmentStorage = !blobStoreAccountUrl && NODE_ENV !== 'production';

	if (!SESSION_SECRET) {
		throw new Error('SESSION_SECRET is required');
	}

	let httpPort = 8090;
	if (PORT) {
		// PORT is set by App Service
		const port = parseInt(PORT);
		if (isNaN(port)) {
			throw new Error('PORT must be an integer');
		}
		httpPort = port;
	}

	const isProduction = NODE_ENV === 'production';

	const authDisabled = AUTH_DISABLED === 'true' && !isProduction;
	if (!authDisabled) {
		const props = {
			AUTH_CLIENT_ID,
			AUTH_CLIENT_SECRET,
			AUTH_GROUP_APPLICATION_ACCESS,
			AUTH_TENANT_ID,
			ENTRA_GROUP_ID_CASE_OFFICERS,
			ENTRA_GROUP_ID_INSPECTORS
		};
		for (const [k, v] of Object.entries(props)) {
			if (v === undefined || v === '') {
				throw new Error(k + ' must be a non-empty string');
			}
		}
	}

	const notifyDisabled = GOV_NOTIFY_DISABLED === 'true';
	if (!notifyDisabled) {
		for (const [k, v] of Object.entries({
			GOV_NOTIFY_API_KEY,
			GOV_NOTIFY_WEBHOOK_TOKEN
		})) {
			if (!v) throw new Error(`${k} must be a non-empty string`);
		}
	}

	const protocol = APP_HOSTNAME?.startsWith('localhost') ? 'http://' : 'https://';

	config = {
		appHostname: APP_HOSTNAME || '',
		auth: {
			authority: `https://login.microsoftonline.com/${AUTH_TENANT_ID}`,
			clientId: AUTH_CLIENT_ID || '',
			clientSecret: AUTH_CLIENT_SECRET || '',
			disabled: authDisabled,
			groups: {
				applicationAccess: AUTH_GROUP_APPLICATION_ACCESS || ''
			},
			redirectUri: `${protocol}${APP_HOSTNAME}/auth/redirect`,
			signoutUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/logout',
			rateLimit: {
				windowMs: 15 * 60 * 1000,
				max: getAuthRateLimitMax(),
				message: 'Too many requests, please try again later',
				standardHeaders: true,
				legacyHeaders: false
			}
		},
		entra: {
			cacheTtl: parseInt(ENTRA_GROUP_CACHE_TTL || '15', 10),
			groupIds: {
				caseOfficers: ENTRA_GROUP_ID_CASE_OFFICERS || '',
				inspectors: ENTRA_GROUP_ID_INSPECTORS || ''
			}
		},
		cacheControl: {
			maxAge: CACHE_CONTROL_MAX_AGE || '1d'
		},
		database: {
			connectionString: SQL_CONNECTION_STRING
		},
		gitSha: GIT_SHA,
		// the log level to use
		logLevel: LOG_LEVEL || 'info',
		NODE_ENV: NODE_ENV || 'development',
		// the HTTP port to listen on
		httpPort: httpPort,
		// the src directory
		srcDir: buildConfig.srcDir,
		session: {
			redisPrefix: 'manage:',
			redis: MANAGED_REDIS_URL,
			secret: SESSION_SECRET
		},
		// the static directory to serve assets from (images, css, etc..)
		staticDir: buildConfig.staticDir,
		blobStorage: {
			containerName: BLOB_STORE_CONTAINER || 'uploads',
			connectionString:
				BLOB_STORE_CONNECTION_STRING || (shouldUseDevelopmentStorage ? 'UseDevelopmentStorage=true' : undefined),
			accountUrl: blobStoreAccountUrl
		},
		govNotify: {
			disabled: notifyDisabled,
			apiKey: GOV_NOTIFY_API_KEY || '',
			webHookToken: GOV_NOTIFY_WEBHOOK_TOKEN || '',
			templateIds: {
				authCode: GOV_NOTIFY_AUTH_CODE_TEMPLATE_ID || '',
				gw2Submission: GOV_NOTIFY_GW2_SUBMISSION_TEMPLATE_ID || '',
				gw2SubmissionCo: GOV_NOTIFY_GW2_SUBMISSION_CO_ID || '',
				createCase: GOV_NOTIFY_CREATE_CASE_TEMPLATE_ID || '',
				gw2AssessorUpdatedAssessor: GOV_NOTIFY_GW2_ASSESSOR_UPDATED_ASSESSOR_TEMPLATE_ID || '',
				gw2AssessorUpdatedLpa: GOV_NOTIFY_GW2_ASSESSOR_UPDATED_LPA_TEMPLATE_ID || '',
				gw2WorkshopInspector: GOV_NOTIFY_GW2_WORKSHOP_INSPECTOR_TEMPLATE_ID || '',
				gw2WorkshopLpa: GOV_NOTIFY_GW2_WORKSHOP_LPA_TEMPLATE_ID || '',
				gw2WorkshopAgenda: GOV_NOTIFY_GW2_WORKSHOP_AGENDA_TEMPLATE_ID || '',
				gw2ReportUploaded: GOV_NOTIFY_GW2_REPORT_UPLOADED_TEMPLATE_ID || '',
				gw3AssessorUpdatedAssessor: GOV_NOTIFY_GW3_ASSESSOR_UPDATED_ASSESSOR_TEMPLATE_ID || '',
				gw3AssessorUpdatedLpa: GOV_NOTIFY_GW3_ASSESSOR_UPDATED_LPA_TEMPLATE_ID || '',
				gw3Pass: GOV_NOTIFY_GW3_PASS_TEMPLATE_ID || '',
				gw3ResubmissionRequired: GOV_NOTIFY_GW3_RESUBMISSION_REQUIRED_TEMPLATE_ID || '',
				appointedInspector: GOV_NOTIFY_APPOINTED_INSPECTOR_TEMPLATE_ID || '',
				appointedInspectorLpa: GOV_NOTIFY_APPOINTED_INSPECTOR_LPA_TEMPLATE_ID || '',
				examinationOutcomeSound: GOV_NOTIFY_EXAMINATION_OUTCOME_SOUND_TEMPLATE_ID || '',
				examinationOutcomeUnsound: GOV_NOTIFY_EXAMINATION_OUTCOME_UNSOUND_TEMPLATE_ID || ''
			},
			localPlansTeamEmail: LOCAL_PLANS_TEAM_EMAIL || ''
		},
		appName: 'manage',
		notifyCallbackEnabled: FEATURE_FLAG_NOTIFY_CALLBACK_ENABLED === 'true',
		clarityId: CLARITY_ID || undefined,
		environment: ENVIRONMENT || 'local',
		googleAnalyticsId: GOOGLE_ANALYTICS_ID || undefined,
		odw: {
			odwServiceBusName: ODW_SERVICE_BUS_NAME
		}
	};

	return config;
}

export interface BuildConfig {
	srcDir: string;
	staticDir: string;
}

/**
 * Config required for the build script
 */
export function loadBuildConfig(): BuildConfig {
	// get the file path for the directory this file is in
	const dirname = path.dirname(fileURLToPath(import.meta.url));
	// get the file path for the src directory
	const srcDir = path.join(dirname, '..');
	// get the file path for the .static directory
	const staticDir = path.join(srcDir, '.static');

	return {
		srcDir,
		staticDir
	};
}

/**
 * Load the environment the application is running in. The value should be
 * one of the ENVIRONMENT_NAME values defined at the top of the file, and matches
 * the environment variable in the infrastructure code.
 */
export function loadEnvironmentConfig(): string {
	// load configuration from .env file into process.env
	// prettier-ignore
	try { loadEnvFile(); } catch {/* ignore errors*/}

	// get values from the environment
	const { ENVIRONMENT } = process.env;

	if (!ENVIRONMENT) {
		throw new Error('ENVIRONMENT is required');
	}

	if (!Object.values(ENVIRONMENT_NAME).includes(ENVIRONMENT)) {
		throw new Error(`ENVIRONMENT must be one of: ${Object.values(ENVIRONMENT_NAME)}`);
	}

	return ENVIRONMENT;
}

export function resetGovNotifyConfig(): void {
	govNotifyConfig = undefined;
}
