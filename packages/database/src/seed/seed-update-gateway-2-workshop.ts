import { newDatabaseClient } from '../index.ts';
import { loadConfig } from '../configuration/config.ts';
import { calculateGateway2Status } from '../status/gateway-2-status.ts';
import { gateway2SetIds } from './static-data/ids/document-set.ts';

export async function seedUpdateGateway2Workshop({
	reference,
	workshopData
}: {
	reference: string;
	workshopData: any;
}) {
	const config = loadConfig();
	const dbClient = newDatabaseClient(config.db);

	try {
		const existingCase = await dbClient.case.findUniqueOrThrow({
			where: { reference },
			select: {
				id: true,
				gateway1Info: { select: { slaReceivedDate: true } },
				documents: {
					where: { documentSetId: { in: gateway2SetIds }, isDeleted: false, isTemp: false },
					select: { documentSetId: true, isDeleted: true, isTemp: true }
				}
			}
		});
		const status = calculateGateway2Status({
			slaReceivedDate: existingCase.gateway1Info?.slaReceivedDate,
			workshops: [
				{
					workshopDate: workshopData.workshopDate ? new Date(workshopData.workshopDate) : null,
					workshopLocationType: workshopData.workshopLocationType ?? null,
					workshopVenueName: workshopData.workshopVenueName ?? null
				}
			],
			documents: existingCase.documents
		});

		const updateCase = await dbClient.case.update({
			where: { reference },
			data: {
				gateway2Info: {
					update: {
						status,
						workshops: {
							deleteMany: {},
							create: {
								createdDate: new Date(),
								...workshopData
							}
						}
					}
				}
			}
		});
		return updateCase;
	} catch (error) {
		console.error('Error updating Gateway 2 workshop data:', error);
		throw error;
	} finally {
		await dbClient.$disconnect();
	}
}
