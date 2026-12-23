import path from 'path';
import { loadEnvFile } from 'node:process';
import { newDatabaseClient } from '../index.ts';
import { loadConfig } from '../configuration/config.ts';
import { seedStaticData } from './data-static.ts';
import { DSA_CHECKED_ID, PLAN_TYPE_ID } from './static-data/ids/index.ts';
import { assertEnvironmentSmokeDatabase } from './environment-smoke-safety.ts';
import { calculateGateway2Status } from '../status/gateway-2-status.ts';
import type { Prisma } from '../client/client.ts';

export type SeedCyOptions = {
	caseData?: Prisma.CaseCreateInput;
	seedReferenceData?: boolean;
	workshops?: Prisma.Gateway2WorkshopCreateWithoutGateway2InfoInput[];
	gateway3Submission?: Prisma.Gateway3SubmissionCreateManyGateway3InfoInput;
	examination?: Prisma.ExaminationInfoCreateWithoutCaseInput;
};

// prettier-ignore
try { loadEnvFile(path.resolve(__dirname, '../../.env')); } catch {/* ignore errors*/}

export async function seedCy(options: SeedCyOptions | null = {}) {
	const config = loadConfig();
	const environmentSmoke = process.env.ENVIRONMENT_SMOKE === 'true';
	if (environmentSmoke) {
		assertEnvironmentSmokeDatabase(config.db, { actionName: 'Manage smoke seed' });
	}
	// prettier-ignore
	try { loadEnvFile(); } catch {/* ignore errors*/}
	const now = new Date(Date.now());
	const gateway2Workshops = options?.workshops ?? [];
	const gateway2Status = calculateGateway2Status({
		slaReceivedDate: new Date('2026-09-01T12:00:00.000Z'),
		workshops: gateway2Workshops.map((workshop) => ({
			workshopDate: workshop.workshopDate ? new Date(workshop.workshopDate) : null,
			workshopLocationType: workshop.workshopLocationType ?? null,
			workshopVenueName: workshop.workshopVenueName ?? null
		})),
		documents: []
	});
	const dbClient = newDatabaseClient(config.db);
	const lpaCodes = ['lpa-1', 'lpa-2'];
	const lpas = [
		{
			lpaCode: 'lpa-1',
			lpaName: 'Local Planning Authority 1'
		},
		{
			lpaCode: 'lpa-2',
			lpaName: 'Local Planning Authority 2'
		}
	];
	const contactDetails = [
		{
			firstName: 'Jane',
			lastName: 'Smith',
			email: 'jane@lpa.gov.uk',
			phone: '01234567890',
			lpaContact: 'lpa-1',
			displayOrder: 1
		},
		{
			firstName: 'Bob',
			lastName: 'Johnson',
			email: 'bob@lpa.gov.uk',
			lpaContact: 'lpa-2',
			displayOrder: 2
		}
	];
	try {
		if (options?.seedReferenceData !== false) await seedStaticData(dbClient);

		const seededCase = await dbClient.case.create({
			data: options?.caseData ?? {
				reference: `PLAN-${Date.now()}`,
				email: 'cypress@test.com',
				caseOfficer: 'officer-1',
				planTitle: 'Cypress Test Plan',
				planType: PLAN_TYPE_ID.LOCAL_PLAN,
				intentionToCommenceDate: now,
				gateway1Date: now,
				gateway2Date: now,
				gateway3Date: now,
				lpas: {
					connectOrCreate: lpaCodes.map((lpaCode) => ({
						where: { lpaCode },
						create: lpas.find((lpa) => lpa.lpaCode === lpaCode) || { lpaCode, lpaName: 'Unknown LPA' }
					}))
				},
				contacts: {
					create: contactDetails.map((contact) => ({
						firstName: contact.firstName,
						lastName: contact.lastName,
						email: contact.email,
						phoneNumber: contact.phone || '',
						lpaCode: contact.lpaContact,
						displayOrder: contact.displayOrder
					}))
				},
				notes: {
					create: [
						{
							text: 'Hello there',
							createdTime: new Date('2026-08-02T00:00:00.000Z'),
							createdBy: 'Obi Wan'
						},
						{
							text: 'General Kenobi!',
							createdTime: new Date('2026-08-03T00:00:00.000Z'),
							createdBy: 'General Grievous'
						}
					]
				},
				gateway1Info: {
					create: {
						noticeOfIntention: new Date('2026-05-01T12:00:00.000Z'),
						expectedGateway1Date: new Date('2026-06-01T12:00:00.000Z'),
						completedGateway1Date: new Date('2026-07-01T12:00:00.000Z'),
						slaSentDate: new Date('2026-08-01T12:00:00.000Z'),
						slaReceivedDate: new Date('2026-09-01T12:00:00.000Z'),
						dsaChecked: DSA_CHECKED_ID.YES
					}
				},
				gateway2Info: {
					create: {
						status: gateway2Status,
						expectedDate: new Date('2026-06-01T12:00:00.000Z'),
						actualDate: new Date('2026-07-01T12:00:00.000Z'),
						assessorAppointmentDate: new Date('2026-09-01T12:00:00.000Z'),
						reportIssuedDate: new Date('2026-09-01T12:00:00.000Z'),
						reportPublishedByLPA: new Date('2026-09-01T12:00:00.000Z'),
						assessorName: 'assessor-1',
						workshops: {
							create: gateway2Workshops
						}
					}
				},
				gateway3Info: {
					create: {
						expectedDate: new Date('2026-07-21T12:00:00.000Z'),
						actualDate: new Date('2026-08-01T12:00:00.000Z'),
						assessorName: 'assessor-1',
						assessorAppointmentDate: new Date('2026-09-01T12:00:00.000Z'),
						programmeOfficerFirstName: 'Albert',
						programmeOfficerLastName: 'Einstien',
						programmeOfficerEmail: 'gateway3.officer@test.com',
						submissions: {
							createMany: {
								data: [
									options?.gateway3Submission ?? {
										decision: undefined,
										completionDate: undefined
									}
								]
							}
						}
					}
				},
				examinationInfo: {
					create: options?.examination ?? {
						expectedSubmissionForExaminationDate: now,
						submissionForExaminationDate: new Date('2026-09-01T12:00:00.000Z'),
						// staggered createdDate keeps appointment order deterministic
						examiningInspectors: {
							create: [
								{
									examiningInspector: 'inspector-1',
									appointmentDate: new Date('2026-09-01T12:00:00.000Z'),
									createdDate: new Date('2026-09-01T12:00:00.000Z')
								},
								{
									examiningInspector: 'inspector-2',
									appointmentDate: new Date('2026-09-02T12:00:00.000Z'),
									createdDate: new Date('2026-09-02T12:00:00.000Z')
								},
								{
									examiningInspector: 'inspector-3',
									appointmentDate: new Date('2026-09-03T12:00:00.000Z'),
									createdDate: new Date('2026-09-03T12:00:00.000Z')
								}
							]
						},
						letterSentToMHCLGDate: new Date('2026-10-01T12:00:00.000Z'),
						letterIssueDate: new Date('2026-11-01T12:00:00.000Z'),
						factCheckDateReceivedFromInspector: new Date('2026-10-01T12:00:00.000Z'),
						factCheckDueDate: new Date('2026-11-01T12:00:00.000Z'),
						factCheckActualDate: new Date('2026-12-01T12:00:00.000Z'),
						factCheckReceivedBackFromLPADate: new Date('2026-12-02T12:00:00.000Z'),
						finalReportIssueDate: new Date('2026-12-03T12:00:00.000Z'),
						QADate: new Date('2026-12-04T12:00:00.000Z'),
						reportSentToPanelDate: new Date('2026-12-05T12:00:00.000Z'),
						panelResponseToInspectorDate: new Date('2026-12-06T12:00:00.000Z'),
						qaInspector1: 'inspector-1',
						qaInspector2: 'inspector-2',
						qaInspector3: 'inspector-3',
						withdrawnDate: new Date('2026-12-06T12:00:00.000Z'),
						isSound: 'sound',
						soundUnsoundDate: new Date('2026-12-07T12:00:00.000Z'),
						adoptionDate: new Date('2026-12-08T12:00:00.000Z'),
						approvedForCILDate: new Date('2026-12-09T12:00:00.000Z'),
						planPauseHistory: {
							createMany: {
								data: [
									{
										createdAt: new Date('2026-12-04T12:00:00.000Z'),
										planPauseDate: new Date('2026-12-04T12:00:00.000Z'),
										planPauseStartDetails: 'Case paused for some reason',
										planPauseEndDate: new Date('2026-12-05T12:00:00.000Z'),
										planPauseEndDetails: 'Case unpaused for some reason'
									}
								]
							}
						}
					}
				},
				caseHistories: {
					create: {
						event: `Case created for plan Cypress Test Plan`,
						username: 'unknown'
					}
				}
			}
		});
		return { planTitle: seededCase.planTitle, reference: seededCase.reference };
	} catch (error) {
		console.error(error);
		throw error;
	} finally {
		await dbClient.$disconnect();
	}
}

if (import.meta.main) {
	seedCy();
}
