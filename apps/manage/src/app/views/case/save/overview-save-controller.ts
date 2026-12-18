import { SaveController } from './save-controller.ts';
import type { CaseOverviewInput } from './save-inputs.ts';
import { questions } from '../questions.ts';
import type { Prisma } from '@pins/local-plans-database/src/client/client.ts';
import type * as authSession from '@planning-inspectorate/core/auth';
import {
	type CaseRelation,
	FIELD_RELATIONS,
	CONTACT_LPA_FIELDS,
	EXAMINING_INSPECTOR_FIELDS,
	RELATION_APPOINTMENT_DATE_TRIGGERS
} from '../../../classes/case-field-mappings.ts';
import { EXAMINATION_STATUS_ID } from '@pins/local-plans-database/src/seed/static-data/ids/index.ts';
import { syncPortalExaminationWebsite } from '../../../util/examination-website.ts';

export class OverviewSaveController extends SaveController {
	protected async prepareData(answers: Record<string, any>) {
		return this.trimStringValues(answers as CaseOverviewInput);
	}
	protected async shouldSaveToSession() {
		return false;
	}

	protected async saveToDatabase(answers: CaseOverviewInput) {
		const lpaName = (questions.lpa.options || []).find((opt: any) => opt.value === answers.lpa)?.text || '';
		const { caseFields, nestedData } = this.splitOverviewAnswers(answers);

		if ('caseOfficer' in caseFields) {
			// LPBO-532: the case lists (all cases, assigned to me) display the denormalised
			// caseOfficerName column, while only the overview tab re-resolves the raw id,
			// so the name must be kept in sync whenever the officer changes
			caseFields.caseOfficerName = await this.resolveCaseOfficerName(String(caseFields.caseOfficer ?? ''));
		}

		const hasContactFields =
			this.section === 'contacts' ||
			['firstName', 'lastName', 'phone', 'lpaContact', 'lpaCode'].some((key) => key in answers) ||
			(Boolean(this.currentItemId) && 'email' in answers);
		const examiningInspectorAssigned = EXAMINING_INSPECTOR_FIELDS.some((field) => {
			const value = answers[field];
			return typeof value === 'string' && value.trim().length > 0;
		});
		let updated = false;

		await this.service.db.$transaction(async (tx) => {
			let contactRecordChange;

			if (hasContactFields && this.currentItemId) {
				const contactData = this.buildContactData(answers, lpaName);
				if (this.section === 'contacts' && this.action === 'edit') {
					contactRecordChange = await tx.contact.update({ where: { id: this.currentItemId }, data: contactData });
				} else {
					const contactCount = await tx.contact.count({
						where: {
							cases: {
								some: {
									reference: this.caseReference
								}
							}
						}
					});
					const newContactData = { ...contactData, displayOrder: contactCount + 1 };

					contactRecordChange = await tx.contact.upsert({
						where: { id: this.currentItemId },
						create: {
							id: this.currentItemId,
							...newContactData,
							cases: { connect: { reference: this.caseReference } }
						},
						update: newContactData
					});
				}
				updated = true;
			}

			const caseUpdate: Record<string, unknown> = { ...caseFields, ...this.buildNestedRelationUpdates(nestedData) };
			if (answers.lpa) {
				caseUpdate.lpas = {
					connectOrCreate: {
						where: { lpaCode: answers.lpa },
						create: { lpaCode: answers.lpa, lpaName }
					},
					disconnect: this.currentItemId ? [{ lpaCode: this.currentItemId }] : undefined
				};
			}
			if (answers.notes) {
				// When saving a note there will only be 1 note, which is added to the note list for the case
				const noteToAdd = answers.notes[0];
				caseUpdate.notes = {
					create: noteToAdd
				};
			}

			let caseRecordChange;
			if (Object.keys(caseUpdate).length > 0) {
				caseRecordChange = await tx.case.update({ where: { reference: this.caseReference }, data: caseUpdate });
				updated = true;
			}

			const examiningInspectorAnswers = EXAMINING_INSPECTOR_FIELDS.some((field) => answers[field] !== undefined);

			let caseId = caseRecordChange?.id;

			if (examiningInspectorAnswers) {
				if (!caseId) {
					const caseRecord = await tx.case.findUnique({
						where: { reference: this.caseReference },
						select: { id: true }
					});

					if (!caseRecord) {
						throw new Error(`Case not found: ${this.caseReference}`);
					}

					caseId = caseRecord.id;
				}
				const inspectorsChanged = await this.saveExaminingInspectors(tx, caseId, answers);

				if (inspectorsChanged) {
					updated = true;
				}
			}

			if (examiningInspectorAssigned && caseId) {
				await tx.examinationInfo.updateMany({
					where: {
						caseId: caseId,
						status: EXAMINATION_STATUS_ID.SUBMITTED
					},
					data: { status: EXAMINATION_STATUS_ID.IN_EXAMINATION }
				});
			}
			if (caseRecordChange && 'examinationWebsite' in answers) {
				// Manage reads the website from where the Portal submitted it, so the change is saved there too
				await syncPortalExaminationWebsite(tx, caseRecordChange.id, answers.examinationWebsite);
			}

			return {
				contactRecordChange,
				caseRecordChange
			};
		});

		return updated;
	}
	/** A reusable `connectOrCreate` clause for an LPA by its code. */
	private lpaConnectOrCreate(lpaCode: string, lpaName: string): Prisma.LPACreateOrConnectWithoutContactsInput {
		return { where: { lpaCode }, create: { lpaCode, lpaName } };
	}

