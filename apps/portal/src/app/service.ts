import { initGovNotify } from '@pins/local-plans-lib/govnotify/index.ts';
import type { GovNotifyClient } from '@pins/local-plans-lib/govnotify/index.ts';
import { initAppEntraClient } from '@pins/local-plans-lib/entra/app-entra-client.ts';
import type { AppEntraClient } from '@pins/local-plans-lib/entra/app-entra-client.ts';
import type { Config } from './config.ts';
import { STATUS, STAGE, buildPlan, validPlan } from './types.ts';
import type { Plan } from './types.ts';
import { Service } from '@pins/local-plans-lib/app/service.ts';
import { formatDisplayDate } from '#util/date.ts';
import { getActiveExaminationPause } from '#util/examination-pause.ts';
import { getExaminationStatusForDisplay } from '#util/examination-status.ts';
import { getGateway3SubmissionState } from '#util/gateway-3-submission.ts';
import {
	DOCUMENT_SET_ID,
	gateway2SetIds,
	gateway3SetIds
} from '@pins/local-plans-database/src/seed/static-data/ids/document-set.ts';
import {
	EXAMINATION_STATUS_ID,
	GATEWAY_3_DECISION_ID,
	GATEWAY_3_STATUS
} from '@pins/local-plans-database/src/seed/static-data/ids/index.ts';
import type { Gateway3Status } from '@pins/local-plans-database/src/seed/static-data/ids/index.ts';
import { canViewCase } from './auth/can-view-case.ts';

type PortalCase = {
	reference: string;
	planTitle: string;
	lpas: { lpaName: string; lpaCode: string }[];
	gateway1Info: {
		expectedGateway1Date: Date | null;
		completedGateway1Date: Date | null;
	} | null;
	gateway2Info: {
		expectedDate: Date | null;
		actualDate: Date | null;
		reportIssuedDate: Date | null;
	} | null;
	gateway3Info: {
		expectedDate: Date | null;
		actualDate: Date | null;
		frontOfficeStatus: Gateway3Status | string | null;
		submissions: {
			decision: string | null;
			completionDate: Date | null;
			submittedDate: Date | null;
		}[];
	} | null;
	examinationInfo: {
		expectedSubmissionForExaminationDate: Date | null;
		submissionForExaminationDate: Date | null;
		adoptionDate: Date | null;
		soundUnsoundDate: Date | null;
		status: string;
		statusLookup: { displayName: string } | null;
		examiningInspector1?: string | null;
		examiningInspector2?: string | null;
		examiningInspector3?: string | null;
		planPauseHistory: {
			createdAt: Date;
			planPauseDate: Date;
			planPauseEndDate: Date | null;
		}[];
	} | null;
	documents: {
		guid: string;
		name: string;
		documentSetId: string;
		createdAt: Date;
		isDeleted: boolean;
		isTemp: boolean;
		latestDocumentVersion: {
			originalFilename: string | null;
			fileName: string | null;
			dateCreated: Date | null;
			isDeleted: boolean;
		} | null;
	}[];
};

function isGateway2ReportDocument(document: PortalCase['documents'][number]): boolean {
	return document.documentSetId === DOCUMENT_SET_ID.G2_REPORT;
}

function getGateway2ReportUploadedDate(caseRecord: PortalCase): Date | null {
	const uploadedReport = caseRecord.documents.find(
		(document) =>
			isGateway2ReportDocument(document) &&
			!document.isDeleted &&
			!document.isTemp &&
			document.latestDocumentVersion &&
			!document.latestDocumentVersion.isDeleted
	);
	return uploadedReport?.latestDocumentVersion?.dateCreated ?? uploadedReport?.createdAt ?? null;
}

function hasIssuedGateway2Report(caseRecord: PortalCase): boolean {
	return Boolean(caseRecord.gateway2Info?.reportIssuedDate && getGateway2ReportUploadedDate(caseRecord));
}

// A Gateway 2 submission document is any non-report document belonging to the Gateway 2 document sets.
function hasUploadedGateway2SubmissionDocuments(caseRecord: PortalCase): boolean {
	return caseRecord.documents.some(
		(document) => gateway2SetIds.includes(document.documentSetId) && !isGateway2ReportDocument(document)
	);
}

function isGateway3InProgress(caseRecord: PortalCase): boolean {
	return caseRecord.gateway3Info?.frontOfficeStatus === GATEWAY_3_STATUS.IN_PROGRESS;
}

function getGateway2ReportFiles(caseRecord: PortalCase): Plan['gateway2ReportFiles'] {
	if (!caseRecord.gateway2Info?.reportIssuedDate) {
		return [];
	}

	return caseRecord.documents.flatMap((document) => {
		const version = document.latestDocumentVersion;
		if (!isGateway2ReportDocument(document) || document.isDeleted || document.isTemp || !version || version.isDeleted) {
			return [];
		}

		return [
			{
				fileName: version.originalFilename ?? version.fileName ?? document.name,
				documentGuid: document.guid,
				...(version.dateCreated ? { dateCreated: version.dateCreated } : {})
			}
		];
	});
}

