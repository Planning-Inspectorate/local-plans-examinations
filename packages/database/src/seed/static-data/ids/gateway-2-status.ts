export const GATEWAY_2_STATUS_ID = {
	AWAITING_SLA: 'awaiting-sla',
	PENDING: 'gw2-pending',
	RECEIVED: 'gw2-received',
	WORKSHOP_CONFIRMED: 'gw2-workshop-confirmed',
	REPORT: 'gw2-report'
} as const;

export type Gateway2Status = (typeof GATEWAY_2_STATUS_ID)[keyof typeof GATEWAY_2_STATUS_ID];
