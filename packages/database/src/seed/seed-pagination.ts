import { newDatabaseClient } from '../index.ts';
import { loadConfig } from '../configuration/config.ts';
import { PLAN_TYPE_ID } from './static-data/ids/index.ts';
import { loadSeedEnv } from './load-env.ts';

loadSeedEnv();

const PAGINATION_EMAIL = 'pagination@test.com';

export const PAGINATION_CASE_TITLES = [
	'A wooden hut plan',
	'13 story plan',
	'Ashford town centre regeneration',
	'Beechwood garden village',
	'Blackwater riverside neighbourhood',
	'Bramble Hill affordable homes',
	'Bridge Street market renewal',
	'Brookfield community sports hub',
	'Canal Wharf housing development',
	'Cedar Grove retirement village',
	'Central station quarter',
	'Chapel Lane conservation plan',
	'Coastal flood defence programme',
	'Copperfield business park',
	'Elm Park primary school',
	'Fairview eco-homes neighbourhood',
	'Former county hospital redevelopment',
	'Green Lane cycling corridor',
	'Harbour waterfront regeneration',
	'Hawthorn community energy centre',
	'High Street public realm improvements',
	'Hilltop solar farm',
	'Kingfisher urban wildlife corridor',
	'Lakeside leisure centre',
	'Little Orchard housing scheme',
	'Manor Farm diversification',
	'Market Hall restoration',
	'Meadowbrook medical centre',
	'Mill Lane brownfield regeneration',
	'Newbridge secondary school',
	'Northfield country park',
	'Old Brewery mixed-use quarter',
	'Old Mill residential conversion',
	'Orchard Road traveller site',
	'Parkside library and learning centre',
	'Pinewood visitor centre',
	'Railway Arches workspace project',
	'Red Lion Square pedestrianisation',
	'Reservoir recreation and nature trail',
	'Riverside arts quarter',
	'Rosebank supported living community',
	'Seafront promenade improvements',
	'South Bank masterplan',
	'Station Road bus interchange',
	'Stonebridge science and technology park',
	'The Maltings office conversion',
	'Theatre Royal restoration',
	'Town Meadow playing fields',
	'University innovation campus',
	'Victoria Marina expansion',
	'Village Hall extension',
	'Wellington civic centre redevelopment',
	'Westgate logistics hub',
	'Willow Court residential development',
	'Windmill Hill heritage railway',
	'Woodland Edge industrial units',
	'York Road emergency services hub',
	'Abbey Fields local centre',
	'Castle View hotel and conference centre',
	'Greenwich food production campus'
] as const;

export async function seedPaginationCases() {
	const db = newDatabaseClient(loadConfig().db);
	const caseOfficer = process.env.CYPRESS_AUTH_USER_ID || 'pagination-test-officer';

	try {
		await db.case.deleteMany({ where: { email: PAGINATION_EMAIL } });
		await db.case.createMany({
			data: PAGINATION_CASE_TITLES.map((planTitle, index) => ({
				reference: `PLAN-9000${String(index + 1).padStart(2, '0')}`,
				planTitle,
				planType: PLAN_TYPE_ID.LOCAL_PLAN,
				email: PAGINATION_EMAIL,
				caseOfficer
			}))
		});
	} finally {
		await db.$disconnect();
	}
	return null;
}

export async function clearPaginationCases() {
	const db = newDatabaseClient(loadConfig().db);
	try {
		await db.case.deleteMany({ where: { email: PAGINATION_EMAIL } });
	} finally {
		await db.$disconnect();
	}
	return null;
}