export function derivePlanProgress(caseRecord: PortalCase): Pick<Plan, 'stage' | 'status'> {
	const gateway3SubmissionState = getGateway3SubmissionState(caseRecord.gateway3Info);

	// Gateway 3 is only complete when the BO has reviewed and issued a
	// non-resubmission decision.  A submission that has a completionDate but
	// no decision (or a RESUBMISSION_REQUIRED decision) means the LPA has
	// submitted / been asked to resubmit — the case stays at Gateway 3.
	const latestDecision = gateway3SubmissionState.latestSubmission?.decision;
	const isGateway3Decided =
		gateway3SubmissionState.latestSubmission?.completionDate &&
		latestDecision &&
		latestDecision !== GATEWAY_3_DECISION_ID.RESUBMISSION_REQUIRED;

	if (isGateway3Decided) {
		return {
			stage: STAGE.Examination,
			status: STATUS.ReadyToStart
		};
	}

	if (gateway3SubmissionState.resubmissionAwaitingSubmission) {
		return {
			stage: STAGE.Gateway3,
			status: STATUS.ResubmissionRequired
		};
	}

	if (caseRecord.gateway3Info?.actualDate) {
		return {
			stage: STAGE.Gateway3,
			status: STATUS.UnderReview
		};
	}

	if (hasIssuedGateway2Report(caseRecord)) {
		if (isGateway3InProgress(caseRecord)) {
			return {
				stage: STAGE.Gateway3,
				status: STATUS.InProgress
			};
		}

		return {
			stage: STAGE.Gateway3,
			status: STATUS.ReadyToStart
		};
	}

	if (caseRecord.gateway2Info?.actualDate) {
		return {
			stage: STAGE.Gateway2,
			status: STATUS.UnderReview
		};
	}

	if (hasUploadedGateway2SubmissionDocuments(caseRecord)) {
		return {
			stage: STAGE.Gateway2,
			status: STATUS.InProgress
		};
	}

	return {
		stage: STAGE.Gateway2,
		status: STATUS.ReadyToStart
	};
}

// Converts a database Case record into the Plan shape used by the portal views.
// This keeps display formatting, LPA naming, and stage/status derivation in one place.
function mapCaseToPlan(caseRecord: PortalCase): Plan | null {
	const lpaNames = caseRecord.lpas.map((lpa) => lpa.lpaName || lpa.lpaCode);
	const progress = derivePlanProgress(caseRecord);
	const gateway1Date = caseRecord.gateway1Info?.completedGateway1Date ?? caseRecord.gateway1Info?.expectedGateway1Date;

	const gateway2Date = caseRecord.gateway2Info?.expectedDate;
	const gateway3Date = caseRecord.gateway3Info?.expectedDate;
	const persistedExaminationStatus = caseRecord.examinationInfo?.status ?? EXAMINATION_STATUS_ID.CANNOT_START_YET;
	const activePause = getActiveExaminationPause(caseRecord.examinationInfo?.planPauseHistory);
	const displayExaminationStatus = getExaminationStatusForDisplay(persistedExaminationStatus, [
		caseRecord.examinationInfo?.examiningInspector1,
		caseRecord.examinationInfo?.examiningInspector2,
		caseRecord.examinationInfo?.examiningInspector3
	]);
	const examinationStatus = activePause ? EXAMINATION_STATUS_ID.PAUSED : displayExaminationStatus;
	const examinationDate =
		persistedExaminationStatus === EXAMINATION_STATUS_ID.PLAN_ADOPTED
			? caseRecord.examinationInfo?.adoptionDate
			: persistedExaminationStatus === EXAMINATION_STATUS_ID.REPORT_ISSUED
				? caseRecord.examinationInfo?.soundUnsoundDate
				: caseRecord.examinationInfo?.expectedSubmissionForExaminationDate;
	const gateway3SubmissionState = getGateway3SubmissionState(caseRecord.gateway3Info);
	const gateway3SubmittedDate = gateway3SubmissionState.resubmissionAwaitingSubmission
		? null
		: (gateway3SubmissionState.latestSubmission?.submittedDate ?? caseRecord.gateway3Info?.actualDate);
	const plan = buildPlan({
		refNum: caseRecord.reference,
		leadLPA: lpaNames[0] ?? '',
		linkedLPA: lpaNames.slice(1).join(', '),
		title: caseRecord.planTitle,
		lpaNames,
		stage: progress.stage,
		status: progress.status,
		examinationStatus,
		examinationStatusLabel: activePause
			? 'Paused'
			: examinationStatus === EXAMINATION_STATUS_ID.REPORT_ISSUED
				? 'Report issued'
				: persistedExaminationStatus === EXAMINATION_STATUS_ID.SUBMITTED &&
					  examinationStatus === EXAMINATION_STATUS_ID.IN_EXAMINATION
					? 'In examination'
					: (caseRecord.examinationInfo?.statusLookup?.displayName ?? 'Cannot start yet'),
		pause: activePause
			? {
					startDate: formatDisplayDate(activePause.planPauseDate) as string,
					restartDate: formatDisplayDate(activePause.planPauseEndDate) ?? null
				}
			: null,
		gateway2ReportFiles: getGateway2ReportFiles(caseRecord),
		gateway3SubmissionCount: caseRecord.gateway3Info?.submissions?.length ?? 0,
		dates: {
			G1: formatDisplayDate(gateway1Date) ?? 'Not set',
			G2: formatDisplayDate(gateway2Date) ?? 'Not set',
			G3: formatDisplayDate(gateway3Date) ?? 'Not set',
			E: formatDisplayDate(examinationDate) ?? 'Not set'
		},
		submittedDates: {
			G2: formatDisplayDate(caseRecord.gateway2Info?.actualDate) ?? null,
			G3: formatDisplayDate(gateway3SubmittedDate) ?? null,
			E: formatDisplayDate(caseRecord.examinationInfo?.submissionForExaminationDate) ?? null
		},
		completedDates: {
			G2: formatDisplayDate(caseRecord.gateway2Info?.reportIssuedDate) ?? null,
			G3: formatDisplayDate(gateway3SubmissionState.latestSubmission?.completionDate) ?? null
		}
	});

	return validPlan(plan) ? plan : null;
}

