import { siteOf } from './sites';

/** One play of a song the user requested. Short names keep the query result small. */
export interface PlayRow {
	/** Guild id */
	g: string;
	/** Bot client id */
	b: string;
	/** Track URL */
	u: string;
	/** Track title */
	t: string;
	/** Artist or channel, only on rows that recorded it */
	a?: string | null;
	/** Start, ms since epoch */
	s: number;
	/** End, ms since epoch, missing on many rows */
	e?: number | null;
	/** Track length in seconds */
	d: number;
	/** People in the voice channel */
	l: number;
	/** The head count includes people who left during the song. Older rows only have the count at its end */
	c?: boolean;
}

/** How often one person requested one song, over all servers and bots. */
export interface SongFan {
	u: string;
	p: string;
	n: number;
}

export interface Artist {
	names: string[];
	image: string | null;
}

export interface Song {
	url: string;
	title: string;
	author: string | null;
	plays: number;
	seconds: number;
}

export type Persona = 'newcomer' | 'night_owl' | 'early_bird' | 'repeater' | 'explorer' | 'weekender' | 'all_rounder';

const TZ_OFFSET_MS = 7 * 3_600_000;
export const WRAPPED_TIME_ZONE = 'Asia/Ho_Chi_Minh';
/** Plays were not recorded before this year. */
export const FIRST_WRAPPED_YEAR = 2026;

const MAX_PLAY_SECONDS = 4 * 3600;
const SESSION_GAP_MS = 15 * 60_000;
const DAY_MS = 86_400_000;

const local = (ms: number) => new Date(ms + TZ_OFFSET_MS);
export const localYear = (now: number) => local(now).getUTCFullYear();

/**
 * Wrapped is open from 15 December to the end of February. Gives the year that it looks back on
 * then, or `null` while it is closed.
 */
export function openWrappedYear(now: number): number | null {
	const date = local(now);
	const month = date.getUTCMonth();
	const year = month < 2 ? date.getUTCFullYear() - 1 : date.getUTCFullYear();
	const open = month < 2 || (month === 11 && date.getUTCDate() >= 15);
	return open && year >= FIRST_WRAPPED_YEAR ? year : null;
}

export function yearWindow(year: number): { from: Date; to: Date } {
	return {
		from: new Date(Date.UTC(year, 0, 1) - TZ_OFFSET_MS),
		to: new Date(Date.UTC(year + 1, 0, 1) - TZ_OFFSET_MS),
	};
}

export const sourceOf = (url: string): string => siteOf(url)?.name ?? 'Other';

const add = <K>(map: Map<K, number>, key: K, n: number) => map.set(key, (map.get(key) ?? 0) + n);
const ranked = <K>(map: Map<K, number>) => [...map].sort((a, b) => b[1] - a[1]);

/**
 * Turn all plays of one user into the numbers on the cards.
 *
 * A play counts when somebody was in the voice channel. If that is true for none of
 * them, all plays count, so the user still gets a result (`countsEmptyRooms`).
 */
