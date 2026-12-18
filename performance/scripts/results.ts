import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Settings } from './settings.ts';

type Statistic = { sampleCount: number; errorCount: number; pct2ResTime: number };
type Statistics = Record<string, Statistic>;
type Limits = Pick<Settings, 'readMs' | 'saveMs' | 'fileMs' | 'minimumSamples' | 'manageUsers' | 'portalUsers'>;
const actions = {
	Manage: [
		'All cases',
		'Overview',
		'Gateway 2',
		'Gateway 3',
		'Examination',
		'Title form',
		'Save title',
		'Verify title'
	],
	Portal: [
		'My plans',
		'Plan details',
		'Gateway 2 submission',
		'Gateway 3 submission',
		'Examination submission',
		'Download'
	]
};

function checkResult(label: string, sample: Statistic | undefined, limit: number, minimumSamples: number) {
	const errors: string[] = [];
	if (!sample || sample.sampleCount < minimumSamples || sample.errorCount !== 0) {
		errors.push(`${label}: missing, insufficient or failed samples`);
	}
	if (sample && (!Number.isFinite(sample.pct2ResTime) || sample.pct2ResTime > limit)) {
		errors.push(`${label}: p95 ${sample.pct2ResTime}ms exceeds ${limit}ms`);
	}
	return errors;
}

export function evaluateResults(statistics: Statistics, limits: Limits) {
	const configuredLimits = [limits.readMs, limits.saveMs, limits.fileMs, limits.minimumSamples];
	if (configuredLimits.some((value) => !Number.isInteger(value) || value < 1)) {
		return { passed: false, errors: ['Missing or invalid performance limits'] };
	}

	const errors: string[] = [];
	if (!statistics.Total?.sampleCount || statistics.Total.errorCount !== 0) {
		errors.push('Missing samples or failed requests');
	}

	for (const [profile, requests] of Object.entries(actions)) {
		if ((profile === 'Manage' ? limits.manageUsers : limits.portalUsers) === 0) continue;
		for (const action of requests) {
			const label = `${profile}: ${action}`;
			let limit = limits.readMs;
			if (action === 'Save title') limit = limits.saveMs;
			if (action === 'Download') limit = limits.fileMs;
			errors.push(...checkResult(label, statistics[label], limit, limits.minimumSamples));
		}
	}
	return { passed: errors.length === 0, errors };
}

if (import.meta.main) {
	const directory = process.argv[2] || process.env.PERFORMANCE_RESULTS_DIR;
	if (!directory) throw new Error('Provide a performance results directory');
	const limits = JSON.parse(await readFile(join(directory, 'workload.json'), 'utf8')) as Limits;
	const statistics = JSON.parse(await readFile(join(directory, 'html/statistics.json'), 'utf8')) as Statistics;
	const result = evaluateResults(statistics, limits);
	const summary = JSON.stringify(result, null, 2);
	await writeFile(join(directory, 'summary.json'), summary);
	console.log(summary);
	process.exitCode = result.passed ? 0 : 1;
}
