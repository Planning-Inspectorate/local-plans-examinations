export interface GovNotifyOptions<P extends object = object> {
	personalisation: P;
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
	securityCode: string;
	codeExpiry: string;
	contactInfo: string;
	planRef: string;
}

export type NotifyEmail = {
	id: string;
	reference?: string;
	status?: string;
	template?: {
		id?: string;
	};
};
