export interface GovNotifyOptions {
	personalisation: Record<string, string>;
	reference?: string;
}

export interface TemplateIds {
	authCode: string;
}

export interface NotifyConfig {
	disabled: boolean;
	apiKey: string;
	webHookToken?: string;
	templateIds: Partial<TemplateIds>;
}

export interface AuthCodePersonalisation {
	security_code: string;
	code_expiry: string;
	contact_info: string;
	plan_ref: string;
}

export type NotifyEmail = {
	id: string;
	reference?: string;
	status?: string;
	template?: {
		id?: string;
	};
};
