import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Language } from '../types';
import {
	type PlayRow,
	compareWithOthers,
	computeWrapped,
	isThin,
	personaOf,
	rankArtists,
	openWrappedYear,
	sourceOf,
	yearWindow,
} from './Wrapped';

const YT = 'https://www.youtube.com/watch?v=';
/** A play at a Vietnam wall-clock time. */
const play = (at: string, song: string, extra: Partial<PlayRow> = {}): PlayRow => {
	const s = Date.parse(`${at}+07:00`);
	return { g: 'g1', b: 'b1', u: YT + song, t: song, s, e: s + 180_000, d: 180, l: 1, ...extra };
};

test('the year runs from midnight to midnight in Vietnam', () => {
	const { from, to } = yearWindow(2026);
	assert.equal(from.toISOString(), '2025-12-31T17:00:00.000Z');
	assert.equal(to.toISOString(), '2026-12-31T17:00:00.000Z');
});

test('Wrapped is open from 15 December to the end of February, for the year that ends', () => {
	const at = (time: string) => openWrappedYear(Date.parse(`${time}+07:00`));
	assert.equal(at('2026-12-14T23:59:59'), null);
	assert.equal(at('2026-12-15T00:00:00'), 2026);
	assert.equal(at('2026-12-31T23:59:59'), 2026);
	assert.equal(at('2027-01-01T00:00:00'), 2026);
	assert.equal(at('2027-02-28T23:59:59'), 2026);
	assert.equal(at('2028-02-29T12:00:00'), 2027);
	assert.equal(at('2027-03-01T00:00:00'), null);
	// Nothing was recorded before the first year.
	assert.equal(at('2026-01-15T00:00:00'), null);
});

test('a user without plays gets an empty result, not an error', () => {
	const stats = computeWrapped([]);
	assert.equal(stats.plays, 0);
	assert.equal(stats.seconds, 0);
	assert.equal(stats.first, null);
	assert.equal(stats.countsEmptyRooms, false);
	assert.equal(isThin(stats), true);
	assert.equal(personaOf(stats), 'newcomer');
	assert.deepEqual(compareWithOthers([], 'me', stats), { place: null, topSongFan: null, onlyMine: [] });
	assert.deepEqual(rankArtists(stats.songs, new Map()), { artists: [], coverage: 0 });
});

test('songs, days, streaks and repeats use Vietnam dates', () => {
	const stats = computeWrapped([
		play('2026-03-02T00:30:00', 'b'),
		play('2026-03-01T23:50:00', 'a'),
		play('2026-03-02T10:00:00', 'a'),
		play('2026-03-02T11:00:00', 'a'),
		play('2026-03-03T10:00:00', 'a'),
		play('2026-03-09T10:00:00', 'b'),
	]);
	assert.equal(stats.plays, 6);
	assert.equal(stats.seconds, 6 * 180);
	assert.deepEqual(stats.songs.map((s) => [s.title, s.plays]), [['a', 4], ['b', 2]]);
	assert.equal(stats.activeDays, 4);
	assert.equal(stats.streak, 3);
	assert.equal(stats.first?.title, 'a');
	assert.deepEqual(stats.biggestDay, { day: '2026-03-02', plays: 3 });
	assert.deepEqual(stats.repeat, { day: '2026-03-02', url: `${YT}a`, plays: 2 });
	assert.equal(stats.months[2].plays, 6);
	assert.equal(stats.months[2].topUrl, `${YT}a`);
	assert.equal(stats.hours[0], 180);
	assert.equal(stats.weekdays[6], 180); // 1 March 2026 is a Sunday
});

test('played time: end, next song, length and limits', () => {
	const seconds = (...rows: PlayRow[]) => computeWrapped(rows).seconds;
	assert.equal(seconds(play('2026-05-01T10:00:00', 'a', { d: 600 })), 180);
	assert.equal(seconds(play('2026-05-01T10:00:00', 'a', { e: null, d: 600 })), 600);
	assert.equal(seconds(play('2026-05-01T10:00:00', 'a', { e: null, d: 600 }), play('2026-05-01T10:01:00', 'b')), 60 + 180);
	assert.equal(seconds(play('2026-05-01T10:00:00', 'live', { d: 999_999, e: Date.parse('2026-05-02T10:00:00+07:00') })), 4 * 3600);
	assert.equal(seconds(play('2026-05-01T10:00:00', 'a', { d: 0, e: null })), 0);
	assert.equal(seconds(play('2026-05-01T10:00:00', 'a', { e: Date.parse('2026-05-01T09:00:00+07:00') })), 0);
});

