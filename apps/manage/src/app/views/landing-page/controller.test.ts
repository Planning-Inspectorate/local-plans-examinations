import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import { buildLandingPage } from './controller.ts';
import type { ManageService } from '#service';
import { gateway2SetIds, gateway3SetIds } from '@pins/local-plans-database/src/seed/static-data/ids/document-set.ts';
import { CASE_HEADER_STATUSES } from '../../classes/status-tag-classes.ts';

const unselectedStatusFilters = CASE_HEADER_STATUSES.map((status) => ({
	text: status,
	value: status,
	checked: false
}));

function createHarness(
	findManyImpl: () => Promise<unknown>,
	totalCases: number,
	page?: string,
	query: Record<string, unknown> = {},
	caseOfficerNames: string[] = [],
	localPlanningAuthorities: Array<{ lpaCode: string; lpaName: string }> = [],
	gateway1InfoByCaseId: Record<string, { slaReceivedDate: Date } | null> = {}
) {
	let findManyCallCount = 0;
	const findManyQueries: unknown[] = [];
	const caseOfficerQueries: unknown[] = [];
	const localPlanningAuthorityQueries: unknown[] = [];

	const findMany = async (caseQuery: { where?: { deletedDate?: null }; select?: { caseOfficerName?: boolean } }) => {
		if (caseQuery.select?.caseOfficerName) {
			caseOfficerQueries.push(caseQuery);
			return caseOfficerNames.map((caseOfficerName) => ({ caseOfficerName }));
		}

		findManyCallCount += 1;
		findManyQueries.push(caseQuery);
		const result = await findManyImpl();

		if (caseQuery.where?.deletedDate === null && Array.isArray(result)) {
			return result.filter((item) => item.deletedDate === null || item.deletedDate === undefined);
		}

		return result;
	};

	const errorCalls: Array<[unknown, string?]> = [];
	const loggerError = (meta: unknown, message?: string) => {
		errorCalls.push([meta, message]);
	};
	const renderCalls: Array<[string, unknown?]> = [];
	const statusCalls: number[] = [];
	const findDocuments = mock.fn(async (_query: unknown) => []);
	const countCases = mock.fn(async (_query: unknown) => totalCases);
	const findLocalPlanningAuthorities = mock.fn(async (lpaQuery: unknown) => {
		localPlanningAuthorityQueries.push(lpaQuery);
		return localPlanningAuthorities;
	});

	const resObj = {
		render(view: string, model?: unknown) {
			renderCalls.push([view, model]);
			return this;
		},
		status(code: number) {
			statusCalls.push(code);
			return this;
		}
	};

	const service = {
		db: {
			case: { findMany, count: countCases },
			lPA: { findMany: findLocalPlanningAuthorities },
			gateway1Info: {
				findUnique: async ({ where: { caseId } }: { where: { caseId: string } }) => gateway1InfoByCaseId[caseId] ?? null
			},
			gateway2Info: { findUnique: async () => null },
			gateway3Info: { findUnique: async () => null },
			document: { findMany: findDocuments },
			examinationInfo: { findFirst: async () => null }
		},
		logger: { error: loggerError }
	} as unknown as ManageService;

	return {
		handler: buildLandingPage(service),
		req: { query: { ...query, ...(page ? { page } : {}) }, baseUrl: '', path: '/' } as unknown as Request,
		res: resObj as unknown as Response,
		getFindManyCallCount: () => findManyCallCount,
		findManyQueries,
		caseOfficerQueries,
		localPlanningAuthorityQueries,
		countCases,
		findDocuments,
		errorCalls,
		renderCalls,
		statusCalls
	};
}