export function computeWrapped(allRows: PlayRow[]) {
	const rows = [...allRows].sort((a, b) => a.s - b.s);
	const playerOf = (row: PlayRow) => `${row.g}:${row.b}`;

	const lengthOf = (row: PlayRow) => (row.d > 0 ? Math.min(row.d, MAX_PLAY_SECONDS) : MAX_PLAY_SECONDS);

	// Many plays have no end time. The song then ran to its end or until the next one in the same player.
	const ends = new Map<PlayRow, number>();
	const nextStart = new Map<string, number>();
	for (let i = rows.length - 1; i >= 0; i--) {
		const row = rows[i];
		const next = nextStart.get(playerOf(row));
		const unknownLength = row.d <= 0 && next === undefined;
		ends.set(row, row.e ?? Math.min(next ?? Infinity, unknownLength ? row.s : row.s + lengthOf(row) * 1000));
		nextStart.set(playerOf(row), row.s);
	}

	// Older rows hold the head count at the end of the song. A 0 right after a song
	// that people heard means they left during this one, so it was heard too.
	const previous = new Map<string, PlayRow>();
	const heard = rows.filter((row) => {
		const before = previous.get(playerOf(row));
		previous.set(playerOf(row), row);
		return row.l > 0 || (!row.c && !!before && before.l > 0 && row.s - ends.get(before)! < 60_000);
	});
	const countsEmptyRooms = heard.length === 0 && rows.length > 0;

	const secondsOf = (row: PlayRow) =>
		Math.max(0, Math.min(lengthOf(row), (ends.get(row)! - row.s) / 1000));

	const songs = new Map<string, Song>();
	const days = new Map<string, number>();
	const songDays = new Map<string, number>();
	const guilds = new Map<string, number>();
	const bots = new Map<string, number>();
	const sources = new Map<string, number>();
	const monthSongs = Array.from({ length: 12 }, () => new Map<string, number>());
	const months = Array.from({ length: 12 }, () => ({ plays: 0, seconds: 0, topUrl: null as string | null }));
	const hours = new Array<number>(24).fill(0);
	const weekdays = new Array<number>(7).fill(0);
	let plays = 0;
	let seconds = 0;
	let skipped = 0;
	let listeners = 0;
	let crowd: PlayRow | null = null;
	let session = { start: 0, end: 0, seconds: 0 };
	let longestSession = session;

	const counted = countsEmptyRooms ? rows : heard;
	for (const row of counted) {
		const played = secondsOf(row);
		const date = local(row.s);
		const day = date.toISOString().slice(0, 10);
		const month = date.getUTCMonth();

		const song = songs.get(row.u) ?? { url: row.u, title: row.t, author: null, plays: 0, seconds: 0 };
		song.plays++;
		song.seconds += played;
		song.author ??= row.a ?? null;
		songs.set(row.u, song);

		plays++;
		seconds += played;
		add(days, day, 1);
		add(songDays, `${day} ${row.u}`, 1);
		add(guilds, row.g, 1);
		add(bots, row.b, 1);
		add(sources, sourceOf(row.u), 1);
		add(monthSongs[month], row.u, 1);
		months[month].plays++;
		months[month].seconds += played;
		hours[date.getUTCHours()] += played;
		weekdays[(date.getUTCDay() + 6) % 7] += played;

		if (played < 30 && row.d >= 60) skipped++;
		listeners += row.l;
		if (!crowd || row.l > crowd.l) crowd = row;

		const end = row.s + played * 1000;
		session = session.start && row.s - session.end <= SESSION_GAP_MS
			? { start: session.start, end: Math.max(session.end, end), seconds: session.seconds + played }
			: { start: row.s, end, seconds: played };
		if (session.seconds > longestSession.seconds) longestSession = session;
	}
	months.forEach((month, i) => {
		month.topUrl = ranked(monthSongs[i])[0]?.[0] ?? null;
	});

	const dayList = [...days.keys()].sort();
	let streak = 0;
	let run = 0;
	dayList.forEach((day, i) => {
		run = i && Date.parse(day) - Date.parse(dayList[i - 1]) === DAY_MS ? run + 1 : 1;
		streak = Math.max(streak, run);
	});

	const [repeat] = ranked(songDays);
	const [biggestDay] = ranked(days);
	const first = counted[0] ?? null;

	return {
		plays,
		seconds,
		songs: [...songs.values()].sort((a, b) => b.plays - a.plays || b.seconds - a.seconds),
		activeDays: days.size,
		streak,
		first: first && { url: first.u, title: first.t, at: first.s },
		biggestDay: biggestDay ? { day: biggestDay[0], plays: biggestDay[1] } : null,
		repeat: repeat && repeat[1] > 1
			? { day: repeat[0].slice(0, 10), url: repeat[0].slice(11), plays: repeat[1] }
			: null,
		longestSession: longestSession.start
			// Two bots can play at the same time, but a session is never longer than the time that passed.
			? { at: longestSession.start, seconds: Math.min(longestSession.seconds, (longestSession.end - longestSession.start) / 1000) }
			: null,
		months,
		hours,
		weekdays,
		guilds: ranked(guilds),
		bots: ranked(bots),
		sources: ranked(sources),
		skipped,
		crowd: crowd && crowd.l > 1 ? { people: crowd.l, url: crowd.u, title: crowd.t } : null,
		averageListeners: plays ? listeners / plays : 0,
		emptyRoomPlays: rows.length - heard.length,
		countsEmptyRooms,
	};
}

export type WrappedStats = ReturnType<typeof computeWrapped>;

