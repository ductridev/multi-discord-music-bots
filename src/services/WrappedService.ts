import type { Prisma } from '@prisma/client';
import { prisma } from '../database/prisma';
import { T } from '../structures/I18n';
import Logger from '../structures/Logger';
import { dayOf } from '../utils/database/playDay';
import cron from 'node-cron';
import { Language } from '../types';
import {
	type Artist,
	type PlayRow,
	type Recap,
	type Song,
	type SongFan,
	WRAPPED_TIME_ZONE,
	computeWrapped,
	openWrappedYear,
	isFresh,
	sourceOf,
	toRecap,
	yearWindow,
} from '../utils/Wrapped';
import { type CardPerson, type WrappedPage, canWrite, drawCard } from '../utils/WrappedCards';

const logger = new Logger('Wrapped');

const RECAP_TTL_MS = 10 * 60_000;
const COMMUNITY_TTL_MS = 60 * 60_000;
const MAX_CARDS = 60;
const PREBUILD_PAUSE_MS = 20 * 3_600_000;

const FETCH_TIMEOUT_MS = 5_000;
const LOOKUP_BUDGET_MS = 6_000;
const LOOKUP_WORKERS = 8;
const BACKGROUND_WORKERS = 3;
const BACKGROUND_PAUSE_MS = 300;
const HOST_PAUSE_MS = 10 * 60_000;

const cache = new Map<string, { expires: number; value: Promise<unknown> }>();

/** Share one running or recent query between callers. Failures are not kept. */
function cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
	const now = Date.now();
	for (const [k, entry] of cache) if (entry.expires <= now) cache.delete(k);
	const hit = cache.get(key);
	if (hit) return hit.value as Promise<T>;
	const value = load();
	cache.set(key, { expires: now + ttl, value });
	value.catch(() => cache.delete(key));
	return value;
}

/** One document per play of the year, as `play`, with its start as `at`. Leaves out songs that the bot picked itself. */
const playsOf = (year: number, match: object) => {
	const { from, to } = yearWindow(year);
	const end = { $lt: { $date: to.toISOString() } };
	return [
		{ $match: { day: { $gte: { $date: new Date(dayOf(from.getTime())).toISOString() }, ...end }, autoplay: { $ne: true }, ...match } },
		{ $unwind: '$plays' },
		{ $project: { guildId: 1, botId: 1, playedBy: 1, songId: 1, play: '$plays', at: { $add: ['$day', '$plays.t'] } } },
		{ $match: { at: { $gte: { $date: from.toISOString() }, ...end } } },
	];
};

async function loadUser(userId: string, year: number) {
	const { from, to } = yearWindow(year);
	const [plays, commands, playlists] = await Promise.all([
		// Raw, because one person can have tens of thousands of plays.
		prisma.playDay.aggregateRaw({
			pipeline: [
				...playsOf(year, { playedBy: userId }),
				{
					$project: {
						_id: 0, g: '$guildId', b: '$botId', id: { $toString: '$songId' }, s: { $toDouble: '$at' },
						e: { $toDouble: { $add: ['$at', { $ifNull: ['$play.e', '$play.s'] }] } },
						l: { $ifNull: ['$play.l', 0] }, c: { $gte: ['$play.l', 0] },
					},
				},
			],
		}) as unknown as Promise<(Omit<PlayRow, 'u' | 't' | 'a' | 'd'> & { id: string })[]>,
		prisma.commandUsage.groupBy({
			by: ['commandName'],
			where: { userId, usedAt: { gte: from, lt: to } },
			_count: { _all: true },
		}),
		prisma.playlist.findMany({ where: { userId }, select: { tracks: true } }),
	]);

	const songs = await prisma.song.findMany({ where: { id: { in: [...new Set(plays.map((play) => play.id))] } } });
	const byId = new Map(songs.map((song) => [song.id, song]));
	const rows = plays.flatMap(({ id, ...play }) => {
		const song = byId.get(id);
		return song ? [{ ...play, u: song.url, t: song.title, a: song.author, d: song.duration }] : [];
	});

	return {
		stats: computeWrapped(rows),
		commands: commands
			.map((c) => ({ name: c.commandName, count: c._count._all }))
			.sort((a, b) => b.count - a.count),
		playlists: { count: playlists.length, songs: playlists.reduce((sum, p) => sum + countTracks(p.tracks), 0) },
	};
}

