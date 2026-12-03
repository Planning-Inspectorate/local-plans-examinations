export function formatDisplayDate(date: Date | null | undefined): string | undefined {
	if (!date) {
		return undefined;
	}

	return date.toLocaleDateString('en-GB', {
		day: 'numeric',
		month: 'long',
		timeZone: 'Europe/London',
		year: 'numeric'
	});
}

export function formatDisplayTime(date: Date | null | undefined, hour12: boolean = false): string | undefined {
	if (!date) {
		return undefined;
	}

	return date.toLocaleTimeString('en-GB', {
		hour: '2-digit',
		minute: '2-digit',
		hour12: hour12
	});
}

export function formatShortDisplayDate(date: Date | null | undefined) {
	if (!date) {
		return undefined;
	}
	return date.toLocaleDateString('en-GB', {
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		timeZone: 'Europe/London'
	});
}