/** Too few plays or days for the rankings to say much about the person. */
export const isThin = (stats: WrappedStats) => stats.countsEmptyRooms || stats.plays < 30 || stats.activeDays < 5;

export function personaOf(stats: WrappedStats): Persona {
	if (stats.plays < 10) return 'newcomer';
	const share = (part: number[]) => part.reduce((a, b) => a + b, 0) / (stats.seconds || 1);
	if (share([...stats.hours.slice(22), ...stats.hours.slice(0, 5)]) >= 0.4) return 'night_owl';
	if (share(stats.hours.slice(5, 11)) >= 0.35) return 'early_bird';
	if (stats.songs[0].plays / stats.plays >= 0.15) return 'repeater';
	if (stats.songs.length / stats.plays >= 0.7) return 'explorer';
	if (share(stats.weekdays.slice(5)) >= 0.5) return 'weekender';
	return 'all_rounder';
}

/** Place of the user among all requesters, their place as a fan of their top song, and songs nobody else requested. */
export function compareWithOthers(fans: SongFan[], userId: string, stats: WrappedStats) {
	const totals = new Map<string, number>();
	const people = new Map<string, number>();
	const topUrl = stats.songs[0]?.url;
	const topSongFans = new Map<string, number>();
	for (const { u, p, n } of fans) {
		add(totals, p, n);
		add(people, u, 1);
		if (u === topUrl) add(topSongFans, p, n);
	}
	const place = (scores: Map<string, number>) => {
		const own = scores.get(userId);
		if (!own) return null;
		let rank = 1;
		for (const n of scores.values()) if (n > own) rank++;
		return { rank, total: scores.size };
	};
	return {
		place: place(totals),
		topSongFan: place(topSongFans),
		// The shared numbers can be a little older than the user's own, so an unknown song is theirs alone too.
		onlyMine: stats.countsEmptyRooms ? [] : stats.songs.filter((song) => (people.get(song.url) ?? 1) <= 1),
	};
}

/** Rank artists by plays. `coverage` is the share of plays with a known artist, from 0 to 1. */
export function rankArtists(songs: Song[], known: Map<string, Artist>) {
	const artists = new Map<string, { name: string; plays: number; seconds: number; songs: number; topUrl: string }>();
	let covered = 0;
	let total = 0;
	for (const song of songs) {
		total += song.plays;
		const found = known.get(song.url)?.names ?? [];
		const names = found.length ? found : song.author ? [song.author] : [];
		if (names.length) covered += song.plays;
		for (const name of new Set(names)) {
			const key = name.toLowerCase();
			const artist = artists.get(key) ?? { name, plays: 0, seconds: 0, songs: 0, topUrl: song.url };
			artist.plays += song.plays;
			artist.seconds += song.seconds;
			artist.songs++;
			artists.set(key, artist);
		}
	}
	return {
		artists: [...artists.values()].sort((a, b) => b.plays - a.plays || b.seconds - a.seconds),
		coverage: total ? covered / total : 0,
	};
}

export interface RecapSong {
	url: string;
	title: string;
	plays: number;
	seconds: number;
	image: string | null;
}

/** Everything the cards show. Small enough to be saved for every person. */
export interface Recap {
	year: number;
	/** ms since epoch */
	builtAt: number;
	/** Some artists were not looked up yet */
	artistsPending: boolean;
	persona: Persona;
	thin: boolean;
	countsEmptyRooms: boolean;
	/** First recorded play of anybody, only when that is after the start of the year */
	historyStart: number | null;
	plays: number;
	seconds: number;
	songCount: number;
	artistCount: number;
	artistCoverage: number;
	activeDays: number;
	streak: number;
	place: { rank: number; total: number } | null;
	songs: RecapSong[];
	topSongFan: { rank: number; total: number } | null;
	repeat: { day: string; url: string; title: string; plays: number } | null;
	onlyMine: { count: number; songs: { url: string; title: string }[] };
	artists: { name: string; plays: number; seconds: number; songs: number; image: string | null }[];
	first: { url: string; title: string; at: number } | null;
	biggestDay: { day: string; plays: number } | null;
	longestSession: { at: number; seconds: number } | null;
	months: { plays: number; seconds: number; top: { url: string; title: string } | null }[];
	/** Seconds listened */
	hours: number[];
	weekdays: number[];
	guilds: [id: string, plays: number][];
	bots: { name: string; plays: number }[];
	sources: [name: string, plays: number][];
	averageListeners: number;
	skipped: number;
	emptyRoomPlays: number;
	crowd: { people: number; url: string; title: string } | null;
	commands: { total: number; top: { name: string; count: number }[] };
	playlists: { count: number; songs: number };
}

