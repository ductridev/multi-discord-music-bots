import type { Player } from 'lavalink-client';
import { activeBots } from '../../index';
import type { Lavamusic } from '../../structures';
import Logger from '../../structures/Logger';
import type { Requester } from '../../types';
import { countListeners } from '../../utils/database/openPlay';
import { ApiError } from '../middleware/errors';
import type { PlayerControlBody } from '../middleware/validation';
import { dashboardSocket } from '../websocket/DashboardSocket';

const logger = new Logger('PlayerController');

function toPlayer(bot: Lavamusic, player: Player) {
	const guild = bot.guilds.cache.get(player.guildId);
	if (!guild) return null;

	const channel = (id: string | null | undefined) => {
		const found = id ? guild.channels.cache.get(id) : undefined;
		return found ? { id: found.id, name: found.name } : null;
	};

	const track = player.queue.current;
	const requester = track?.requester as Requester | undefined;
	// A live stream has no length, Lavalink reports a huge number for it
	const duration = track && !track.info.isStream ? (track.info.duration ?? 0) : 0;

	return {
		guildId: guild.id,
		guildName: guild.name,
		guildIcon: guild.iconURL({ extension: 'png', size: 128 }),
		clientId: bot.childEnv.clientId,
		botName: bot.childEnv.name,
		voiceChannel: channel(player.voiceChannelId),
		textChannel: channel(player.textChannelId),
		listenerCount: countListeners(guild, player.voiceChannelId),
		isPlaying: !!track,
		isPaused: player.paused,
		volume: player.volume,
		loop: player.repeatMode,
		autoplay: player.get<boolean>('autoplay') ?? false,
		queueLength: player.queue.tracks.length,
		currentTrack: track
			? {
					title: track.info.title,
					author: track.info.author,
					uri: track.info.uri,
					thumbnail: track.info.artworkUrl ?? null,
					duration,
					position: duration ? Math.min(player.position, duration) : player.position,
					isLive: track.info.isStream ?? false,
					requestedBy: {
						id: requester?.id ?? '',
						username: requester?.username ?? 'Unknown',
						avatar: requester?.avatarURL ?? null,
					},
				}
			: null,
	};
}

async function runAction(player: Player, { action, volume }: PlayerControlBody): Promise<void> {
	switch (action) {
		case 'pause':
			if (!player.paused) await player.pause();
			break;

		case 'resume':
			if (player.paused) await player.resume();
			break;

		case 'skip': {
			// Same as the skip command: with nothing left to play, end the current track
			const autoplay = player.get<boolean>('autoplay');
			if (!autoplay && player.queue.tracks.length === 0) await player.stopPlaying(true, false);
			else await player.skip(0, !autoplay);
			break;
		}

		case 'stop':
			// Mirror the embed STOP button (SetupButtons.ts): stop playback and
			// clear the queue but stay in the voice channel. destroy() would leave.
			// TrackEnd/QueueEnd delete the now-playing embed.
			await player.stopPlaying(true, false);
			break;

		case 'volume':
			await player.setVolume(volume!);
			break;
	}
}

export class PlayerController {
	// Get all players: the playing ones first, then by server name
	static getAllPlayers() {
		return activeBots
			.flatMap(bot => [...(bot.manager?.players.values() ?? [])].map(player => toPlayer(bot, player)))
			.filter(player => player !== null)
			.sort((a, b) => Number(b.isPlaying) - Number(a.isPlaying) || a.guildName.localeCompare(b.guildName));
	}

	// Control the player of one bot in one guild
	static async controlPlayer(guildId: string, control: PlayerControlBody) {
		const bot = activeBots.find(({ childEnv }) => childEnv.clientId === control.clientId);
		const player = bot?.manager?.getPlayer(guildId);
		if (!bot || !player) throw new ApiError(404, 'This bot has no player in that server');

		try {
			await runAction(player, control);
		} catch (error) {
			logger.error(`Failed to ${control.action} the player in guild ${guildId}:`, error);
			throw new ApiError(500, 'The music server did not accept the command. Please try again.');
		}

		dashboardSocket.playersChanged(guildId, control.clientId);
		return control.action === 'stop' ? null : toPlayer(bot, player);
	}
}
