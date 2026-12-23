import path from 'node:path';
import { loadEnvFile } from 'node:process';
import { newDatabaseClient } from '../index.ts';
import { loadConfig } from '../configuration/config.ts';
import { seedExaminationDeclarationDocuments } from '../seed/seed-examination-declaration.ts';
import { seedExaminationReadyToStart } from './seed-examination-ready-to-start.ts';
import { EXAMINATION_STATUS_ID } from './static-data/ids/index.ts';

// prettier-ignore
try { loadEnvFile(path.resolve(__dirname, '../../.env')); } catch {/* ignore errors*/}

const PLAN_REFERENCE = 'PLAN-001';

export async function seedExaminationInExamination({
	submissionDate = new Date().toISOString(),
	submitterEmail
}: { submissionDate?: string; submitterEmail?: string } = {}) {
	const dbClient = newDatabaseClient(loadConfig().db);

	try {
		await seedExaminationReadyToStart();
		await seedExaminationDeclarationDocuments();

		const currentCase = await dbClient.case.findUnique({
			where: { reference: PLAN_REFERENCE },
			select: { id: true }
		});

		if (!currentCase) {
			throw new Error(`Case ${PLAN_REFERENCE} must exist before seeding examination submission`);
		}

		const submittedAt = new Date(submissionDate);
		const EXAMINING_INSPECTOR_1_ANSWER = 'inspector-1';

		await dbClient.examinationInfo.upsert({
			where: { caseId: currentCase.id },
			create: {
				caseId: currentCase.id,
				status: EXAMINATION_STATUS_ID.IN_EXAMINATION,
				submissionForExaminationDate: submittedAt,
				submissionForExaminationBy: submitterEmail,
				examiningInspectors: {
					create: [
						{
							examiningInspector: EXAMINING_INSPECTOR_1_ANSWER,
							appointmentDate: submittedAt
						}
					]
				}
			},
			update: {
				status: EXAMINATION_STATUS_ID.IN_EXAMINATION,
				submissionForExaminationDate: submittedAt,
				submissionForExaminationBy: submitterEmail,
				examiningInspectors: {
					create: [
						{
							examiningInspector: EXAMINING_INSPECTOR_1_ANSWER,
							appointmentDate: submittedAt
						}
					]
				}
			}
		});

		return { reference: PLAN_REFERENCE, submissionDate: submittedAt };
	} finally {
		await dbClient.$disconnect();
	}
}

if (import.meta.main) {
	seedExaminationInExamination();
}