export const RECAP_TOP = 10;
export const NIGHT_HOURS = [22, 23, 0, 1, 2, 3, 4];

/** Cover of a song. YouTube has one for every video, so it needs no lookup. */
export function coverOf(url: string, known: Map<string, Artist>): string | null {
	const video = sourceOf(url) === 'YouTube' && url.match(/(?:[?&]v=|youtu\.be\/|\/shorts\/)([\w-]{11})/)?.[1];
	return video ? `https://i.ytimg.com/vi/${video}/hqdefault.jpg` : (known.get(url)?.image ?? null);
}

export function toRecap(input: {
	userId: string;
	year: number;
	builtAt: number;
	stats: WrappedStats;
	fans: SongFan[];
	historyStart: number | null;
	botNames: Map<string, string>;
	known: Map<string, Artist>;
	artistsPending: boolean;
	commands: { name: string; count: number }[];
	playlists: { count: number; songs: number };
}): Recap {
	const { stats, known, year } = input;
	const { artists, coverage } = rankArtists(stats.songs, known);
	const others = compareWithOthers(input.fans, input.userId, stats);
	const titles = new Map(stats.songs.map((song) => [song.url, song.title]));
	const link = (url: string) => ({ url, title: titles.get(url) ?? '?' });
	const { historyStart } = input;

	return {
		year,
		builtAt: input.builtAt,
		artistsPending: input.artistsPending,
		persona: personaOf(stats),
		thin: isThin(stats),
		countsEmptyRooms: stats.countsEmptyRooms,
		historyStart: historyStart && historyStart - yearWindow(year).from.getTime() > DAY_MS ? historyStart : null,
		plays: stats.plays,
		seconds: stats.seconds,
		songCount: stats.songs.length,
		artistCount: artists.length,
		artistCoverage: coverage,
		activeDays: stats.activeDays,
		streak: stats.streak,
		place: others.place,
		songs: stats.songs.slice(0, RECAP_TOP).map(({ url, title, plays, seconds }) => ({ url, title, plays, seconds, image: coverOf(url, known) })),
		topSongFan: others.topSongFan,
		repeat: stats.repeat && { ...stats.repeat, ...link(stats.repeat.url) },
		onlyMine: { count: others.onlyMine.length, songs: others.onlyMine.slice(0, 3).map((song) => link(song.url)) },
		artists: artists.slice(0, RECAP_TOP).map(({ topUrl, ...artist }) => ({ ...artist, image: coverOf(topUrl, known) })),
		first: stats.first,
		biggestDay: stats.biggestDay,
		longestSession: stats.longestSession,
		months: stats.months.map(({ plays, seconds, topUrl }) => ({ plays, seconds, top: topUrl ? link(topUrl) : null })),
		hours: stats.hours,
		weekdays: stats.weekdays,
		guilds: stats.guilds,
		bots: stats.bots.slice(0, 5).map(([id, plays]) => ({ name: input.botNames.get(id) ?? '?', plays })),
		sources: stats.sources,
		averageListeners: stats.averageListeners,
		skipped: stats.skipped,
		emptyRoomPlays: stats.emptyRoomPlays,
		crowd: stats.crowd,
		commands: {
			total: input.commands.reduce((sum, command) => sum + command.count, 0),
			top: input.commands.slice(0, 8),
		},
		playlists: input.playlists,
	};
}

const MAX_AGE_MS = 26 * 3_600_000;
const PENDING_MAX_AGE_MS = 10 * 60_000;

/** A recap is built once a day. After the year is over, the first complete one stays. */
export function isFresh(recap: Recap, now: number): boolean {
	if (recap.artistsPending) return now - recap.builtAt < PENDING_MAX_AGE_MS;
	return recap.builtAt >= yearWindow(recap.year).to.getTime() || now - recap.builtAt < MAX_AGE_MS;
}
