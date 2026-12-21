import { GATEWAY_2_STATUS_ID } from './ids/index.ts';

export const GATEWAY_2_STATUSES = [
	{ id: GATEWAY_2_STATUS_ID.AWAITING_SLA, displayName: 'Awaiting SLA', displayOrder: 1 },
	{ id: GATEWAY_2_STATUS_ID.PENDING, displayName: 'GW2 pending', displayOrder: 2 },
	{ id: GATEWAY_2_STATUS_ID.RECEIVED, displayName: 'GW2 received', displayOrder: 3 },
	{ id: GATEWAY_2_STATUS_ID.WORKSHOP_CONFIRMED, displayName: 'GW2 workshop confirmed', displayOrder: 4 },
	{ id: GATEWAY_2_STATUS_ID.REPORT, displayName: 'GW2 report', displayOrder: 5 }
];