function countTracks(tracks: string | null): number {
	try {
		const parsed = JSON.parse(tracks ?? '[]');
		return Array.isArray(parsed) ? parsed.length : 0;
	} catch {
		return 0;
	}
}

async function loadCommunity(year: number) {
	const [bots, songs] = await Promise.all([
		prisma.botConfig.findMany({ select: { clientId: true, name: true } }),
		prisma.song.findMany({ select: { id: true, url: true } }),
	]);
	const urls = new Map(songs.map((song) => [song.id, song.url]));
	const groups = (await prisma.playDay.aggregateRaw({
		pipeline: [
			...playsOf(year, { playedBy: { $nin: bots.map((bot) => bot.clientId) } }),
			{ $match: { 'play.l': { $gt: 0 } } },
			{ $group: { _id: { u: '$songId', p: '$playedBy' }, n: { $sum: 1 }, f: { $min: { $toDouble: '$at' } } } },
			{ $project: { _id: 0, u: { $toString: '$_id.u' }, p: '$_id.p', n: 1, f: 1 } },
		],
	})) as unknown as (SongFan & { f: number })[];
	const fans = groups.map((group) => ({ ...group, u: urls.get(group.u) ?? group.u }));

	void preloadArtists(fans);
	return {
		fans,
		botNames: new Map(bots.map((bot) => [bot.clientId, bot.name])),
		historyStart: fans.reduce<number | null>((min, fan) => (min === null || fan.f < min ? fan.f : min), null),
	};
}

const getCommunityYear = (year: number) => cached(`community:${year}`, COMMUNITY_TTL_MS, () => loadCommunity(year));

async function buildRecap(userId: string, year: number): Promise<Recap> {
	const builtAt = Date.now();
	const [{ stats, commands, playlists }, community] = await Promise.all([loadUser(userId, year), getCommunityYear(year)]);
	const { known, pending } = await getArtists(stats.songs);
	const recap = toRecap({ ...community, userId, year, builtAt, stats, commands, playlists, known, artistsPending: pending > 0 });

	// Nothing to keep: everybody can ask, also people who never used a bot.
	if (!stats.plays) return recap;

	const row = { year, userId, builtAt: new Date(builtAt), data: recap as unknown as Prisma.InputJsonObject };
	const id = `${year}:${userId}`;
	await prisma.wrappedRecap
		.upsert({ where: { id }, create: { id, ...row }, update: row })
		.catch((error) => logger.warn('Could not save a recap:', error));
	return recap;
}

/** The saved recap. Built now only when there is none yet, or when it is older than a day. */
export const getRecap = (userId: string, year: number): Promise<Recap> =>
	cached(`recap:${userId}:${year}`, RECAP_TTL_MS, async () => {
		const saved = await prisma.wrappedRecap.findUnique({ where: { id: `${year}:${userId}` } });
		const recap = saved?.data as unknown as Recap | undefined;
		return recap && isFresh(recap, Date.now()) ? recap : buildRecap(userId, year);
	});

const cards = new Map<string, Promise<Buffer>>();

