import type { RequestHandler, Request } from 'express';
import type { ManageService } from '#service';
import { JOURNEY_ID } from './journey.ts';
import { clearDataFromSession, type JourneyResponse } from '@planning-inspectorate/dynamic-forms';
import * as authSession from '@planning-inspectorate/core/auth';
import { parseDate } from '../../util/date.ts';
import { getQuestions } from './questions.ts';
import type { ManageQuestionConfig } from './questions.ts';
import { retrieveCaseOfficers, loadLpaOptions } from '../../util/options-helper.ts';
import { ODWServiceBusDataSender } from '@pins/local-plans-lib/odw/odw-service-bus.ts';

/**
 * The structure of data for the journey answers
 * depends on the fieldName for each question
 */
export interface CreateCaseAnswers extends Record<string, unknown> {
	email: string;
	reference: string;
	caseOfficer: string;
	planTitle: string;
	planType: string;
	checkLpas: {
		lpa: string;
	}[];
	contactDetails: {
		firstName: string;
		lastName: string;
		email: string;
		phone?: string;
		lpaContact: string;
	}[];
	intentionToCommenceDate?: string;
	gateway1Date?: string;
	gateway2Date?: string;
	gateway3Date?: string;
	expectedSubmissionForExaminationDate?: string;
}

/**
 * Returns a function to save the journey answers to the database
 */
export function buildSaveController(service: ManageService): RequestHandler {
	return async (req, res) => {
		const account = authSession.getAccount(req.session);
		const currentUser = account?.name ?? 'Unknown';

		if (!res.locals || !res.locals.journeyResponse) {
			throw new Error('journey response required');
		}
		const journeyResponse = res.locals.journeyResponse as JourneyResponse;
		const answers = journeyResponse.answers as unknown as CreateCaseAnswers;
		if (typeof answers !== 'object') {
			throw new Error('answers should be an object');
		}

		answers.reference = `PLAN-${Math.floor(Math.random() * 1000000)}`;
		answers.email = answers.contactDetails.at(0)!.email;

		const allEmails = answers.contactDetails.map((contact) => contact.email);

		const uniqueLpaCodes = [...new Set(answers.checkLpas.map((lpa) => lpa.lpa))];
		const caseOfficerNames = await retrieveCaseOfficers(service, req.session as authSession.SessionWithAuth);

		await saveDataToDatabase(service, answers, uniqueLpaCodes, currentUser, caseOfficerNames, req);

		service.logger.info(answers, 'case created');
		await new ODWServiceBusDataSender(service).sendUpdateMessage({ caseReference: answers.reference }, true, true);
		const lpaOptions = await loadLpaOptions(service, false);
		const lpaOptionsMap = new Map(lpaOptions.map((elem) => [elem.value, elem.text]));
		const questions = await getQuestions(service, req.session);
		const relevantLpaNames = uniqueLpaCodes.map(
			(code) => lpaOptionsMap.get(code) ?? getOptionText('lpa', code, questions)
		);

		// Send email to LPA using Gov Notify
		if (!service.notifyClient) {
			service.logger.warn('Notify client not configured');
		} else {
			// We can use process.env or loadConfig() here
			const portalUrl = process.env.PORTAL_URL;
			const templateID = process.env.GOV_NOTIFY_CREATE_CASE_TEMPLATE_ID;
			if (!portalUrl) throw new Error('PORTAL_URL environment variable is not set');
			if (!templateID) throw new Error('GOV_NOTIFY_CREATE_CASE_TEMPLATE_ID environment variable is not set');
			const portalLoginURL = `${portalUrl}/login`;
			const caseReference = answers.reference;
			const notifyReference = `create-case:${caseReference}`;
			const personalisationDetails = {
				portalLoginURL,
				['plan_ref']: caseReference,
				['authority_name']: relevantLpaNames.join(', '),
				['plan_type']: answers.planType
					.split('-')
					.map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
					.join(' '),
				['contact_info']: service.localPlansTeamEmail,
				['team_email_address']: service.localPlansTeamEmail
			};

			await Promise.allSettled(
				allEmails.map(async (email) => {
					try {
						await service.notifyClient?.sendEmail(templateID, email.trim(), {
							personalisation: personalisationDetails,
							reference: notifyReference
						});
						service.logger.info({ email: email }, 'create a case - email sent');
					} catch (error) {
						service.logger.error({ error, email: email }, 'Failed to send create a case email');
					}
				})
			);
		}

		clearDataFromSession({ req, journeyId: JOURNEY_ID });
		delete (req.session as { editingFromCheckAnswers?: boolean }).editingFromCheckAnswers;
		res.render('views/layouts/success.njk', { reference: answers.reference });
	};
}

async function saveDataToDatabase(
	service: ManageService,
	answers: CreateCaseAnswers,
	uniqueLpaCodes: string[],
	currentUser: string,
	caseOfficerNames: { value: string; text: string }[],
	req: Request
): Promise<void> {
	const questions = await getQuestions(service, req.session);

	await service.db.$transaction(async (tx) => {
		const createdCase = await tx.case.create({
			data: {
				reference: answers.reference,
				email: answers.email,
				caseOfficer: answers.caseOfficer,
				caseOfficerName: caseOfficerNames.find((officer) => officer.value === answers.caseOfficer)?.text || '',
				planTitle: answers.planTitle,
				planType: answers.planType,
				lpas: {
					connectOrCreate: uniqueLpaCodes.map((lpaCode) => ({
						where: { lpaCode },
						create: { lpaCode, lpaName: getOptionText('lpa', lpaCode, questions) }
					}))
				},
				contacts: {
					create: answers.contactDetails.map((contact, index) => ({
						firstName: contact.firstName,
						lastName: contact.lastName,
						email: contact.email,
						phoneNumber: contact.phone || '',
						lpaCode: contact.lpaContact,
						displayOrder: index + 1
					}))
				},
				caseHistories: {
					create: {
						event: `Case created for plan ${answers.planTitle}`,
						username: currentUser
					}
				}
			}
		});

		await Promise.all([
			tx.gateway1Info.create({
				data: {
					caseId: createdCase.id,
					...(answers.intentionToCommenceDate && {
						noticeOfIntention: parseDate(answers.intentionToCommenceDate)
					}),
					...(answers.gateway1Date && {
						expectedGateway1Date: parseDate(answers.gateway1Date)
					})
				}
			}),
			tx.gateway2Info.create({
				data: {
					caseId: createdCase.id,
					...(answers.gateway2Date && {
						expectedDate: parseDate(answers.gateway2Date)
					}),
					workshops: {
						create: []
					}
				}
			}),
			tx.gateway3Info.create({
				data: {
					caseId: createdCase.id,
					...(answers.gateway3Date && {
						expectedDate: parseDate(answers.gateway3Date)
					})
				}
			}),
			tx.examinationInfo.create({
				data: {
					caseId: createdCase.id,
					...(answers.expectedSubmissionForExaminationDate && {
						expectedSubmissionForExaminationDate: parseDate(answers.expectedSubmissionForExaminationDate)
					})
				}
			})
		]);
	});
}

function getOptionText(question: 'lpa', value: string, questions: Record<string, ManageQuestionConfig>): string {
	return questions[question].options.find((option: any) => option.value === value)?.text || value;
}
