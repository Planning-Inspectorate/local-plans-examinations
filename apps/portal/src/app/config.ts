import { loadEnvFile } from 'node:process';
import path from 'node:path';
import { fileURLToPath } from 'url';
import type { ConfigWithBlob } from '@pins/local-plans-lib/app/config-types.d.ts';

export type Config = ConfigWithBlob & {
	environment: string;
	auth: {
		otpBypassCode: string;
		rateLimitMax: number;
	};
	govNotify: {
		disabled: boolean;
		apiKey: string;
		localPlansTeamEmail: string;
		templateIds: {
			authCode: string;
			gw2Submission: string;
			gw2SubmissionCo: string;
		};
	};
	// Entra app registration used to look up back-office users, e.g. case officer emails (optional)
	entra: {
		clientId: string;
		clientSecret: string;
		tenantId: string;
	};
	// Microsoft Clarity tracking id (optional, set via CLARITY_ID)
	clarityId?: string;
	// Google Analytics measurement id (optional, set via GOOGLE_ANALYTICS_ID)
	googleAnalyticsId?: string;
	appName: 'portal';
};

// cache the config
let config: Config | undefined;

export function getAuthRateLimitMax(env = process.env): number {
	const defaultMax = env.NODE_ENV === 'production' ? 10 : 1000;
	if (env.ENVIRONMENT !== 'test' || !env.AUTH_RATE_LIMIT_MAX) return defaultMax;

	const max = Number(env.AUTH_RATE_LIMIT_MAX);
	if (!Number.isSafeInteger(max) || max < 1) {
		throw new Error('AUTH_RATE_LIMIT_MAX must be a positive integer');
	}
	return max;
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
		CACHE_CONTROL_MAX_AGE,
		GIT_SHA,
		LOG_LEVEL,
		PORT,
		MANAGED_REDIS_URL,
		NODE_ENV,
		SESSION_SECRET,
		SQL_CONNECTION_STRING,
		GOV_NOTIFY_DISABLED,
		GOV_NOTIFY_API_KEY,
		GOV_NOTIFY_AUTH_CODE_TEMPLATE_ID,
		GOV_NOTIFY_GW2_SUBMISSION_TEMPLATE_ID,
		GOV_NOTIFY_GW2_SUBMISSION_CO_TEMPLATE_ID,
		LOCAL_PLANS_TEAM_EMAIL,
		BLOB_STORE_CONTAINER,
		BLOB_STORE_CONNECTION_STRING,
		BLOB_STORE_ACCOUNT_URL,
		CLARITY_ID,
		GOOGLE_ANALYTICS_ID,
		ENVIRONMENT,
		ENTRA_CLIENT_ID,
		ENTRA_CLIENT_SECRET,
		ENTRA_TENANT_ID,
		OTP_BYPASS_CODE,
		ODW_SERVICE_BUS_NAME
	} = process.env;

	const buildConfig = loadBuildConfig();
	const blobStoreAccountUrl = BLOB_STORE_ACCOUNT_URL || undefined;
	const shouldUseDevelopmentStorage = !blobStoreAccountUrl && NODE_ENV !== 'production';

	if (!SESSION_SECRET) {
		throw new Error('SESSION_SECRET is required');
	}

	const notifyDisabled = GOV_NOTIFY_DISABLED === 'true';
	if (!notifyDisabled) {
		if (!GOV_NOTIFY_API_KEY) throw new Error('GOV_NOTIFY_API_KEY must be a non-empty string');
		if (!GOV_NOTIFY_AUTH_CODE_TEMPLATE_ID)
			throw new Error('GOV_NOTIFY_AUTH_CODE_TEMPLATE_ID must be a non-empty string');
		if (!GOV_NOTIFY_GW2_SUBMISSION_TEMPLATE_ID)
			throw new Error('GOV_NOTIFY_GW2_SUBMISSION_TEMPLATE_ID must be a non-empty string');
	}

	let httpPort = 8080;
	if (PORT) {
		const port = parseInt(PORT);
		if (isNaN(port)) {
			throw new Error('PORT must be an integer');
		}
		httpPort = port;
	}

	config = {
		// the cache control max age for static assets
		cacheControl: {
			maxAge: CACHE_CONTROL_MAX_AGE || '1d'
		},
		// the database connection string
		database: {
			connectionString: SQL_CONNECTION_STRING
		},
		environment: ENVIRONMENT || 'local',
		auth: {
			otpBypassCode: OTP_BYPASS_CODE || '',
			rateLimitMax: getAuthRateLimitMax()
		},
		// the git sha of the current build
		gitSha: GIT_SHA,
		// the log level to use
		logLevel: LOG_LEVEL || 'info',
		// the node environment to use
		NODE_ENV: NODE_ENV || 'development',
		// the HTTP port to listen on
		httpPort: httpPort,
		// the src directory
		srcDir: buildConfig.srcDir,
		// the session configuration
		session: {
			redisPrefix: 'portal:',
			redis: MANAGED_REDIS_URL,
			secret: SESSION_SECRET
		},
		// the static directory to serve assets from (images, css, etc..)
		staticDir: buildConfig.staticDir,
		// blob storage configuration for storing uploaded files
		blobStorage: {
			containerName: BLOB_STORE_CONTAINER || 'uploads',
			connectionString:
				BLOB_STORE_CONNECTION_STRING || (shouldUseDevelopmentStorage ? 'UseDevelopmentStorage=true' : undefined),
			accountUrl: blobStoreAccountUrl
		},
		// Gov Notify configuration for sending emails
		govNotify: {
			disabled: notifyDisabled,
			apiKey: GOV_NOTIFY_API_KEY || '',
			localPlansTeamEmail: LOCAL_PLANS_TEAM_EMAIL || '',
			templateIds: {
				authCode: GOV_NOTIFY_AUTH_CODE_TEMPLATE_ID || '',
				gw2Submission: GOV_NOTIFY_GW2_SUBMISSION_TEMPLATE_ID || '',
				gw2SubmissionCo: GOV_NOTIFY_GW2_SUBMISSION_CO_TEMPLATE_ID || ''
			}
		},
		// Entra app registration for Microsoft Graph lookups (optional)
		entra: {
			clientId: ENTRA_CLIENT_ID || '',
			clientSecret: ENTRA_CLIENT_SECRET || '',
			tenantId: ENTRA_TENANT_ID || ''
		},
		// Microsoft Clarity id for analytics tracking (optional)
		clarityId: CLARITY_ID || undefined,
		// Google Analytics measurement id for analytics tracking (optional)
		googleAnalyticsId: GOOGLE_ANALYTICS_ID || undefined,
		appName: 'portal',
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