/** A drawn card. The last ones stay in memory, so turning pages or many requests draw each card once. */
export function getCard(page: WrappedPage, userId: string, recap: Recap, person: CardPerson, language: string, lang: string): Promise<Buffer> {
	const key = JSON.stringify([page, userId, recap.year, recap.builtAt, person, language]);
	const card =
		cards.get(key) ??
		(async () => {
			const t = (from: string) => (name: string, vars?: Record<string, string>) => T(from, `cmd.wrapped.${name}`, vars);
			const text = (await canWrite(t(language)(`titles.${page}`))) ? { t: t(language), lang } : { t: t(Language.EnglishUS), lang: 'en-US' };
			return await drawCard(page, recap, person, text);
		})();
	// Moves a used card to the end, so the oldest one goes first.
	cards.delete(key);
	cards.set(key, card);
	card.catch(() => cards.delete(key));
	if (cards.size > MAX_CARDS) cards.delete(cards.keys().next().value!);
	return card;
}

let prebuilding = false;

/** Build the recap of everybody who listened this year, one person at a time, while Wrapped is open. */
export async function prebuildRecaps(): Promise<void> {
	const now = Date.now();
	const year = openWrappedYear(now);
	if (!year || prebuilding) return;
	prebuilding = true;
	try {
		const saved = await prisma.wrappedRecap.findMany({ where: { year }, select: { userId: true, builtAt: true } });
		const yearEnd = yearWindow(year).to;
		// An early run after a restart must not repeat the work of the last night.
		const done = new Set(
			saved.filter(({ builtAt }) => builtAt >= yearEnd || now - builtAt.getTime() < PREBUILD_PAUSE_MS).map(({ userId }) => userId),
		);
		const { fans } = await getCommunityYear(year);
		const people = new Set([...fans.map((fan) => fan.p), ...saved.map((recap) => recap.userId)]);

		let built = 0;
		for (const userId of people) {
			if (done.has(userId)) continue;
			try {
				await buildRecap(userId, year);
				built++;
			} catch (error) {
				logger.warn('Could not build a recap:', error);
			}
		}
		logger.info(`Built ${built} recaps for ${year}`);
	} catch (error) {
		logger.error('Could not build the recaps:', error);
	} finally {
		prebuilding = false;
	}
}

/** Every night at 4:00, and once now for the first start and for nights when the bot was off. */
export function startWrappedScheduler(): void {
	cron.schedule('0 4 * * *', prebuildRecaps, { timezone: WRAPPED_TIME_ZONE });
	void prebuildRecaps();
}

/** `null`: try again later. No names: the platform has no public information about this link. */
type Lookup = Artist | null;

const NOTHING: Artist = { names: [], image: null };
const hostPausedUntil = new Map<string, number>();
const running = new Map<string, Promise<Lookup>>();
/** Links to look up in the background. The songs of people who are waiting come first. */
const wanted = new Set<string>();
const backlog = new Set<string>();
let backgroundWorkers = 0;

async function get(url: string): Promise<Response> {
	const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
	if (!response.ok) await response.body?.cancel();
	return response;
}

/** Ask the platform of a public song link who the artist is. */
export async function fetchArtist(url: string): Promise<Lookup> {
	const source = sourceOf(url);
	if ((hostPausedUntil.get(source) ?? 0) > Date.now()) return null;

	let endpoint: string;
	if (source === 'YouTube') endpoint = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`;
	else if (source === 'SoundCloud') endpoint = `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(url)}`;
	else if (source === 'Spotify') {
		const id = url.match(/track\/([A-Za-z0-9]+)/)?.[1];
		if (!id) return NOTHING;
		endpoint = `https://open.spotify.com/embed/track/${id}`;
	} else if (source === 'Apple Music') {
		const id = url.match(/[?&]i=(\d+)/)?.[1] ?? url.match(/\/(\d+)(?:\?|$)/)?.[1];
		if (!id) return NOTHING;
		endpoint = `https://itunes.apple.com/lookup?id=${id}`;
	} else return NOTHING;

	try {
		const response = await get(endpoint);
		if (response.status === 429) {
			hostPausedUntil.set(source, Date.now() + HOST_PAUSE_MS);
			return null;
		}
		// Deleted, private, or not embeddable: asking again will not help.
		if ([400, 401, 403, 404].includes(response.status)) return NOTHING;
		if (!response.ok) return null;

		if (source === 'Spotify') {
			const data = (await response.text()).match(/<script id="__NEXT_DATA__" type="application\/json">(.*?)<\/script>/s)?.[1];
			const entity = data && JSON.parse(data).props?.pageProps?.state?.data?.entity;
			if (!entity) return null;
			const images: { url: string; maxWidth?: number }[] = entity.visualIdentity?.image ?? [];
			return {
				names: (entity.artists ?? []).map((a: { name: string }) => a.name).filter(Boolean),
				image: [...images].sort((a, b) => (b.maxWidth ?? 0) - (a.maxWidth ?? 0))[0]?.url ?? null,
			};
		}
		const data: any = await response.json();
		if (source === 'Apple Music') {
			const track = data.results?.[0];
			return track?.artistName ? { names: [track.artistName], image: track.artworkUrl100 ?? null } : NOTHING;
		}
		const name = String(data.author_name ?? '').replace(/ - Topic$/, '').trim();
		const image: string | undefined = data.thumbnail_url;
		return { names: name ? [name] : [], image: image && !image.includes('placeholder') ? image : null };
	} catch {
		return null;
	}
}

