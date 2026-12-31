import { DOCUMENT_SET_ID } from '../seed/static-data/ids/document-set.ts';
import { GATEWAY_2_STATUS_ID } from '../seed/static-data/ids/index.ts';
import type { Gateway2Status } from '../seed/static-data/ids/index.ts';

export type Gateway2WorkshopStatusInput = {
	workshopDate: Date | null;
	workshopLocationType: string | null;
	workshopVenueName: string | null;
};

export type Gateway2StatusCalculationInput = {
	slaReceivedDate: Date | null | undefined;
	workshops: Gateway2WorkshopStatusInput[];
	documents: { documentSetId: string; isDeleted: boolean; isTemp: boolean }[];
	now?: Date;
};

/** Calculates the Gateway 2 status using the existing case-header precedence. */
export function calculateGateway2Status({
	slaReceivedDate,
	workshops,
	documents,
	now = new Date()
}: Gateway2StatusCalculationInput): Gateway2Status {
	const activeDocuments = documents.filter((document) => !document.isDeleted && !document.isTemp);
	const hasGateway2Report = activeDocuments.some((document) => document.documentSetId === DOCUMENT_SET_ID.G2_REPORT);
	const hasGateway2SubmissionDocuments = activeDocuments.some(
		(document) => document.documentSetId !== DOCUMENT_SET_ID.G2_REPORT
	);

	if (
		hasGateway2Report ||
		(workshops.length > 0 && workshops.every((workshop) => workshop.workshopDate && workshop.workshopDate < now))
	) {
		return GATEWAY_2_STATUS_ID.REPORT;
	}

	if (
		workshops.length > 0 &&
		workshops.every(
			(workshop) =>
				(workshop.workshopLocationType || workshop.workshopVenueName) &&
				workshop.workshopDate &&
				workshop.workshopDate > now
		)
	) {
		return GATEWAY_2_STATUS_ID.WORKSHOP_CONFIRMED;
	}

	if (hasGateway2SubmissionDocuments) {
		return GATEWAY_2_STATUS_ID.RECEIVED;
	}

	if (slaReceivedDate) {
		return GATEWAY_2_STATUS_ID.PENDING;
	}

	return GATEWAY_2_STATUS_ID.AWAITING_SLA;
}
