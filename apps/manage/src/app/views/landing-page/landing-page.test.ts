import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { configureNunjucks } from '../../nunjucks.ts';

const config = {
	styleFile: 'style.css',
	headerTitle: 'Manage local plans',
	footerLinks: []
};

const cases = [
	{
		reference: 'PLAN-001',
		planTitle: 'First local plan',
		planType: 'local-plan',
		caseOfficerName: 'Case Officer',
		headerStatusText: 'Awaiting SLA',
		headerStatusClasses: 'govuk-tag--yellow'
	}
];

const filters = {
	caseOfficers: [
		{ text: 'Alex Smith', value: 'Alex Smith', checked: false },
		{ text: 'Sam Jones', value: 'Sam Jones', checked: false }
	],
	localPlanningAuthorities: [
		{ text: 'North Council', value: 'E06000001', checked: false },
		{ text: 'South Council', value: 'E06000002', checked: false }
	],
	statuses: [
		{ text: 'Awaiting SLA', value: 'Awaiting SLA', checked: false },
		{ text: 'GW2 pending', value: 'GW2 pending', checked: false }
	]
};

function render(overrides: Record<string, unknown> = {}) {
	return configureNunjucks().render('views/landing-page/landing-page.njk', {
		config,
		cases,
		totalCases: 1,
		searchTerm: '',
		filters,
		activeFilters: [],
		clearFiltersHref: '/',
		hasActiveFilters: false,
		hasSearchOrFilters: false,
		pagination: { previous: null, next: null, items: [] },
		...overrides
	});
}

describe('landing-page.njk', () => {
	it('renders the Applications-style search and filter layout', () => {
		const html = render({
			totalCases: 4,
			pagination: {
				previous: null,
				next: { href: '?page=2' },
				items: [
					{ number: 1, href: '?page=1', current: true },
					{ number: 2, href: '?page=2', current: false }
				]
			}
		});

		assert.match(html, /govuk-grid-column-one-third/);
		assert.match(html, /govuk-grid-column-two-thirds/);
		assert.match(html, /<h2 class="govuk-heading-m">Filter<\/h2>/);
		assert.match(html, /Search by case reference or plan title/);
		assert.match(html, /class="govuk-input pins-search-bar__input"/);
		assert.match(html, /id="search-button"/);
		assert.match(html, /All cases \(4\)/);
		assert.match(html, /class="govuk-pagination/);
		assert.match(html, /href="\?page=2"/);
		assert.match(html, /aria-current="page"/);
	});

	it('renders only the requested filter groups and preserves selections', () => {
		const html = render({
			filters: {
				caseOfficers: filters.caseOfficers.map((option) => ({
					...option,
					checked: option.value === 'Alex Smith'
				})),
				localPlanningAuthorities: filters.localPlanningAuthorities.map((option) => ({
					...option,
					checked: option.value === 'E06000001'
				})),
				statuses: filters.statuses.map((option) => ({
					...option,
					checked: option.value === 'GW2 pending'
				}))
			},
			hasActiveFilters: true,
			clearFiltersHref: '?searchTerm=east'
		});

		assert.match(html, /Filter by Status/);
		assert.match(html, /Filter by Local planning authority/);
		assert.match(html, /Filter by Case officer/);
		assert.match(html, /name="status"[^>]+value="GW2 pending"[^>]+checked/);
		assert.match(html, /name="localPlanningAuthority"[^>]+value="E06000001"[^>]+checked/);
		assert.match(html, /name="caseOfficer"[^>]+value="Alex Smith"[^>]+checked/);
		assert.doesNotMatch(html, /name="planType"/);
		assert.doesNotMatch(html, /name="planBand"/);
		assert.match(html, /data-cy="clear-filters" href="\?searchTerm=east"/);
	});

	it('preserves the search term and renders removable active filters', () => {
		const html = render({
			searchTerm: 'East & West',
			activeFilters: [
				{
					label: 'Status',
					tags: [{ text: 'GW2 pending', href: '?searchTerm=East+%26+West' }]
				}
			],
			hasActiveFilters: true,
			hasSearchOrFilters: true
		});

		assert.match(html, /name="searchTerm"/);
		assert.match(html, /value="East &amp; West"/);
		assert.match(html, /Filtered results/);
		assert.match(html, /<span class="govuk-visually-hidden">Remove<\/span>\s+GW2 pending/);
		assert.match(html, /href="\?searchTerm=East\+%26\+West"/);
	});

	it('shows the matching empty state and clear link', () => {
		const html = render({
			cases: [],
			totalCases: 0,
			searchTerm: 'missing',
			hasSearchOrFilters: true
		});

		assert.match(html, /All cases \(0\)/);
		assert.match(html, /No cases match your search or filters\./);
		assert.match(html, /Try changing your search term or filters\./);
		assert.match(html, /Clear search and filters/);
		assert.doesNotMatch(html, /No cases have been created yet\./);
	});

	it('does not show pagination for a single page of cases', () => {
		const html = render();

		assert.doesNotMatch(html, /class="govuk-pagination/);
	});
});