describe('buildLandingPage', () => {
	it('excludes draft and deleted documents from the All cases statuses', async () => {
		const ctx = createHarness(async () => [{ id: 'case-1' }], 1);

		await ctx.handler(ctx.req, ctx.res);

		assert.deepEqual(
			ctx.findDocuments.mock.calls.map(({ arguments: [query] }) => query),
			[gateway2SetIds, gateway3SetIds].map((documentSetIds) => ({
				where: { caseId: 'case-1', documentSetId: { in: documentSetIds }, isDeleted: false, isTemp: false }
			}))
		);
	});

	it('renders the search and filter view model with cases', async () => {
		const cases = [
			{ id: 'case-1', headerStatusText: 'Awaiting SLA', headerStatusClasses: 'govuk-tag--yellow' },
			{ id: 'case-2', headerStatusText: 'Awaiting SLA', headerStatusClasses: 'govuk-tag--yellow' }
		];
		const ctx = createHarness(async () => cases, 2);

		await ctx.handler(ctx.req, ctx.res);

		assert.equal(ctx.getFindManyCallCount(), 1);
		assert.deepEqual(ctx.renderCalls, [
			[
				'views/landing-page/landing-page.njk',
				{
					cases,
					totalCases: 2,
					searchTerm: '',
					filters: {
						caseOfficers: [],
						localPlanningAuthorities: [],
						statuses: unselectedStatusFilters
					},
					activeFilters: [],
					clearFiltersHref: '/',
					hasActiveFilters: false,
					hasSearchOrFilters: false,
					pagination: { previous: null, next: null, items: [] }
				}
			]
		]);
		assert.deepEqual(ctx.statusCalls, []);
		assert.deepEqual(ctx.errorCalls, []);
	});

	it('fetches and renders the requested page of cases', async () => {
		const ctx = createHarness(async () => [{ id: 'case-31' }], 31, '2');

		await ctx.handler(ctx.req, ctx.res);

		assert.deepEqual(ctx.countCases.mock.calls[0].arguments[0], { where: { deletedDate: null } });
		assert.deepEqual(ctx.findManyQueries, [
			{
				where: { deletedDate: null },
				orderBy: { createdAt: 'desc' },
				skip: 30,
				take: 30
			}
		]);
		assert.deepEqual(ctx.caseOfficerQueries, [
			{
				where: { deletedDate: null, caseOfficerName: { not: '' } },
				select: { caseOfficerName: true },
				distinct: ['caseOfficerName'],
				orderBy: { caseOfficerName: 'asc' }
			}
		]);
		assert.deepEqual(ctx.localPlanningAuthorityQueries, [
			{
				where: { cases: { some: { deletedDate: null } } },
				select: { lpaCode: true, lpaName: true },
				orderBy: { lpaName: 'asc' }
			}
		]);

		const renderData = ctx.renderCalls[0][1] as { totalCases: number; pagination: unknown };
		assert.equal(renderData.totalCases, 31);
		assert.deepEqual(renderData.pagination, {
			previous: { href: '?page=1' },
			next: null,
			items: [
				{ number: 1, href: '?page=1', current: false },
				{ number: 2, href: '?page=2', current: true }
			]
		});
	});

	it('searches case references and plan titles before pagination', async () => {
		const ctx = createHarness(async () => [{ id: 'case-1' }], 1, undefined, {
			searchTerm: ' East Borough '
		});

		await ctx.handler(ctx.req, ctx.res);

		const expectedWhere = {
			deletedDate: null,
			OR: [{ reference: { contains: 'East Borough' } }, { planTitle: { contains: 'East Borough' } }]
		};
		assert.deepEqual(ctx.countCases.mock.calls[0].arguments[0], { where: expectedWhere });
		assert.deepEqual(ctx.findManyQueries[0], {
			where: expectedWhere,
			orderBy: { createdAt: 'desc' },
			skip: 0,
			take: 30
		});

		const renderData = ctx.renderCalls[0][1] as {
			searchTerm: string;
			hasSearchOrFilters: boolean;
		};
		assert.equal(renderData.searchTerm, 'East Borough');
		assert.equal(renderData.hasSearchOrFilters, true);
	});

	it('filters by case officer and local planning authority', async () => {
		const ctx = createHarness(
			async () => [{ id: 'case-1' }],
			1,
			undefined,
			{
				caseOfficer: ['Alex Smith', 'Sam Jones'],
				localPlanningAuthority: ['E06000001', 'E06000002']
			},
			['Alex Smith', 'Sam Jones'],
			[
				{ lpaCode: 'E06000001', lpaName: 'North Council' },
				{ lpaCode: 'E06000002', lpaName: 'South Council' }
			]
		);

		await ctx.handler(ctx.req, ctx.res);

		const expectedWhere = {
			deletedDate: null,
			caseOfficerName: { in: ['Alex Smith', 'Sam Jones'] },
			lpas: { some: { lpaCode: { in: ['E06000001', 'E06000002'] } } }
		};
		assert.deepEqual(ctx.countCases.mock.calls[0].arguments[0], { where: expectedWhere });
		assert.deepEqual(ctx.findManyQueries[0], {
			where: expectedWhere,
			orderBy: { createdAt: 'desc' },
			skip: 0,
			take: 30
		});

		const renderData = ctx.renderCalls[0][1] as {
			filters: {
				caseOfficers: unknown;
				localPlanningAuthorities: unknown;
			};
			hasActiveFilters: boolean;
		};
		assert.equal(renderData.hasActiveFilters, true);
		assert.deepEqual(renderData.filters.caseOfficers, [
			{ text: 'Alex Smith', value: 'Alex Smith', checked: true },
			{ text: 'Sam Jones', value: 'Sam Jones', checked: true }
		]);
		assert.deepEqual(renderData.filters.localPlanningAuthorities, [
			{ text: 'North Council', value: 'E06000001', checked: true },
			{ text: 'South Council', value: 'E06000002', checked: true }
		]);
	});

	it('filters by calculated status before pagination and builds removable active filters', async () => {
		const cases = [{ id: 'awaiting-sla' }, { id: 'gateway-2-pending' }];
		const ctx = createHarness(
			async () => cases,
			2,
			undefined,
			{ searchTerm: 'east', status: 'GW2 pending', caseOfficer: 'Alex Smith' },
			['Alex Smith'],
			[],
			{ 'gateway-2-pending': { slaReceivedDate: new Date('2026-01-01') } }
		);

		await ctx.handler(ctx.req, ctx.res);

		assert.equal(ctx.countCases.mock.callCount(), 0);
		assert.deepEqual(ctx.findManyQueries, [
			{
				where: {
					deletedDate: null,
					OR: [{ reference: { contains: 'east' } }, { planTitle: { contains: 'east' } }],
					caseOfficerName: { in: ['Alex Smith'] }
				},
				orderBy: { createdAt: 'desc' }
			}
		]);

		const renderData = ctx.renderCalls[0][1] as {
			cases: Array<{ id: string; headerStatusText: string }>;
			totalCases: number;
			activeFilters: unknown;
			clearFiltersHref: string;
		};
		assert.equal(renderData.totalCases, 1);
		assert.deepEqual(
			renderData.cases.map(({ id, headerStatusText }) => ({ id, headerStatusText })),
			[{ id: 'gateway-2-pending', headerStatusText: 'GW2 pending' }]
		);
		assert.deepEqual(renderData.activeFilters, [
			{
				label: 'Status',
				tags: [
					{
						text: 'GW2 pending',
						href: '?searchTerm=east&caseOfficer=Alex+Smith'
					}
				]
			},
			{
				label: 'Case officer',
				tags: [
					{
						text: 'Alex Smith',
						href: '?searchTerm=east&status=GW2+pending'
					}
				]
			}
		]);
		assert.equal(renderData.clearFiltersHref, '?searchTerm=east');
	});

	it('preserves the normalized search and filters in pagination links', async () => {
		const ctx = createHarness(
			async () => [{ id: 'case-31' }],
			31,
			'2',
			{ searchTerm: 'east', localPlanningAuthority: 'E06000001' },
			[],
			[{ lpaCode: 'E06000001', lpaName: 'North Council' }]
		);

		await ctx.handler(ctx.req, ctx.res);

		const renderData = ctx.renderCalls[0][1] as { pagination: unknown };
		assert.deepEqual(renderData.pagination, {
			previous: { href: '?searchTerm=east&localPlanningAuthority=E06000001&page=1' },
			next: null,
			items: [
				{
					number: 1,
					href: '?searchTerm=east&localPlanningAuthority=E06000001&page=1',
					current: false
				},
				{
					number: 2,
					href: '?searchTerm=east&localPlanningAuthority=E06000001&page=2',
					current: true
				}
			]
		});
	});

	it('logs and renders 500 page when fetch fails', async () => {
		const fetchError = new Error('db failed');
		const ctx = createHarness(async () => {
			throw fetchError;
		}, 1);

		await ctx.handler(ctx.req, ctx.res);

		assert.equal(ctx.getFindManyCallCount(), 1);
		assert.equal(ctx.errorCalls.length, 1);
		assert.deepEqual(ctx.errorCalls[0], [{ error: fetchError }, 'Unable to fetch cases']);
		assert.deepEqual(ctx.statusCalls, [500]);
		assert.deepEqual(ctx.renderCalls, [['views/errors/500.njk', undefined]]);
	});

	it('does not display soft-deleted cases', async () => {
		const cases = [
			{ id: 'deleted', planTitle: 'noDisplay', deletedDate: new Date('1999-07-21') },
			{ id: 'active', headerStatusText: 'Awaiting SLA', headerStatusClasses: 'govuk-tag--yellow' }
		];
		const ctx = createHarness(async () => cases, 1);

		await ctx.handler(ctx.req, ctx.res);

		const renderData = ctx.renderCalls[0][1] as { cases: unknown[] };
		assert.deepEqual(renderData.cases, [
			{ id: 'active', headerStatusText: 'Awaiting SLA', headerStatusClasses: 'govuk-tag--yellow' }
		]);
	});
});
