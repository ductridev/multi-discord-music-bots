import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { gunzipSync } from 'node:zlib';
import type { Player, Track } from 'lavalink-client';
import { countMissing, movePlays, toUpdates } from '../../../scripts/move-plays';
import { prisma } from '../../database/prisma';
import type Lavamusic from '../../structures/Lavamusic';
import { dayOf, playedMs } from './playDay';
import { finishPlay, startPlay } from './trackPlay';

type Row = Record<string, any>;

/** Keeps collections in memory and understands the calls of the recorder and the move script. */
function fakeDatabase(TrackPlay: Row[] = [], PlayerHistory: Row[] = []) {
	const data: Record<string, Map<string, Row>> = { PlayDay: new Map(), Song: new Map() };
	const old: Record<string, Row[]> = { TrackPlay, PlayerHistory };
	const log: string[] = [];
	const inPlayer = (rows: Row[], { guildId, botId }: Row) => rows.filter(row => row.guildId === guildId && row.botId === botId);
	const client = {
		song: { upsert: async ({ where, create }: Row) => data.Song.set(where.id, { ...create }) },
		trackPlay: {
			findFirst: async () => {
				const starts = old.TrackPlay.map(row => Date.parse(row.startedAt.$date));
				return starts.length ? { startedAt: new Date(Math.max(...starts)) } : null;
			},
			aggregateRaw: async ({ pipeline: [first] }: Row) => {
				if (first.$match) return inPlayer(old.TrackPlay, first.$match);
				const groups = new Map(old.TrackPlay.map(({ guildId, botId }) => [guildId + botId, { _id: { guildId, botId } }]));
				return [...groups.values()];
			},
		},
		playDay: { aggregateRaw: async ({ pipeline: [{ $match }] }: Row) => inPlayer([...data.PlayDay.values()], $match) },
		wrappedRecap: { deleteMany: async () => log.push('forget recaps') },
		playerHistory: { aggregateRaw: async ({ pipeline }: Row) => (pipeline[0].$match ? [] : old.PlayerHistory) },
		$runCommandRaw: async (command: Row) => {
			if (command.dbStats) return { db: 'music', dataSize: 1, indexSize: 1 };
			if (command.drop) {
				log.push(`drop ${command.drop}`);
				old[command.drop].length = 0;
				return {};
			}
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

const oldPlay = (start: string, seconds: number | null, listenerCount: number, extra: object = {}) => ({
	guildId: 'g',
	botId: 'b',
	playedBy: 'ann',
	trackUrl: 'https://x/a',
	trackName: 'Tiếng Việt 🎵',
	source: 'youtube',
	duration: 180,
	startedAt: { $date: start },
	endedAt: seconds === null ? null : { $date: new Date(Date.parse(start) + seconds * 1000).toISOString() },
	listenerCount,
	...extra,
});
const history = () => [
	oldPlay('2026-05-01T23:59:59.999Z', 180.5, 2),
	oldPlay('2026-05-01T10:00:00.001Z', 500, 0), // Paused: ended later than the song is long.
	oldPlay('2026-05-01T11:00:00Z', null, 0),
	oldPlay('2026-05-01T11:00:00Z', null, 0), // Saved twice.
	oldPlay('2026-05-02T00:00:00Z', 5, 1, { playedBy: 'ben' }),
	oldPlay('2026-05-02T00:00:00Z', 5, 1, { guildId: 'g2', trackUrl: 'https://x/b' }),
];

test('old plays can be read back exactly, and a changed one is noticed', () => {
	const rows = history().filter(row => row.guildId === 'g') as any[];
	const days = toUpdates(rows).map(({ u }) => ({ ...u.$setOnInsert, plays: u.$addToSet.plays.$each }));
	assert.equal(days.length, 2);
	assert.deepEqual(days[0].plays[1], { t: 36_000_001, s: 180_999, e: 500_000 });
	assert.equal(countMissing(rows, days), 0);
	days[0].plays[0].t++;
	assert.equal(countMissing(rows, days), 1);
});

async function withFolder(t: TestContext, work: (folder: string) => Promise<void>) {
	t.mock.method(console, 'log', () => {});
	const folder = mkdtempSync(join(tmpdir(), 'move-plays-'));
	try {
		await work(folder);
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

test('without a mode nothing is written, and a wrong database name stops everything', t =>
	withFolder(t, async folder => {
		const { client, log } = fakeDatabase(history());
		const backupDir = join(folder, 'backups');
		await movePlays(client, { backupDir });
		await assert.rejects(movePlays(client, { mode: 'copy', database: 'other', backupDir }), /"music"/);
		await assert.rejects(movePlays(client, { mode: 'delete-old', database: undefined, backupDir }), /"music"/);
		assert.deepEqual(log, []);
		assert.equal(existsSync(backupDir), false);
	}));

test('the copy keeps new plays, can run twice, and has a readable backup', t =>
	withFolder(t, async folder => {
		const { client, days, songs, log } = fakeDatabase(history(), [{ _id: 'h1', trackTitle: 'Nhạc' }]);
		const options = { mode: 'copy', database: 'music', backupDir: folder } as const;
		await movePlays(client, options);
		const [first] = days();
		first.plays.push({ t: 1, s: 1, l: 1 });
		const before = structuredClone(days());
		await new Promise(resolve => setTimeout(resolve, 5)); // The backup files are named after the time.
		await movePlays(client, options);
		assert.deepEqual(days(), before);
		assert.equal(songs().length, 2);
		assert.ok(!log.some(entry => entry.startsWith('drop')));

		const saved = (name: string) =>
			gunzipSync(readFileSync(join(folder, readdirSync(folder).find(file => file.startsWith(name))!)))
				.toString()
				.trim()
				.split('\n')
				.map(line => JSON.parse(line));
		assert.equal(saved('TrackPlay').length, 6);
		assert.equal(saved('PlayerHistory')[0].trackTitle, 'Nhạc');
	}));

test('old tables are deleted only when every play is in the new ones', t =>
	withFolder(t, async folder => {
		const { client, days, log } = fakeDatabase(history());
		const remove = { mode: 'delete-old', database: 'music', backupDir: folder } as const;
		await assert.rejects(movePlays(client, remove), /plays are not in PlayDay/);
		await movePlays(client, { ...remove, mode: 'copy' });
		const lost = days()[0].plays.pop();
		await assert.rejects(movePlays(client, remove), /1 plays are not in PlayDay/);
		assert.ok(!log.some(entry => entry.startsWith('drop')));
		days()[0].plays.push(lost);
		await movePlays(client, remove);
		assert.deepEqual(log.slice(-2), ['drop PlayerHistory', 'drop TrackPlay']);
	}));

test('nothing moves while an older version still saves plays', t =>
	withFolder(t, async folder => {
		const { client, log } = fakeDatabase([oldPlay(new Date().toISOString(), null, 1)]);
		await assert.rejects(movePlays(client, { mode: 'copy', database: 'music', backupDir: folder }), /last 15 minutes/);
		assert.deepEqual(log, []);
	}));