const planCaseInclude = {
	gateway1Info: {
		select: {
			expectedGateway1Date: true,
			completedGateway1Date: true
		}
	},
	gateway2Info: {
		select: {
			expectedDate: true,
			actualDate: true,
			reportIssuedDate: true
		}
	},
	gateway3Info: {
		select: {
			expectedDate: true,
			actualDate: true,
			frontOfficeStatus: true,
			submissions: true
		}
	},
	examinationInfo: {
		select: {
			expectedSubmissionForExaminationDate: true,
			submissionForExaminationDate: true,
			adoptionDate: true,
			soundUnsoundDate: true,
			status: true,
			examiningInspector1: true,
			examiningInspector2: true,
			examiningInspector3: true,
			planPauseHistory: {
				select: {
					createdAt: true,
					planPauseDate: true,
					planPauseEndDate: true
				},
				orderBy: { createdAt: 'desc' as const }
			},
			statusLookup: {
				select: { displayName: true }
			}
		}
	},
	lpas: {
		select: {
			lpaCode: true,
			lpaName: true
		},
		orderBy: {
			lpaName: 'asc' as const
		}
	},
	documents: {
		where: {
			// A soft-deleted document still means the submission was started.
			documentSetId: { in: [...gateway2SetIds, ...gateway3SetIds] }
		},
		orderBy: {
			createdAt: 'asc' as const
		},
		select: {
			guid: true,
			name: true,
			documentSetId: true,
			createdAt: true,
			isDeleted: true,
			isTemp: true,
			latestDocumentVersion: {
				select: {
					originalFilename: true,
					fileName: true,
					dateCreated: true,
					isDeleted: true
				}
			}
		}
	}
};

export class PortalService extends Service {
	readonly clarityId: string | undefined;
	readonly googleAnalyticsId: string | undefined;
	readonly auth: Config['auth'];
	readonly environment: Config['environment'];
	readonly nodeEnv: Config['NODE_ENV'];
	readonly notifyClient: GovNotifyClient | null;
	readonly entraClient: AppEntraClient | null;

	constructor(config: Config) {
		super(config);
		this.auth = config.auth;
		this.environment = config.environment;
		this.nodeEnv = config.NODE_ENV;
		this.clarityId = config.clarityId;
		this.googleAnalyticsId = config.googleAnalyticsId;
		this.notifyClient = initGovNotify(config.govNotify, this.logger);
		this.entraClient = initAppEntraClient(config.entra, this.logger);
	}

	override get otherSessionOptions() {
		return { name: 'portal' };
	}

	async getPlans(email?: string): Promise<Plan[]> {
		const caseRecords = (await this.db.case.findMany({
			where: email ? canViewCase(email) : { deletedDate: null },
			include: planCaseInclude,
			orderBy: {
				createdAt: 'desc'
			}
		} as Parameters<typeof this.db.case.findMany>[0])) as unknown as PortalCase[];

		return caseRecords.map(mapCaseToPlan).filter((plan): plan is Plan => Boolean(plan));
	}
}
