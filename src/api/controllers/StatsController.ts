import type { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { activeBots } from '../../index';
import type Lavamusic from '../../structures/Lavamusic';
import Logger from '../../structures/Logger';
import { dayOf } from '../../utils/database/playDay';
import { bucketStarts, fillBuckets, periodRange, rawDate, rawNumber, type TimePeriod } from './statsPeriods';

export interface StatsQuery {
	period: TimePeriod;
	guildId?: string;
	/** IANA zone, already validated. */
	tz: string;
}

type RawRow = Record<string, unknown>;

const CACHE_MS = 60_000;
const CACHE_ENTRIES = 200;
const LIST_LENGTH = 10;

const HISTORY_ROW_MS = 60 * 60_000;
const HISTORY_CHECK_MS = 5 * 60_000;

const logger = new Logger('StatsController');

const cache = new Map<string, { expires: number; value: Promise<unknown> }>();

/** Shares one result, also between requests that arrive while it is still loading. */
function cached<T>(key: string, load: () => Promise<T>, lifetime = CACHE_MS): Promise<T> {
	const hit = cache.get(key);
	if (hit && hit.expires > Date.now()) return hit.value as Promise<T>;

	const value = load();
	cache.delete(key);
	if (cache.size >= CACHE_ENTRIES) cache.delete(cache.keys().next().value!);
	const entry = { expires: Date.now() + lifetime, value };
	cache.set(key, entry);
	value.catch(() => {
		if (cache.get(key) === entry) cache.delete(key);
	});
	return value;
}

const statsKey = (name: string, { period, guildId, tz }: StatsQuery) => [name, period, guildId ?? '', tz].join('|');

const isoDate = (instant: number) => ({ $date: new Date(instant).toISOString() });

const between = (start: number, end: number) => ({ $gte: isoDate(start), $lt: isoDate(end) });

async function aggregate(pipeline: object[]): Promise<RawRow[]> {
	return (await prisma.playDay.aggregateRaw({
		pipeline: pipeline as Prisma.InputJsonObject[],
	})) as unknown as RawRow[];
}

/**
 * Runs the stages on the plays of a period, one document per play. Plays in empty 24/7 rooms are
 * included: they have `heard` 0, and no `listeners` and `seconds`.
 */
function aggregatePlays(
	{ period, guildId, tz }: StatsQuery,
	stages: object[],
	{ match = {}, range = periodRange(period, tz) }: { match?: object; range?: { start: number | null; end: number } } = {},
): Promise<RawRow[]> {
	const { start, end } = range;
	const ifHeard = (value: unknown) => ({ $cond: [{ $gt: ['$plays.l', 0] }, value, 0] });
	return aggregate([
		{ $match: { ...(start !== null && { day: between(dayOf(start), end) }), ...(guildId && { guildId }), ...match } },
		{ $unwind: '$plays' },
		{
			$project: {
				guildId: 1,
				playedBy: 1,
				songId: 1,
				source: 1,
				startedAt: { $add: ['$day', '$plays.t'] },
				heard: ifHeard(1),
				listeners: ifHeard('$plays.l'),
				seconds: ifHeard({ $divide: [{ $ifNull: ['$plays.s', 0] }, 1000] }),
			},
		},
		...(start === null ? [] : [{ $match: { startedAt: between(start, end) } }]),
		...stages,
	]);
}

/** The ten largest groups by plays, with the plays that somebody heard and the seconds listened. */
const topBy = (field: string) => [
	{ $group: { _id: field, plays: { $sum: 1 }, heard: { $sum: '$heard' }, seconds: { $sum: '$seconds' } } },
	{ $sort: { plays: -1, heard: -1, _id: 1 } },
	{ $limit: LIST_LENGTH },
];

const playTotals = (row: RawRow) => ({
	plays: rawNumber(row.plays),
	heard: rawNumber(row.heard),
	seconds: Math.round(rawNumber(row.seconds)),
});

/** Every guild once, however many bots are in it. */
function uniqueGuilds() {
	return new Map(activeBots.flatMap(bot => bot.guilds.cache.map(guild => [guild.id, guild] as const)));
}

const players = () => activeBots.flatMap(bot => [...(bot.manager?.players.values() ?? [])]);

async function findUser(userId: string) {
	for (const bot of activeBots) {
		const user = bot.users.cache.get(userId);
		if (user) return user;
	}
	return (await activeBots.find(bot => bot.isReady())?.users.fetch(userId).catch(() => null)) ?? null;
}

/** Plays of every bot, removed ones included. Reads the whole collection, so it is kept longer. */
function playsByBot() {
	return cached(
		'playsByBot',
		async () => {
			const rows = await aggregate([{ $group: { _id: '$botId', plays: { $sum: { $size: '$plays' } } } }]);
			return new Map(rows.map(row => [String(row._id), rawNumber(row.plays)]));
		},
		10 * CACHE_MS,
	);
}

const describeBot = (bot: Lavamusic) => ({
	clientId: bot.childEnv.clientId,
	name: bot.childEnv.name || bot.user?.username || bot.childEnv.clientId,
	guildCount: bot.guilds.cache.size,
	userCount: bot.guilds.cache.reduce((sum, guild) => sum + guild.memberCount, 0),
	playerCount: bot.manager?.players.size ?? 0,
	uptime: Math.floor((bot.uptime ?? 0) / 1000),
	ping: bot.ws.ping >= 0 ? Math.round(bot.ws.ping) : null,
});

let historyTimer: NodeJS.Timeout | undefined;
let cpuMeasured = { cpu: 0, uptime: 0 };

/** CPU time of this process since the previous call, in percent of one core. */
function cpuPercent(): number {
	const { user, system } = process.cpuUsage();
	const now = { cpu: (user + system) / 1_000_000, uptime: process.uptime() };
	const percent = ((now.cpu - cpuMeasured.cpu) / (now.uptime - cpuMeasured.uptime)) * 100;
	cpuMeasured = now;
	return Math.round(percent * 10) / 10;
}

/** Writes a BotStats row for every online bot whose last one is an hour old. */
async function recordHistory(): Promise<void> {
	try {
		const bots = activeBots.filter(bot => bot.isReady()).map(describeBot);
		const recent = await prisma.botStats.findMany({
			where: {
				clientId: { in: bots.map(bot => bot.clientId) },
				// Half a check less than an hour, or a row written slightly late would delay the next by a full check.
				timestamp: { gt: new Date(Date.now() - HISTORY_ROW_MS + HISTORY_CHECK_MS / 2) },
			},
			select: { clientId: true },
		});
		const done = new Set(recent.map(row => row.clientId));
		const due = bots.filter(bot => !done.has(bot.clientId));
		if (!due.length) return;

		const plays = await playsByBot();
		const memory = process.memoryUsage().heapUsed / 1024 / 1024;
		const cpu = cpuPercent();
		await prisma.botStats.createMany({
			data: due.map(({ clientId, guildCount, playerCount, uptime, ping }) => ({
				clientId,
				guildCount,
				playerCount,
				totalPlays: plays.get(clientId) ?? 0,
				uptime,
				memory,
				cpu,
				latency: ping ?? -1,
			})),
		});
	} catch (error) {
		logger.error('Failed to record the hourly bot statistics:', error);
	}
}

/** Plays, heard plays and head count per time bucket. */
function playBuckets(query: StatsQuery) {
	return cached(statsKey('buckets', query), async () => {
		const range = periodRange(query.period, query.tz);
		let { start } = range;
		if (start === null) {
			const first = await prisma.playDay.findFirst({
				where: { guildId: query.guildId },
				orderBy: { day: 'asc' },
				select: { day: true },
			});
			if (!first) return { starts: [], rows: [] };
			start = first.day.getTime();
		}

		const starts = bucketStarts(start, range.end, range.unit, query.tz);
		// Bucket limits come from one place, so MongoDB and the gap filling cannot disagree. The range
		// repeats here because it is measured again after the query above.
		const rows = await aggregatePlays(
			query,
			[
				{
					$bucket: {
						groupBy: '$startedAt',
						boundaries: [...starts, range.end].map(isoDate),
						output: { plays: { $sum: 1 }, heard: { $sum: '$heard' }, listeners: { $sum: '$listeners' } },
					},
				},
			],
			{ range: { start: starts[0], end: range.end } },
		);
		return { starts, rows };
	});
}

async function bucketChart(query: StatsQuery, field: 'plays' | 'listeners') {
	const { starts, rows } = await playBuckets(query);
	const values = new Map(
		rows.map(row => {
			// Listeners are the average of the plays that somebody heard.
			const value = field === 'plays' ? rawNumber(row.plays) : rawNumber(row.listeners) / (rawNumber(row.heard) || 1);
			return [rawDate(row._id), Math.round(value * 10) / 10];
		}),
	);
	return fillBuckets(starts, values);
}

/** Seconds listened per local hour or weekday, in which the play started. */
async function secondsBy(query: StatsQuery, operator: '$hour' | '$isoDayOfWeek', keys: number[]) {
	const rows = await aggregatePlays(query, [
		{
			$group: {
				_id: { [operator]: { date: '$startedAt', timezone: query.tz } },
				seconds: { $sum: '$seconds' },
			},
		},
	]);
	const values = new Map(rows.map(row => [rawNumber(row._id), Math.round(rawNumber(row.seconds))]));
	return keys.map(key => ({ key, seconds: values.get(key) ?? 0 }));
}

/** Failures are thrown, so the API answers with an error instead of empty data. */
export class StatsController {
	static async getOverview() {
		const [totalBots, plays] = await Promise.all([
			cached('totalBots', () => prisma.botConfig.count()),
			playsByBot(),
		]);
		const guilds = [...uniqueGuilds().values()];
		const allPlayers = players();
		const playingPlayers = allPlayers.filter(player => player.queue.current).length;
		return {
			onlineBots: activeBots.filter(bot => bot.isReady()).length,
			totalBots,
			totalServers: guilds.length,
			totalMembers: guilds.reduce((sum, guild) => sum + guild.memberCount, 0),
			playingPlayers,
			idlePlayers: allPlayers.length - playingPlayers,
			totalPlays: [...plays.values()].reduce((sum, count) => sum + count, 0),
		};
	}

	static getBots() {
		return activeBots.map(describeBot);
	}

	/** Recorded BotStats rows of the last days, oldest first. */
	static getHistory(days: number, clientId?: string) {
		return prisma.botStats.findMany({
			where: { clientId, timestamp: { gte: new Date(Date.now() - days * 24 * 60 * 60_000) } },
			orderBy: { timestamp: 'asc' },
		});
	}

	/** Starts the hourly BotStats rows. Checks more often, so a restart or a late login moves nothing. */
	static startRecording() {
		StatsController.stopRecording();
		historyTimer = setInterval(recordHistory, HISTORY_CHECK_MS);
		void recordHistory();
	}

	static stopRecording() {
		clearInterval(historyTimer);
		historyTimer = undefined;
	}

	static getServers() {
		return [...uniqueGuilds().values()]
			.map(guild => ({
				guildId: guild.id,
				guildName: guild.name,
				guildIcon: guild.iconURL({ extension: 'png', size: 64 }),
				memberCount: guild.memberCount,
			}))
			.sort((a, b) => b.memberCount - a.memberCount);
	}

	static getPlaysChart(query: StatsQuery) {
		return bucketChart(query, 'plays');
	}

	static getListenersChart(query: StatsQuery) {
		return bucketChart(query, 'listeners');
	}

	static getSourcesChart(query: StatsQuery) {
		return cached(statsKey('sources', query), async () => {
			const rows = await aggregatePlays(query, [
				{ $group: { _id: '$source', count: { $sum: 1 } } },
				{ $sort: { count: -1, _id: 1 } },
			]);
			return rows.map(row => ({ source: String(row._id), count: rawNumber(row.count) }));
		});
	}

	static getHoursChart(query: StatsQuery) {
		return cached(statsKey('hours', query), async () => {
			const rows = await secondsBy(query, '$hour', Array.from({ length: 24 }, (_, hour) => hour));
			return rows.map(({ key, seconds }) => ({ hour: key, seconds }));
		});
	}

	static getWeekdaysChart(query: StatsQuery) {
		return cached(statsKey('weekdays', query), async () => {
			const rows = await secondsBy(query, '$isoDayOfWeek', [1, 2, 3, 4, 5, 6, 7]);
			return rows.map(({ key, seconds }) => ({ weekday: key, seconds }));
		});
	}

	static getTopTracks(query: StatsQuery) {
		return cached(statsKey('tracks', query), async () => {
			const rows = await aggregatePlays(query, topBy('$songId'));
			const ids = rows.map(row => (row._id as { $oid: string }).$oid);
			const songs = new Map((await prisma.song.findMany({ where: { id: { in: ids } } })).map(song => [song.id, song]));
			return rows.flatMap((row, index) => {
				const song = songs.get(ids[index]);
				return song ? [{ title: song.title, url: song.url, source: song.source, ...playTotals(row) }] : [];
			});
		});
	}

	static getTopRequesters(query: StatsQuery) {
		return cached(statsKey('requesters', query), async () => {
			const bots = await prisma.botConfig.findMany({ select: { clientId: true } });
			// Autoplay tracks carry the person whose song they follow, but nobody requested them.
			const rows = await aggregatePlays(query, topBy('$playedBy'), {
				match: { playedBy: { $nin: bots.map(bot => bot.clientId) }, autoplay: { $ne: true } },
			});
			return Promise.all(
				rows.map(async row => {
					const userId = String(row._id);
					const user = await findUser(userId);
					return { userId, username: user?.username ?? null, avatar: user?.avatar ?? null, ...playTotals(row) };
				}),
			);
		});
	}

	static getTopCommands(query: StatsQuery) {
		return cached(statsKey('commands', query), async () => {
			const { start, end } = periodRange(query.period, query.tz);
			const rows = (await prisma.commandUsage.aggregateRaw({
				pipeline: [
					{
						$match: {
							...(start !== null && { usedAt: between(start, end) }),
							...(query.guildId && { guildId: query.guildId }),
						},
					},
					{ $group: { _id: '$commandName', count: { $sum: 1 } } },
					{ $sort: { count: -1, _id: 1 } },
					{ $limit: LIST_LENGTH },
				] as unknown as Prisma.InputJsonObject[],
			})) as unknown as RawRow[];
			return rows.map(row => ({ name: String(row._id), count: rawNumber(row.count) }));
		});
	}

	static getTopServers(query: StatsQuery) {
		return cached(statsKey('servers', query), async () => {
			const rows = await aggregatePlays(query, topBy('$guildId'));
			const guilds = uniqueGuilds();
			return rows.map(row => {
				const guildId = String(row._id);
				return { guildId, guildName: guilds.get(guildId)?.name ?? null, ...playTotals(row) };
			});
		});
	}
}
