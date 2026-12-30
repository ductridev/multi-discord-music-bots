import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import type { Player, Track } from 'lavalink-client';
import { prisma } from '../../database/prisma';
import type Lavamusic from '../../structures/Lavamusic';
import { dayOf, playedMs } from './playDay';
import { finishPlay, startPlay } from './trackPlay';

type Row = Record<string, any>;

/** Keeps collections in memory and understands the calls of the recorder. */
function fakeDatabase() {
	const data: Record<string, Map<string, Row>> = { PlayDay: new Map(), Song: new Map() };
	const log: string[] = [];
	const client = {
		song: { upsert: async ({ where, create }: Row) => data.Song.set(where.id, { ...create }) },
		$runCommandRaw: async (command: Row) => {
			log.push(`update ${command.update}`);
			for (const { q, u } of command.updates) {
				const id = q._id.$oid;
				const row = data[command.update].get(id) ?? structuredClone(u.$setOnInsert);
				data[command.update].set(id, row);
				for (const entry of u.$addToSet?.plays.$each ?? []) {
					row.plays ??= [];
					if (!row.plays.some((other: Row) => JSON.stringify(other) === JSON.stringify(entry))) row.plays.push(entry);
				}
			}
			return { ok: 1 };
		},
	};
	return { client: client as any, days: () => [...data.PlayDay.values()], songs: () => [...data.Song.values()], log };
}

/** The recorder uses the shared client, so its tables are replaced for the test. */
function useDatabase(database: ReturnType<typeof fakeDatabase>) {
	for (const key of ['song', '$runCommandRaw']) {
		Object.defineProperty(prisma, key, { configurable: true, value: database.client[key] });
	}
	return database;
}

function room(people: number, isShuttingDown = false) {
	const states = Array.from({ length: people }, (_, i) => ({ id: `${i}`, channelId: 'vc', member: { user: { bot: false } } }));
	const guild = { voiceStates: { cache: { filter: (keep: any) => ({ size: states.filter(keep).length }) } } };
	return {
		isShuttingDown,
		childEnv: { clientId: 'bot' },
		guilds: { cache: new Map([['guild', guild]]) },
		logger: { error: (...message: unknown[]) => assert.fail(message.join(' ')) },
	} as unknown as Lavamusic;
}

const newPlayer = () => ({ guildId: 'guild', voiceChannelId: 'vc', position: 0, options: {} }) as unknown as Player;
const song = (identifier: string, userId = 'ann') =>
	({
		info: { identifier, title: identifier, uri: `https://x/${identifier}`, sourceName: 'youtube', duration: 200_500 },
		requester: { id: userId },
	}) as unknown as Track;

test('every play keeps its exact time, and a song shares one row per person and day', async (t: TestContext) => {
	t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-30T10:01:00.123Z') });
	const { days, songs } = useDatabase(fakeDatabase());
	const player = newPlayer();
	const listen = async (track: Track, ms: number, people = 1, reason = 'finished') => {
		startPlay(room(people), player, track);
		t.mock.timers.tick(ms);
		(player as any).position = ms;
		await finishPlay(room(people), player, reason);
		await finishPlay(room(people), player, reason); // A second event for the same ending changes nothing.
	};

	await listen(song('a'), 200_500);
	await listen(song('a'), 10_000, 3, 'stopped');
	await listen(song('a'), 200_500, 0); // 24/7 in an empty room
	await listen(song('a'), 69_000, 2, 'cleanup'); // dead voice connection
	await listen(song('b'), 200_000);
	await listen(song('a', 'ben'), 200_000);
	t.mock.timers.tick(86_400_000);
	await listen(song('a'), 200_000);

	assert.deepEqual(
		days().map(row => [row.playedBy, row.songId.$oid === days()[0].songId.$oid, row.day.$date.slice(0, 10), row.plays.length]),
		[['ann', true, '2026-12-30', 3], ['ann', false, '2026-12-30', 1], ['ben', true, '2026-12-30', 1], ['ann', true, '2026-12-31', 1]],
	);
	const start = 10 * 3_600_000 + 60_123;
	assert.deepEqual(days()[0].plays, [
		{ t: start, s: 200_500, l: 1 },
		{ t: start + 200_500, s: 10_000, l: 3 },
		{ t: start + 210_500, s: 200_500, l: 0 },
	]);
	assert.deepEqual(songs().map(({ title, duration }) => [title, duration]), [['a', 200], ['b', 200]]);
});

test('a play is saved once, also when the first answer of the database gets lost', async (t: TestContext) => {
	t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.parse('2026-12-30T10:00:00Z') });
	const { days, log, client } = useDatabase(fakeDatabase());
	const run = client.$runCommandRaw;
	Object.defineProperty(prisma, '$runCommandRaw', {
		configurable: true,
		value: async (command: Row) => {
			const result = await run(command);
			const lost = log.length === 1;
			if (lost) throw new Error('connection lost after saving');
			return result;
		},
	});
	const player = newPlayer();
	startPlay(room(1), player, song('retry'));
	const saving = finishPlay(room(1), player, 'finished');
	while (log.length < 2) {
		await new Promise(resolve => setImmediate(resolve));
		t.mock.timers.tick(5_000);
	}
	await saving;
	assert.equal(days()[0].plays.length, 1);
});

test('a play that a shutdown interrupts is not saved yet', async () => {
	const { days } = useDatabase(fakeDatabase());
	const player = newPlayer();
	startPlay(room(1), player, song('a'));
	await finishPlay(room(1, true), player, 'destroyed');
	assert.equal(days().length, 0);
});

test('played time stays within the song, unless its length is unknown', () => {
	assert.equal(playedMs(60_900.4, 200), 60_900);
	assert.equal(playedMs(200_700, 200), 200_700);
	assert.equal(playedMs(250_000, 200), 200_999);
	assert.equal(playedMs(-10, 200), 0);
	assert.equal(playedMs(90_000, 0), 90_000);
	assert.equal(dayOf(Date.parse('2026-12-30T23:59:59.999Z')), Date.parse('2026-12-30T00:00:00Z'));
});
