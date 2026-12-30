import { ClientSecretCredential } from '@azure/identity';
import type { TokenCredential } from '@azure/identity';
import type { Logger } from 'pino';

const GRAPH_BASE_URL = 'https://graph.microsoft.com/v1.0';
const GRAPH_SCOPE = 'https://graph.microsoft.com/.default';
const GRAPH_TIMEOUT_MS = 10_000;

export interface AppEntraConfig {
	clientId?: string;
	clientSecret?: string;
	tenantId?: string;
}

interface GraphUser {
	mail?: string | null;
	userPrincipalName?: string | null;
}

export class AppEntraClient {
	readonly #credential: TokenCredential;
	readonly #fetch: typeof fetch;

	constructor(credential: TokenCredential, fetchImpl: typeof fetch = fetch) {
		this.#credential = credential;
		this.#fetch = fetchImpl;
	}

	async getUserEmail(userId: string): Promise<string | undefined> {
		const token = await this.#credential.getToken(GRAPH_SCOPE);
		if (!token) throw new Error('could not get a Microsoft Graph access token');

		const url = `${GRAPH_BASE_URL}/users/${encodeURIComponent(userId)}?$select=mail,userPrincipalName`;
		const response = await this.#fetch(url, {
			headers: { Authorization: `Bearer ${token.token}` },
			signal: AbortSignal.timeout(GRAPH_TIMEOUT_MS)
		});
		if (response.status === 404) return undefined;
		if (!response.ok) throw new Error(`Microsoft Graph user lookup failed with status ${response.status}`);

		const user = (await response.json()) as GraphUser;
		return user.mail?.trim() || user.userPrincipalName?.trim() || undefined;
	}
}

export function initAppEntraClient(config: AppEntraConfig, logger: Logger): AppEntraClient | null {
	const { clientId, clientSecret, tenantId } = config;
	if (!clientId || !clientSecret || !tenantId) {
		logger.warn('Entra app registration not configured: case officer emails will not be sent');
		return null;
	}
	return new AppEntraClient(new ClientSecretCredential(tenantId, clientId, clientSecret));
}
