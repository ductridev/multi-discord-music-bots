import assert from 'node:assert/strict';
import test from 'node:test';
import { bucketStarts, fillBuckets, periodRange, rawDate, rawNumber, resolveTimeZone } from './statsPeriods';

const SAIGON = 'Asia/Ho_Chi_Minh';
const at = (iso: string) => Date.parse(iso);
const iso = (instants: number[]) => instants.map(instant => new Date(instant).toISOString());

test('resolveTimeZone accepts IANA names only', () => {
	assert.ok(resolveTimeZone(SAIGON));
	assert.equal(resolveTimeZone('Mars/Base'), null);
	assert.equal(resolveTimeZone(''), null);
});

test('today and yesterday follow the calendar of the viewer', () => {
	// 03:30 on 30 December in Saigon, still 29 December in UTC.
	const now = at('2026-12-29T20:30:00Z');
	assert.deepEqual(periodRange('today', SAIGON, now), { start: at('2026-12-29T17:00:00Z'), end: now + 1, unit: 'hour' });
	assert.equal(periodRange('today', 'UTC', now).start, at('2026-12-29T00:00:00Z'));
	const yesterday = periodRange('yesterday', SAIGON, now);
	assert.equal(yesterday.start, at('2026-12-28T17:00:00Z'));
	assert.equal(yesterday.end, at('2026-12-29T17:00:00Z'));
});

test('rolling periods give whole buckets', () => {
	const now = at('2026-12-29T20:37:12Z');
	const count = (period: Parameters<typeof periodRange>[0]) => {
		const { start, end, unit } = periodRange(period, SAIGON, now);
		return bucketStarts(start!, end, unit, SAIGON).length;
	};
	assert.equal(count('last_hour'), 12);
	assert.equal(count('last_4_hours'), 16);
	assert.equal(count('last_24_hours'), 24);
	assert.equal(count('today'), 4);
	assert.equal(count('yesterday'), 24);
	assert.equal(count('last_7_days'), 7);
	assert.equal(count('last_30_days'), 30);
	assert.equal(periodRange('all_time', SAIGON, now).start, null);
});

test('hours start on the local hour in a zone with a half hour offset', () => {
	const { start } = periodRange('last_24_hours', 'Asia/Kolkata', at('2026-06-10T10:45:00Z'));
	assert.equal(start! % 3_600_000, 1_800_000);
});

test('days stay on local midnight across a clock change', () => {
	const starts = bucketStarts(at('2026-03-27T23:00:00Z'), at('2026-03-30T12:00:00Z'), 'day', 'Europe/Paris');
	assert.deepEqual(iso(starts), [
		'2026-03-27T23:00:00.000Z',
		'2026-03-28T23:00:00.000Z',
		'2026-03-29T22:00:00.000Z',
	]);
	const { start, end, unit } = periodRange('yesterday', 'Europe/Paris', at('2026-03-30T12:00:00Z'));
	assert.equal(bucketStarts(start!, end, unit, 'Europe/Paris').length, 23);
});

test('a day without a midnight starts at the clock change', () => {
	// Santiago went from 24:00 straight to 01:00 on 7 September 2025.
	const { start } = periodRange('today', 'America/Santiago', at('2025-09-07T15:00:00Z'));
	assert.equal(start, at('2025-09-07T04:00:00Z'));
});

test('weeks start on Monday', () => {
	// 1 January 2026 was a Thursday.
	const starts = bucketStarts(at('2026-01-01T12:00:00Z'), at('2026-01-13T00:00:00Z'), 'week', 'UTC');
	assert.deepEqual(iso(starts), [
		'2025-12-29T00:00:00.000Z',
		'2026-01-05T00:00:00.000Z',
		'2026-01-12T00:00:00.000Z',
	]);
});

test('fillBuckets puts 0 into empty buckets', () => {
	const starts = bucketStarts(at('2026-01-01T00:00:00Z'), at('2026-01-01T02:30:00Z'), 'hour', 'UTC');
	assert.deepEqual(fillBuckets(starts, new Map([[at('2026-01-01T01:00:00Z'), 5]])), [
		{ timestamp: '2026-01-01T00:00:00.000Z', value: 0 },
		{ timestamp: '2026-01-01T01:00:00.000Z', value: 5 },
		{ timestamp: '2026-01-01T02:00:00.000Z', value: 0 },
	]);
});

test('raw MongoDB values are read in every extended JSON form', () => {
	assert.equal(rawNumber(3), 3);
	assert.equal(rawNumber({ $numberLong: '42' }), 42);
	assert.equal(rawNumber({ $numberDouble: '1.5' }), 1.5);
	assert.equal(rawNumber(null), 0);
	const instant = at('2026-01-01T00:00:00Z');
	assert.equal(rawDate({ $date: '2026-01-01T00:00:00Z' }), instant);
	assert.equal(rawDate({ $date: { $numberLong: String(instant) } }), instant);
	assert.equal(rawDate(instant), instant);
});