	/**
	 * Resolves the display name for an appointed case officer, from the loaded question
	 * options first (populated from the case officers group), then Entra; empty when the
	 * officer is cleared or the id cannot be resolved.
	 */
	private async resolveCaseOfficerName(officerId: string): Promise<string> {
		const id = officerId.trim();
		if (!id) return '';

		const option = (questions.caseOfficer.options ?? []).find((opt: any) => opt.value === id);
		if (option?.text) {
			return option.text;
		}
		if (!this.service.authDisabled) {
			try {
				const entraClient = this.service.getEntraClient(this.req.session as authSession.SessionWithAuth);
				const displayName = entraClient ? await entraClient.getUserDisplayName(id) : undefined;
				if (displayName) {
					return displayName;
				}
			} catch {
				/* fall through to empty */
			}
		}
		return '';
	}

	/** Builds the shared contact `data` payload used by both create and update. */
	private buildContactData(formData: CaseOverviewInput, lpaName: string): Prisma.ContactCreateWithoutCasesInput {
		const { firstName = '', lastName = '', email = '', phone = '', lpaCode, lpaContact, displayOrder } = formData;
		return {
			firstName,
			lastName,
			email,
			phoneNumber: phone,
			lpa: { connectOrCreate: this.lpaConnectOrCreate(lpaCode || lpaContact || '', lpaName) },
			displayOrder
		};
	}
	/** Splits flat overview answers into the Case row's own fields and any related-table buckets. */
	private splitOverviewAnswers(answers: CaseOverviewInput) {
		const caseFields: Record<string, unknown> = {};
		const nestedData: Partial<Record<CaseRelation, Record<string, unknown>>> = {};

		for (const [key, value] of Object.entries(answers)) {
			if (
				value === undefined ||
				CONTACT_LPA_FIELDS.has(key as keyof CaseOverviewInput) ||
				EXAMINING_INSPECTOR_FIELDS.includes(key as (typeof EXAMINING_INSPECTOR_FIELDS)[number])
			) {
				continue;
			}
			const mapping = FIELD_RELATIONS[key as keyof CaseOverviewInput];
			if (!mapping) {
				caseFields[key] = value;
				continue;
			}
			const bucket = (nestedData[mapping.relation] ??= {});
			bucket[mapping.differingFieldName ?? key] = value;
		}

		return { caseFields, nestedData };
	}

	/** Builds the `{ relation: { upsert: { create, update } } }` payload for each related table touched. */
	private buildNestedRelationUpdates(nestedData: Partial<Record<CaseRelation, Record<string, unknown>>>) {
		const relationUpdates: Record<string, unknown> = {};

		for (const [relation, fields] of Object.entries(nestedData) as [CaseRelation, Record<string, unknown>][]) {
			const trigger = RELATION_APPOINTMENT_DATE_TRIGGERS[relation];
			if (trigger?.triggerFields.some((field) => field in fields)) {
				fields[trigger.dateField] = new Date();
			}
			relationUpdates[relation] = { upsert: { create: fields, update: fields } };
		}

		return relationUpdates;
	}

	private async saveExaminingInspectors(
		tx: Prisma.TransactionClient,
		caseId: string,
		answers: CaseOverviewInput
	): Promise<boolean> {
		const info = await tx.examinationInfo.findUnique({
			where: { caseId },
			select: { id: true }
		});

		if (!info) {
			throw new Error(`Examination information not found for case ${caseId}`);
		}

		const existing = await tx.examiningInspector.findMany({
			where: { examinationInfoId: info.id },
			orderBy: [{ createdDate: 'asc' }, { id: 'asc' }]
		});

		let changed = false;

		for (const [index, field] of EXAMINING_INSPECTOR_FIELDS.entries()) {
			// Only process fields included in this save request.

			if (answers[field] === undefined) continue;

			const name = answers[field]?.trim() ?? '';
			const current = existing[index];

			if (!name) {
				if (current) {
					await tx.examiningInspector.delete({
						where: { id: current.id }
					});
					changed = true;
				}
				continue;
			}

			if (current) {
				if (current.examiningInspector !== name) {
					await tx.examiningInspector.update({
						where: { id: current.id },
						data: {
							examiningInspector: name,
							appointmentDate: new Date()
						}
					});
					changed = true;
				}
			} else {
				await tx.examiningInspector.create({
					data: {
						examinationInfoId: info.id,
						examiningInspector: name,
						appointmentDate: new Date()
					}
				});
				changed = true;
			}
		}

		return changed;
	}
}
