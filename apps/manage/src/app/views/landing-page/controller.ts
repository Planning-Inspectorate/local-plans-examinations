import type { Response, Request } from 'express';
import type { AsyncRequestHandler } from '@planning-inspectorate/core/util';
import type { ManageService } from '#service';
import { CASE_HEADER_STATUSES, resolveCaseHeaderStatus } from '../../classes/status-tag-classes.ts';
import { gateway2SetIds, gateway3SetIds } from '@pins/local-plans-database/src/seed/static-data/ids/document-set.ts';
import { getExaminationStages } from '#util/util.ts';
import { getPaginationDetails, getPaginationModel } from '@pins/local-plans-lib/util/pagination.ts';
import type { Prisma } from '@pins/local-plans-database/src/client/client.ts';
import type { CaseModel } from '@pins/local-plans-database/src/client/models.ts';

export const CASES_PER_PAGE = 30;

interface FilterOption {
	text: string;
	value: string;
	checked: boolean;
}

interface CaseFilters {
	caseOfficers: FilterOption[];
	localPlanningAuthorities: FilterOption[];
	statuses: FilterOption[];
}

interface ActiveFilterGroup {
	label: string;
	tags: Array<{
		text: string;
		href: string;
	}>;
}

type NormalizedQuery = Record<string, string | string[]>;

function getFilterValues(value: unknown): string[] {
	const values = Array.isArray(value) ? value : [value];

	return [
		...new Set(values.filter((item): item is string => typeof item === 'string').map((item) => item.trim()))
	].filter(Boolean);
}

function getSearchTerm(value: unknown): string {
	if (typeof value === 'string') return value.trim();
	if (Array.isArray(value)) return value.find((item): item is string => typeof item === 'string')?.trim() ?? '';
	return '';
}

function buildQueryHref(query: NormalizedQuery, remove?: { key: string; value: string }): string {
	const queryParams = new URLSearchParams();

	for (const [key, value] of Object.entries(query)) {
		const values = Array.isArray(value) ? value : [value];
		for (const item of values) {
			if (key === remove?.key && item === remove.value) continue;
			queryParams.append(key, item);
		}
	}

	const queryString = queryParams.toString();
	return queryString ? `?${queryString}` : '/';
}

function buildActiveFilterGroup(
	label: string,
	key: string,
	options: FilterOption[],
	query: NormalizedQuery
): ActiveFilterGroup | null {
	const tags = options
		.filter(({ checked }) => checked)
		.map(({ text, value }) => ({
			text,
			href: buildQueryHref(query, { key, value })
		}));

	return tags.length > 0 ? { label, tags } : null;
}

async function addHeaderStatus(service: ManageService, caseRecord: CaseModel) {
	const { db } = service;
	const [gateway1Info, gateway2Info, gateway3Info, gateway2Documents, gateway3Documents, examinationStatus] =
		await Promise.all([
			db.gateway1Info.findUnique({
				where: { caseId: caseRecord.id }
			}),
			db.gateway2Info.findUnique({
				where: { caseId: caseRecord.id },
				include: {
					workshops: true
				}
			}),
			db.gateway3Info.findUnique({
				where: { caseId: caseRecord.id },
				include: { submissions: true }
			}),
			db.document.findMany({
				where: {
					caseId: caseRecord.id,
					documentSetId: { in: gateway2SetIds },
					isDeleted: false,
					isTemp: false
				}
			}),
			db.document.findMany({
				where: {
					caseId: caseRecord.id,
					documentSetId: { in: gateway3SetIds },
					isDeleted: false,
					isTemp: false
				}
			}),
			getExaminationStages(service, caseRecord.id)
		]);

	const status = resolveCaseHeaderStatus(
		gateway2Documents,
		gateway3Documents,
		gateway1Info,
		gateway2Info,
		gateway3Info?.submissions ?? [],
		examinationStatus
	);

	return {
		...caseRecord,
		headerStatusText: status.headerStatusText,
		headerStatusClasses: status.headerStatusClasses
	};
}

