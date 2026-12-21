import path from 'path';
import dotenv from 'dotenv';
import bcrypt from 'bcrypt';
import { newDatabaseClient } from '../index.ts';
import { loadConfig } from '../configuration/config.ts';
import { seedStaticData } from './data-static.ts';
import {
	PLAN_TYPE_ID,
	DOCUMENT_SET_ID,
	DOCUMENT_SOURCE_SYSTEM_ID,
	VIRUS_CHECK_STATUS_ID
} from './static-data/ids/index.ts';
import { calculateGateway2Status } from '../status/gateway-2-status.ts';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const TEST_OTP = '12345';
const SALT_ROUNDS = 10;
const SECOND_TEST_EMAIL = 'test2@planninginspectorate.gov.uk';
const THIRD_TEST_EMAIL = 'test3@planninginspectorate.gov.uk';
const FOURTH_TEST_EMAIL = 'test4@planninginspectorate.gov.uk';
const FIFTH_TEST_EMAIL = 'test5@planninginspectorate.gov.uk';
const CASE_REFERENCE = 'PLAN-C01';
const PLAN_TITLE = 'GW2ReportIssued';
const REPORT_ISSUED_DATE = new Date('2026-09-15T12:00:00.000Z');
const REPORT_SHARED_DATE = new Date('2026-09-15T12:00:00.000Z');
const DOCUMENT_GUID = '0c7ccb00-cc92-4913-9e70-cc77972a10ad';
const DOCUMENT_NAME = 'GW2Report.docx';
const SUBMISSION_DATE = new Date('2026-09-12T12:00:00.000Z');
const SUBMITTED_CASE_REFERENCE = 'PLAN-C02';
const SUBMITTED_PLAN_TITLE = 'GW2SubmittedNotIssued';