test('empty rooms do not count, unless there is nothing else', () => {
	const heard = play('2026-05-01T10:00:00', 'a');
	const left = play('2026-05-01T10:03:01', 'b', { l: 0 });
	const empty = play('2026-05-01T10:06:02', 'c', { l: 0 });
	const stats = computeWrapped([heard, left, empty]);
	assert.deepEqual(stats.songs.map((s) => s.title).sort(), ['a', 'b']);
	assert.equal(stats.emptyRoomPlays, 1);
	assert.equal(stats.countsEmptyRooms, false);

	const alone = computeWrapped([empty]);
	assert.equal(alone.plays, 1);
	assert.equal(alone.countsEmptyRooms, true);
	assert.equal(isThin(alone), true);
});

test('a newer row that says the room was empty is believed', () => {
	const rows = [play('2026-05-01T10:00:00', 'a', { l: 2 }), play('2026-05-01T10:03:00', 'b', { l: 0 })];
	assert.equal(computeWrapped(rows).plays, 2);
	assert.equal(computeWrapped([rows[0], { ...rows[1], c: true }]).plays, 1);
});

test('skips and the longest session', () => {
	const at = Date.parse('2026-05-01T10:03:00+07:00');
	const stats = computeWrapped([
		play('2026-05-01T10:00:00', 'a'),
		play('2026-05-01T10:03:00', 'b', { e: at + 5000 }),
		play('2026-05-01T10:10:00', 'c'),
		play('2026-05-01T12:00:00', 'd'),
	]);
	assert.equal(stats.skipped, 1);
	// Only the time that music played, not the breaks between the songs.
	assert.equal(stats.longestSession?.seconds, 365);
});

test('places, fans and songs nobody else requested', () => {
	const stats = computeWrapped([play('2026-05-01T10:00:00', 'a'), play('2026-05-01T11:00:00', 'a'), play('2026-05-01T12:00:00', 'b')]);
	const fans = [
		{ u: `${YT}a`, p: 'me', n: 2 },
		{ u: `${YT}b`, p: 'me', n: 1 },
		{ u: `${YT}a`, p: 'x', n: 9 },
		{ u: `${YT}c`, p: 'y', n: 1 },
	];
	const others = compareWithOthers(fans, 'me', stats);
	assert.deepEqual(others.place, { rank: 2, total: 3 });
	assert.deepEqual(others.topSongFan, { rank: 2, total: 2 });
	assert.deepEqual(others.onlyMine.map((s) => s.title), ['b']);
});

test('artists: every name on a song counts, with the recorded author as a fallback', () => {
	const stats = computeWrapped([
		play('2026-05-01T10:00:00', 'a'),
		play('2026-05-01T11:00:00', 'a'),
		play('2026-05-01T12:00:00', 'b', { a: 'Recorded' }),
		play('2026-05-01T13:00:00', 'c'),
	]);
	const { artists, coverage } = rankArtists(stats.songs, new Map([
		[`${YT}a`, { names: ['One', 'Two'], image: null }],
		[`${YT}c`, { names: [], image: null }],
	]));
	assert.deepEqual(artists.map((a) => [a.name, a.plays]), [['One', 2], ['Two', 2], ['Recorded', 1]]);
	assert.equal(coverage, 0.75);
});

test('sources are read from the host, not from anywhere in the link', () => {
	assert.equal(sourceOf('https://open.spotify.com/track/1'), 'Spotify');
	assert.equal(sourceOf('https://youtu.be/1'), 'YouTube');
	assert.equal(sourceOf('https://evil.example/?u=youtube.com'), 'Other');
	assert.equal(sourceOf('not a link'), 'Other');
});

test('every loaded language has all texts with the same variables', () => {
	const read = (language: string) => JSON.parse(readFileSync(`locales/${language}.json`, 'utf8')).cmd.wrapped;
	const texts = (node: any, path = ''): [string, string][] =>
		typeof node === 'string' ? [[path, node]] : Object.entries(node ?? {}).flatMap(([k, v]) => texts(v, `${path}.${k}`));
	const variables = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
	const english = texts(read('EnglishUS'));

	for (const language of Object.keys(Language)) {
		const own = new Map(texts(read(language)));
		assert.deepEqual([...own.keys()].sort(), english.map(([key]) => key).sort(), language);
		for (const [key, text] of english) {
			assert.deepEqual(variables(own.get(key)!), variables(text), `${language}${key}`);
			// MessageFormat reads an apostrophe right before a brace as an escape.
			assert.ok(!/'[{}]/.test(own.get(key)!), `${language}${key}`);
		}
		assert.ok([...own.get('.description')!].length <= 100, `${language}: Discord allows 100 characters`);
		assert.ok([...own.get('.options.year')!].length <= 100, `${language}: Discord allows 100 characters`);
	}
});