export function buildLandingPage(service: ManageService): AsyncRequestHandler {
	return async (req: Request, res: Response) => {
		const { db, logger } = service;
		try {
			const validStatuses = new Set<string>(CASE_HEADER_STATUSES);
			const searchTerm = getSearchTerm(req.query.searchTerm);
			const requestedCaseOfficers = getFilterValues(req.query.caseOfficer);
			const requestedLocalPlanningAuthorities = getFilterValues(req.query.localPlanningAuthority);
			const selectedStatuses = getFilterValues(req.query.status).filter((status) => validStatuses.has(status));

			const [caseOfficerRecords, localPlanningAuthorityRecords] = await Promise.all([
				db.case.findMany({
					where: { deletedDate: null, caseOfficerName: { not: '' } },
					select: { caseOfficerName: true },
					distinct: ['caseOfficerName'],
					orderBy: { caseOfficerName: 'asc' }
				}),
				db.lPA.findMany({
					where: { cases: { some: { deletedDate: null } } },
					select: { lpaCode: true, lpaName: true },
					orderBy: { lpaName: 'asc' }
				})
			]);

			const validCaseOfficers = new Set(caseOfficerRecords.map(({ caseOfficerName }) => caseOfficerName));
			const validLocalPlanningAuthorities = new Set(localPlanningAuthorityRecords.map(({ lpaCode }) => lpaCode));
			const selectedCaseOfficers = requestedCaseOfficers.filter((caseOfficer) => validCaseOfficers.has(caseOfficer));
			const selectedLocalPlanningAuthorities = requestedLocalPlanningAuthorities.filter((lpaCode) =>
				validLocalPlanningAuthorities.has(lpaCode)
			);
			const hasActiveFilters =
				selectedCaseOfficers.length > 0 || selectedLocalPlanningAuthorities.length > 0 || selectedStatuses.length > 0;
			const hasSearchOrFilters = searchTerm.length > 0 || hasActiveFilters;

			const where: Prisma.CaseWhereInput = {
				deletedDate: null,
				...(searchTerm && {
					OR: [{ reference: { contains: searchTerm } }, { planTitle: { contains: searchTerm } }]
				}),
				...(selectedCaseOfficers.length > 0 && { caseOfficerName: { in: selectedCaseOfficers } }),
				...(selectedLocalPlanningAuthorities.length > 0 && {
					lpas: { some: { lpaCode: { in: selectedLocalPlanningAuthorities } } }
				})
			};

			const casesMatchingDatabaseFilters = selectedStatuses.length
				? await db.case.findMany({ where, orderBy: { createdAt: 'desc' } })
				: null;
			const casesMatchingAllFilters = casesMatchingDatabaseFilters
				? (
						await Promise.all(casesMatchingDatabaseFilters.map((caseRecord) => addHeaderStatus(service, caseRecord)))
					).filter(({ headerStatusText }) => selectedStatuses.includes(headerStatusText))
				: null;
			const totalCases = casesMatchingAllFilters?.length ?? (await db.case.count({ where }));
			const { currentPage, totalPages, skip, take } = getPaginationDetails(totalCases, req.query.page, CASES_PER_PAGE);
			const casesWithStatus = casesMatchingAllFilters
				? casesMatchingAllFilters.slice(skip, skip + take)
				: await Promise.all(
						(
							await db.case.findMany({
								where,
								orderBy: { createdAt: 'desc' },
								skip,
								take
							})
						).map((caseRecord) => addHeaderStatus(service, caseRecord))
					);

			const filters: CaseFilters = {
				caseOfficers: caseOfficerRecords.map(({ caseOfficerName }) => ({
					text: caseOfficerName,
					value: caseOfficerName,
					checked: selectedCaseOfficers.includes(caseOfficerName)
				})),
				localPlanningAuthorities: localPlanningAuthorityRecords.map(({ lpaCode, lpaName }) => ({
					text: lpaName,
					value: lpaCode,
					checked: selectedLocalPlanningAuthorities.includes(lpaCode)
				})),
				statuses: CASE_HEADER_STATUSES.map((status) => ({
					text: status,
					value: status,
					checked: selectedStatuses.includes(status)
				}))
			};

			const normalizedQuery: NormalizedQuery = {
				...(searchTerm && { searchTerm }),
				...(selectedStatuses.length > 0 && { status: selectedStatuses }),
				...(selectedLocalPlanningAuthorities.length > 0 && {
					localPlanningAuthority: selectedLocalPlanningAuthorities
				}),
				...(selectedCaseOfficers.length > 0 && { caseOfficer: selectedCaseOfficers })
			};
			const activeFilters = [
				buildActiveFilterGroup('Status', 'status', filters.statuses, normalizedQuery),
				buildActiveFilterGroup(
					'Local planning authority',
					'localPlanningAuthority',
					filters.localPlanningAuthorities,
					normalizedQuery
				),
				buildActiveFilterGroup('Case officer', 'caseOfficer', filters.caseOfficers, normalizedQuery)
			].filter((group): group is ActiveFilterGroup => group !== null);
			const paginationRequest = {
				baseUrl: req.baseUrl,
				path: req.path,
				query: normalizedQuery
			};

			return res.render('views/landing-page/landing-page.njk', {
				cases: casesWithStatus,
				totalCases,
				searchTerm,
				filters,
				activeFilters,
				clearFiltersHref: buildQueryHref(searchTerm ? { searchTerm } : {}),
				hasActiveFilters,
				hasSearchOrFilters,
				pagination: getPaginationModel(paginationRequest, totalPages, currentPage)
			});
		} catch (error) {
			logger.error({ error }, 'Unable to fetch cases');
			return res.status(500).render('views/errors/500.njk');
		}
	};
}