export async function seedPortalCases({
	email = 'test@planninginspectorate.gov.uk',
	caseOnly = false,
	singleLpa = false,
	contactEmail
}: { email?: string; caseOnly?: boolean; singleLpa?: boolean; contactEmail?: string } = {}) {
	const config = loadConfig();
	dotenv.config({ quiet: true });

	const dbClient = newDatabaseClient(config.db);
	const lpas = [
		{ lpaCode: 'southampton', lpaName: 'Southampton City Council' },
		{ lpaCode: 'romsey', lpaName: 'Romsey Town Council' }
	];
	const lpaRelations = {
		set: (singleLpa ? lpas.slice(1) : lpas).map(({ lpaCode }) => ({ lpaCode }))
	};
	const planDates = {
		gateway1Date: new Date('2026-05-07T12:00:00.000Z'),
		gateway2Date: new Date('2026-07-21T12:00:00.000Z'),
		gateway3Date: new Date('2026-08-01T12:00:00.000Z'),
		submissionDate: new Date('2026-09-01T12:00:00.000Z')
	};
	const gateway1Info = {
		upsert: {
			update: {
				expectedGateway1Date: planDates.gateway1Date,
				completedGateway1Date: planDates.gateway1Date
			},
			create: {
				expectedGateway1Date: planDates.gateway1Date,
				completedGateway1Date: planDates.gateway1Date
			}
		}
	};
	const gateway2Info = {
		upsert: {
			update: {
				expectedDate: planDates.gateway2Date,
				actualDate: null,
				reportIssuedDate: null
			},
			create: {
				expectedDate: planDates.gateway2Date,
				actualDate: null,
				reportIssuedDate: null
			}
		}
	};
	const gateway2InfoReportIssued = {
		upsert: {
			update: {
				expectedDate: planDates.gateway2Date,
				actualDate: SUBMISSION_DATE,
				reportIssuedDate: REPORT_ISSUED_DATE
			},
			create: {
				expectedDate: planDates.gateway2Date,
				actualDate: SUBMISSION_DATE,
				reportIssuedDate: REPORT_ISSUED_DATE
			}
		}
	};
	const gateway2InfoSubmitted = {
		upsert: {
			update: {
				expectedDate: planDates.gateway2Date,
				actualDate: SUBMISSION_DATE,
				reportIssuedDate: null
			},
			create: {
				expectedDate: planDates.gateway2Date,
				actualDate: SUBMISSION_DATE,
				reportIssuedDate: null
			}
		}
	};
	const gateway3Info = {
		upsert: {
			update: {
				expectedDate: planDates.gateway3Date,
				actualDate: null
			},
			create: {
				expectedDate: planDates.gateway3Date,
				actualDate: null,
				submissions: {
					// Will always have at least one entry
					createMany: {
						data: [
							{
								decision: undefined,
								completionDate: undefined
							}
						]
					}
				}
			}
		}
	};
	const examinationInfo = {
		upsert: {
			update: {
				expectedSubmissionForExaminationDate: planDates.submissionDate
			},
			create: {
				expectedSubmissionForExaminationDate: planDates.submissionDate
			}
		}
	};

	// Upserts a case sharing the data dates/LPAs/gateway info above
	// Test relies on createdAt to test cases are ordered correctly
	function upsertCase({
		reference,
		caseEmail,
		planTitle,
		createdAt,
		submissionDate = null,
		gateway2InfoUpsert = gateway2Info,
		workshopData
	}: {
		reference: string;
		caseEmail: string;
		planTitle: string;
		createdAt?: Date;
		submissionDate?: Date | null;
		gateway2InfoUpsert?: typeof gateway2Info | typeof gateway2InfoReportIssued | typeof gateway2InfoSubmitted;
		workshopData?: any;
	}) {
		const workshopPrismaQuery = workshopData
			? {
					workshops: {
						create: {
							createdDate: new Date(),
							...workshopData
						}
					}
				}
			: {};

		const gateway2Update = {
			...gateway2InfoUpsert.upsert.update,
			status: calculateGateway2Status({
				slaReceivedDate: null,
				workshops: workshopData
					? [
							{
								workshopDate: workshopData.workshopDate ? new Date(workshopData.workshopDate) : null,
								workshopLocationType: workshopData.workshopLocationType ?? null,
								workshopVenueName: workshopData.workshopVenueName ?? null
							}
						]
					: [],
				documents:
					gateway2InfoUpsert === gateway2InfoReportIssued
						? [{ documentSetId: DOCUMENT_SET_ID.G2_REPORT, isDeleted: false, isTemp: false }]
						: []
			}),
			...workshopPrismaQuery
		};

		const gateway2Create = {
			...gateway2InfoUpsert.upsert.create,
			status: gateway2Update.status,
			...workshopPrismaQuery
		};

		return dbClient.case.upsert({
			where: { reference },
			update: {
				email: caseEmail,
				caseOfficer: 'Test Officer',
				planTitle,
				planType: PLAN_TYPE_ID.LOCAL_PLAN,
				...planDates,
				submissionDate,
				...(createdAt ? { createdAt } : {}),
				lpas: lpaRelations,
				gateway1Info,
				gateway2Info: {
					upsert: {
						update: gateway2Update,
						create: gateway2Create
					}
				},
				gateway3Info,
				examinationInfo
			},
			create: {
				reference,
				email: caseEmail,
				caseOfficer: 'Test Officer',
				planTitle,
				planType: PLAN_TYPE_ID.LOCAL_PLAN,
				...planDates,
				submissionDate,
				...(createdAt ? { createdAt } : {}),
				gateway1Info: {
					create: gateway1Info.upsert.create
				},
				gateway2Info: {
					create: gateway2Create
				},
				gateway3Info: {
					create: gateway3Info.upsert.create
				},
				examinationInfo: {
					create: examinationInfo.upsert.create
				},
				lpas: {
					connect: lpaRelations.set
				}
			}
		});
	}

	async function upsertOtp(otpEmail: string) {
		const hashedOtp = await bcrypt.hash(TEST_OTP, SALT_ROUNDS);
		const expiresAt = new Date(Date.now() + 20 * 60 * 1000);

		await dbClient.oneTimePassword.upsert({
			where: { email: otpEmail },
			update: { hashedOtp, expiresAt, attempts: 0, lockedOutUntil: null },
			create: { email: otpEmail, hashedOtp, expiresAt }
		});
	}

	async function upsertDocument(
		guid: string,
		name: string,
		caseId: string,
		documentSetId: string,
		dateCreated: Date = new Date()
	) {
		await dbClient.document.upsert({
			where: { guid },
			update: {},
			create: {
				guid,
				name,
				caseId,
				documentSetId,
				versions: {
					create: {
						version: 1,
						originalFilename: name,
						fileName: name,
						sourceSystem: DOCUMENT_SOURCE_SYSTEM_ID.BACK_OFFICE,
						virusCheckStatus: VIRUS_CHECK_STATUS_ID.SCANNED,
						dateCreated
					}
				}
			}
		});
		await dbClient.document.update({
			where: { guid },
			data: { latestVersionId: 1 }
		});
	}

	try {
		await seedStaticData(dbClient);
		await Promise.all(
			lpas.map((lpa) =>
				dbClient.lPA.upsert({
					where: { lpaCode: lpa.lpaCode },
					update: { lpaName: lpa.lpaName },
					create: lpa
				})
			)
		);

		// Case for primary test email
		const primaryCase = await upsertCase({
			reference: 'PLAN-001',
			caseEmail: email,
			planTitle: 'East Borough Local Plan'
		});
		if (contactEmail) {
			await dbClient.contact.create({
				data: {
					firstName: 'Second',
					lastName: 'Planner',
					email: contactEmail,
					phoneNumber: '',
					lpaCode: 'romsey',
					cases: { connect: { id: primaryCase.id } }
				}
			});
		}

		// Second case for the same user, date is before today so ordering on the My plans page
		await upsertCase({
			reference: 'PLAN-002',
			caseEmail: email,
			planTitle: 'West Local Plan',
			createdAt: new Date('2026-01-01T09:00:00.000Z')
		});

		// Case for a second user, to prove one user's plans never appear for another user.
		await upsertCase({
			reference: 'PLAN-B01',
			caseEmail: SECOND_TEST_EMAIL,
			planTitle: 'User B Local Plan'
		});

		// Case for fourth user, GW2 submitted in the FO but no report issued yet in the BO
		await upsertCase({
			reference: SUBMITTED_CASE_REFERENCE,
			caseEmail: FOURTH_TEST_EMAIL,
			planTitle: SUBMITTED_PLAN_TITLE,
			submissionDate: SUBMISSION_DATE,
			gateway2InfoUpsert: gateway2InfoSubmitted
		});

		// Case for third user, submitted GW2 in the FO and GW2 report issued in BO
		const reportIssuedCase = await upsertCase({
			reference: CASE_REFERENCE,
			caseEmail: THIRD_TEST_EMAIL,
			planTitle: PLAN_TITLE,
			submissionDate: SUBMISSION_DATE,
			gateway2InfoUpsert: gateway2InfoReportIssued
		});

		await upsertDocument(
			DOCUMENT_GUID,
			DOCUMENT_NAME,
			reportIssuedCase.id,
			DOCUMENT_SET_ID.G2_REPORT,
			REPORT_SHARED_DATE
		);

		// Case for fifth user, GW2 submitted and Workshop fields filled in BO
		const planD01Case = await upsertCase({
			reference: 'PLAN-D01',
			caseEmail: FIFTH_TEST_EMAIL,
			planTitle: 'Workshop info submitted',
			submissionDate: SUBMISSION_DATE,
			gateway2InfoUpsert: gateway2InfoSubmitted,
			workshopData: {
				workshopDate: new Date('2027-03-08T00:00:00.000Z'),
				workshopTime: '11:44',
				workshopEndTime: '15:45',
				workshopExpectedDaysKnown: 'no',
				workshopLocationType: 'in-person',
				workshopVenueName: 'Conference Hall',
				workshopAddressLine: '12 Milton Lane',
				workshopAddressLine2: 'Westside',
				workshopTownOrCity: 'London',
				workshopPostcode: 'WW1 2RT'
			}
		});

		await upsertDocument(
			'8f5b12a4-569a-4c2f-b489-321a9c7b8e56',
			'test-document.docx',
			planD01Case.id,
			DOCUMENT_SET_ID.G2_WORKSHOP_DOCUMENTS
		);
		await upsertDocument(
			'd2a93c71-8b4e-41f2-9d3a-6c5b8e7f1a2b',
			'test-document.pdf',
			planD01Case.id,
			DOCUMENT_SET_ID.G2_WORKSHOP_DOCUMENTS
		);

		if (!caseOnly) {
			// Seed the same known OTP for both test emails so either can log in during a test
			await upsertOtp(email);
			await upsertOtp(SECOND_TEST_EMAIL);

			console.log(JSON.stringify({ otp: TEST_OTP }));
		}
	} catch (error) {
		console.error(error);
		throw error;
	} finally {
		await dbClient.$disconnect();
	}
}

if (import.meta.main) {
	const emailArg = process.argv.find((arg) => arg.startsWith('--email='));
	await seedPortalCases({
		email: emailArg?.split('=')[1],
		caseOnly: process.argv.includes('--case-only')
	});
}
