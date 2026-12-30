import { setTimeout as wait } from 'node:timers/promises';
import type { Player, Track } from 'lavalink-client';
import { prisma } from '../../database/prisma';
import type Lavamusic from '../../structures/Lavamusic';
import type { Requester } from '../../types';
import { siteOf } from '../sites';
import { countListeners, getOpenPlay, setOpenPlay, type OpenPlay } from './openPlay';
import { addPlays, dayOf, playedMs, runUpdates, songIdOf, type SongInfo } from './playDay';

// Live streams report a length far above what the Int column holds.
const MAX_DURATION_MS = 2147483647;

const SAVE_ATTEMPTS = 3;
const RETRY_MS = 5_000;

/** Links whose details were saved since the start, so a song in a loop is not saved again and again. */
const savedSongs = new Set<string>();

/** Remembers what plays now. It is saved when it ends, see finishPlay. */
export function startPlay(client: Lavamusic, player: Player, track: Track): void {
	const open = getOpenPlay(player);
	// The same track sent again after a node reconnect or a restart is still the same play.
	if (open?.identifier === track.info.identifier) {
		delete open.carried;
		return;
	}

	const { info } = track;
	const play: OpenPlay = {
		identifier: info.identifier,
		startedAt: Date.now(),
		context: {
			guildId: player.guildId,
			botId: client.childEnv.clientId,
			playedBy: (track.requester as Requester | undefined)?.id || client.childEnv.clientId,
			autoplay: track.pluginInfo?.clientData?.fromAutoplay === true,
		},
		song: {
			url: info.uri ?? '',
			title: info.title,
			author: info.author || undefined,
			isrc: info.isrc || undefined,
			// One plugin plays many sites under this one name.
			source: (info.sourceName as string) === 'vuiz' ? (siteOf(info.uri ?? '')?.id ?? info.sourceName) : info.sourceName,
			duration: Math.floor(Math.min(Math.max(info.duration || 0, 0), MAX_DURATION_MS) / 1000),
		},
		listeners: countListeners(client.guilds.cache.get(player.guildId), player.voiceChannelId),
	};
	setOpenPlay(player, play);
}

/**
 * Saves the open play, also when the room was empty (24/7 mode).
 * Does nothing when an earlier event already closed the play.
 */
export async function finishPlay(client: Lavamusic, player: Player, endReason: string): Promise<void> {
	const play = getOpenPlay(player);
	if (!play) return;
	// Before any await: the next track may start meanwhile and reset both.
	delete player.options.customData!.openPlay;
	if (play.carried) return;
	// On shutdown the saved player still holds this play and saves it after the restart.
	if (client.isShuttingDown) return;
	// "cleanup" means the voice connection was dead, so the track did not really play.
	if (endReason === 'cleanup') return;

	const { startedAt, context, song } = play;
	const day = dayOf(startedAt);
	const update = addPlays(context, song, day, [
		{
			t: startedAt - day,
			// The position leaves out pauses. The clock caps a forward seek and a position left over from the previous track.
			s: playedMs(Math.min(player.position, Date.now() - startedAt), song.duration),
			// People who left during the track still heard it.
			l: Math.max(play.listeners, countListeners(client.guilds.cache.get(player.guildId), player.voiceChannelId)),
		},
	]);

	for (let attempt = 1; ; attempt++) {
		try {
			await saveSong(song);
			await runUpdates(prisma, 'PlayDay', [update]);
			return;
		} catch (error) {
			if (attempt === SAVE_ATTEMPTS) {
				client.logger.error('Failed to save a play:', error);
				return;
			}
			await wait(RETRY_MS * attempt);
		}
	}
}

async function saveSong(song: SongInfo): Promise<void> {
	if (savedSongs.has(song.url)) return;
	const id = songIdOf(song.url);
	await prisma.song.upsert({ where: { id }, create: { id, ...song }, update: song, select: { id: true } });
	savedSongs.add(song.url);
}
