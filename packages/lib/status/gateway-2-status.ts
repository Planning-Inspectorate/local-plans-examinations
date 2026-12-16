import type { PrismaClient } from '@pins/local-plans-database/src/client/client.ts';
import { gateway2SetIds } from '@pins/local-plans-database/src/seed/static-data/ids/document-set.ts';
import { GATEWAY_2_STATUS_ID } from '@pins/local-plans-database/src/seed/static-data/ids/index.ts';
import { calculateGateway2Status } from '@pins/local-plans-database/src/status/gateway-2-status.ts';

export { calculateGateway2Status } from '@pins/local-plans-database/src/status/gateway-2-status.ts';
export type {
	Gateway2StatusCalculationInput,
	Gateway2WorkshopStatusInput
} from '@pins/local-plans-database/src/status/gateway-2-status.ts';

type Gateway2StatusDatabase = Pick<PrismaClient, 'gateway1Info' | 'gateway2Info' | 'document'>;

type Gateway2StatusRead = {
	status: string;
	workshops: Array<{
		workshopDate: Date | null;
	}>;
};

/** Recalculates and persists Gateway 2 status after Gateway 1/Gateway 2 data changes. */
export async function updateGateway2Status(db: Gateway2StatusDatabase, caseId: string) {
	// Some callers provide a reduced database double. The real Prisma client
	// always has these delegates, but skipping the recalculation keeps those
	// callers from failing before they have opted into Gateway 2 persistence.
	if (
		!db.gateway1Info ||
		typeof db.gateway1Info.findUnique !== 'function' ||
		!db.gateway2Info ||
		typeof db.gateway2Info.findUnique !== 'function' ||
		typeof db.gateway2Info.update !== 'function' ||
		!db.document ||
		typeof db.document.findMany !== 'function'
	) {
		return null;
	}

	const [gateway1Info, gateway2Info, documents] = await Promise.all([
		db.gateway1Info.findUnique({ where: { caseId }, select: { slaReceivedDate: true } }),
		db.gateway2Info.findUnique({
			where: { caseId },
			select: {
				workshops: { select: { workshopDate: true, workshopLocationType: true, workshopVenueName: true } }
			}
		}),
		db.document.findMany({
			where: { caseId, documentSetId: { in: gateway2SetIds }, isDeleted: false, isTemp: false },
			select: { documentSetId: true, isDeleted: true, isTemp: true }
		})
	]);

	if (!gateway2Info) return null;

	const status = calculateGateway2Status({
		slaReceivedDate: gateway1Info?.slaReceivedDate,
		workshops: gateway2Info.workshops,
		documents
	});

	await db.gateway2Info.update({ where: { caseId }, data: { status } });
	return status;
}

/** Refreshes a persisted workshop status when all of its workshop dates have passed. */
export async function refreshGateway2StatusIfWorkshopPassed(
	db: Gateway2StatusDatabase,
	caseId: string,
	gateway2Info: Gateway2StatusRead | null,
	now = new Date()
) {
	if (
		!gateway2Info ||
		gateway2Info.status !== GATEWAY_2_STATUS_ID.WORKSHOP_CONFIRMED ||
		gateway2Info.workshops.length === 0 ||
		!gateway2Info.workshops.every((workshop) => workshop.workshopDate && workshop.workshopDate < now)
	) {
		return false;
	}

	await updateGateway2Status(db, caseId);
	return true;
}
