import { createHash } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';

export interface SongInfo {
	url: string;
	title: string;
	author?: string;
	isrc?: string;
	source: string;
	/** Whole seconds, rounded down. */
	duration: number;
}

/** Who played where. Together with the song and the day it makes a PlayDay row. */
export interface PlayContext {
	guildId: string;
	botId: string;
	playedBy: string;
	autoplay: boolean;
}

/** See the type Play in schema.prisma. */
export interface PlayEntry {
	t: number;
	s?: number;
	e?: number;
	l?: number;
}

const DAY_MS = 86_400_000;

/** 00:00 UTC of the day a play belongs to. */
export const dayOf = (instant: number) => Math.floor(instant / DAY_MS) * DAY_MS;

/** An ObjectId that is always the same for the same parts. Makes a row unique without another index. */
const idOf = (...parts: unknown[]) => createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 24);

export const songIdOf = (url: string) => idOf(url);

/** Time really played, never more than the song has. An unknown length has no limit. */
export function playedMs(ms: number, durationSeconds: number): number {
	// The length is rounded down, so a complete play can be almost a second longer.
	return Math.round(Math.max(0, Math.min(ms, durationSeconds > 0 ? durationSeconds * 1000 + 999 : Infinity)));
}

/** Update that adds plays to their row. Running it again changes nothing. */
export function addPlays(context: PlayContext, song: Pick<SongInfo, 'url' | 'source'>, day: number, plays: PlayEntry[]) {
	const { guildId, botId, playedBy, autoplay } = context;
	return {
		q: { _id: { $oid: idOf(guildId, botId, playedBy, autoplay, song.url, day) } },
		u: {
			$setOnInsert: {
				day: { $date: new Date(day).toISOString() },
				guildId,
				botId,
				playedBy,
				songId: { $oid: songIdOf(song.url) },
				source: song.source,
				...(autoplay && { autoplay }),
			},
			$addToSet: { plays: { $each: plays } },
		},
		upsert: true,
	};
}

/** Runs updates in one command. MongoDB reports failed ones in the result, so they are thrown here. */
export async function runUpdates(prisma: Pick<PrismaClient, '$runCommandRaw'>, collection: 'PlayDay' | 'Song', updates: object[]) {
	const result = await prisma.$runCommandRaw({ update: collection, updates: updates as any, ordered: false });
	const [error] = (result.writeErrors ?? []) as { errmsg?: string }[];
	if (error) throw new Error(`Saving to ${collection} failed: ${error.errmsg}`);
}