function lookUp(url: string): Promise<Lookup> {
	const active = running.get(url);
	if (active) return active;
	const lookup = (async () => {
		const artist = await fetchArtist(url);
		if (artist) {
			await prisma.trackArtist
				.upsert({ where: { url }, create: { url, ...artist }, update: { ...artist } })
				.catch((error) => logger.warn('Could not save an artist:', error));
		}
		return artist;
	})().finally(() => running.delete(url));
	running.set(url, lookup);
	return lookup;
}

/** Slowly look up what did not fit into the time of one command. */
async function drainBacklog(): Promise<void> {
	if (backgroundWorkers >= BACKGROUND_WORKERS) return;
	backgroundWorkers++;
	try {
		for (;;) {
			const [url] = wanted.size ? wanted : backlog;
			if (!url) return;
			wanted.delete(url);
			backlog.delete(url);
			await lookUp(url);
			await new Promise((resolve) => setTimeout(resolve, BACKGROUND_PAUSE_MS).unref());
		}
	} finally {
		backgroundWorkers--;
	}
}

function startBackground(): void {
	for (let i = 0; i < BACKGROUND_WORKERS; i++) void drainBacklog();
}

/** Queue every song of the year, most played first, so most people find their artists ready. */
async function preloadArtists(fans: SongFan[]): Promise<void> {
	try {
		const plays = new Map<string, number>();
		for (const { u, n } of fans) plays.set(u, (plays.get(u) ?? 0) + n);
		for (const { url } of await prisma.trackArtist.findMany({ select: { url: true } })) plays.delete(url);
		for (const [url] of [...plays].sort((a, b) => b[1] - a[1])) backlog.add(url);
		startBackground();
	} catch (error) {
		logger.warn('Could not queue the artists:', error);
	}
}

/**
 * Artists for the songs, most played first. Known ones come from the database, the others are
 * looked up for a few seconds. The rest continues in the background, so a later call has more.
 */
async function getArtists(songs: Song[]): Promise<{ known: Map<string, Artist>; pending: number }> {
	const saved = await prisma.trackArtist.findMany({ where: { url: { in: songs.map((song) => song.url) } } });
	const known = new Map<string, Artist>(saved.map((a) => [a.url, { names: a.names, image: a.image }]));

	const missing = songs.filter((song) => !known.has(song.url)).map((song) => song.url);
	const deadline = Date.now() + LOOKUP_BUDGET_MS;
	let next = 0;
	await Promise.all(
		Array.from({ length: LOOKUP_WORKERS }, async () => {
			while (next < missing.length && Date.now() < deadline) {
				const url = missing[next++];
				const artist = await lookUp(url);
				if (artist) known.set(url, artist);
			}
		}),
	);

	const rest = missing.filter((url) => !known.has(url));
	for (const url of rest) wanted.add(url);
	startBackground();
	return { known, pending: rest.length };
}
