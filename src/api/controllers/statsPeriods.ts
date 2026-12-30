export const TIME_PERIODS = [
	'last_hour',
	'last_4_hours',
	'today',
	'yesterday',
	'last_24_hours',
	'last_7_days',
	'last_30_days',
	'all_time',
] as const;
export type TimePeriod = (typeof TIME_PERIODS)[number];

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Buckets of a fixed length. Days and weeks can differ in length when the clocks change. */
const FIXED_BUCKETS = { five_minutes: 5 * MINUTE, quarter_hour: 15 * MINUTE, hour: HOUR };
type BucketUnit = keyof typeof FIXED_BUCKETS | 'day' | 'week';

/** The IANA name of a time zone, or null when there is no such zone. */
export function resolveTimeZone(timeZone: string): string | null {
	try {
		return new Intl.DateTimeFormat('en-US', { timeZone }).resolvedOptions().timeZone;
	} catch {
		return null;
	}
}

/** Local time minus UTC at an instant, in ms. */
function offsetAt(instant: number, timeZone: string): number {
	const parts: Record<string, number> = {};
	const format = new Intl.DateTimeFormat('en-US', {
		timeZone,
		hourCycle: 'h23',
		year: 'numeric',
		month: 'numeric',
		day: 'numeric',
		hour: 'numeric',
		minute: 'numeric',
		second: 'numeric',
	});
	for (const { type, value } of format.formatToParts(instant)) parts[type] = Number(value);
	const local = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
	return local - Math.floor(instant / 1000) * 1000;
}

/** Number of the local calendar day an instant falls on (1970-01-01 is 0). */
function localDay(instant: number, timeZone: string): number {
	return Math.floor((instant + offsetAt(instant, timeZone)) / DAY);
}

/** Instant at which a local calendar day begins. */
function startOfDay(day: number, timeZone: string): number {
	const wall = day * DAY;
	// Around a clock change the offsets before and after differ; only one of them lands on this day.
	const candidates = [offsetAt(wall - DAY, timeZone), offsetAt(wall + DAY, timeZone)]
		.map(offset => wall - offset)
		.sort((a, b) => a - b);
	return candidates.find(instant => instant + offsetAt(instant, timeZone) >= wall) ?? candidates[1];
}

/** Rounds down to a whole bucket on the local clock. */
function floorTo(size: number, instant: number, timeZone: string): number {
	const offset = offsetAt(instant, timeZone);
	return Math.floor((instant + offset) / size) * size - offset;
}

/**
 * Time range of a period, start included and end not. `start` is null for all_time, whose range
 * begins with the first play.
 */
export function periodRange(
	period: TimePeriod,
	timeZone: string,
	now = Date.now(),
): { start: number | null; end: number; unit: BucketUnit } {
	const today = localDay(now, timeZone);
	const end = now + 1;
	const rolling = (unit: keyof typeof FIXED_BUCKETS, buckets: number) => {
		const size = FIXED_BUCKETS[unit];
		return { start: floorTo(size, now, timeZone) - (buckets - 1) * size, end, unit };
	};
	switch (period) {
		case 'last_hour':
			return rolling('five_minutes', 12);
		case 'last_4_hours':
			return rolling('quarter_hour', 16);
		case 'last_24_hours':
			return rolling('hour', 24);
		case 'today':
			return { start: startOfDay(today, timeZone), end, unit: 'hour' };
		case 'yesterday':
			return { start: startOfDay(today - 1, timeZone), end: startOfDay(today, timeZone), unit: 'hour' };
		case 'last_7_days':
			return { start: startOfDay(today - 6, timeZone), end, unit: 'day' };
		case 'last_30_days':
			return { start: startOfDay(today - 29, timeZone), end, unit: 'day' };
		case 'all_time':
			return { start: null, end, unit: 'week' };
	}
}

/** Start of every bucket between two instants. Days and weeks (from Monday) follow the local calendar. */
export function bucketStarts(start: number, end: number, unit: BucketUnit, timeZone: string): number[] {
	const starts: number[] = [];
	if (unit !== 'day' && unit !== 'week') {
		const size = FIXED_BUCKETS[unit];
		for (let at = floorTo(size, start, timeZone); at < end; at += size) starts.push(at);
		return starts;
	}
	const step = unit === 'day' ? 1 : 7;
	let day = localDay(start, timeZone);
	// Day 0 was a Thursday.
	if (unit === 'week') day -= (day + 3) % 7;
	for (let at = startOfDay(day, timeZone); at < end; at = startOfDay(day, timeZone)) {
		starts.push(at);
		day += step;
	}
	return starts;
}

/** One point per bucket, with 0 where there is no data. */
export function fillBuckets(starts: number[], values: Map<number, number>): { timestamp: string; value: number }[] {
	return starts.map(at => ({ timestamp: new Date(at).toISOString(), value: values.get(at) ?? 0 }));
}

/** Raw MongoDB results hold large numbers and doubles as `{ $numberLong: "1" }` and the like. */
export function rawNumber(value: unknown): number {
	const plain = typeof value === 'object' && value !== null ? Object.values(value)[0] : value;
	const number = Number(plain);
	return Number.isFinite(number) ? number : 0;
}

/** Raw MongoDB results hold a date as `{ $date: "ISO text" }` or `{ $date: { $numberLong: "ms" } }`. */
export function rawDate(value: unknown): number {
	const date = typeof value === 'object' && value !== null && '$date' in value ? value.$date : value;
	return typeof date === 'string' ? Date.parse(date) : rawNumber(date);
}
