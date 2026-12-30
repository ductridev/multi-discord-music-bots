import type { Guild } from 'discord.js';
import type { Player } from 'lavalink-client';
import type { PlayContext, SongInfo } from './playDay';

/**
 * The play a player is busy with. Lives in the player's customData, so it is saved with the
 * player and survives a restart.
 */
export interface OpenPlay {
	identifier: string;
	startedAt: number;
	context: PlayContext;
	song: SongInfo;
	/** People in the voice channel at the start. */
	listeners: number;
	/** Loaded from saved data; ignored until the player really continues this track. */
	carried?: boolean;
}

export function getOpenPlay(player: Player): OpenPlay | undefined {
	return player.options.customData?.openPlay as OpenPlay | undefined;
}

export function setOpenPlay(player: Player, play: OpenPlay): void {
	// The type of customData has no room for booleans, saving it as JSON does.
	player.options.customData = { ...player.options.customData, openPlay: play as any };
}

/** Marks a play loaded from saved data as live again once its track is the current one. */
export function confirmOpenPlay(player: Player): void {
	const play = getOpenPlay(player);
	if (play?.carried && player.queue.current?.info.identifier === play.identifier) delete play.carried;
}

/**
 * People in a voice channel. Counts voice states because `channel.members` drops everybody whose
 * member is not cached, which would make a busy room look empty. An unknown channel counts as 0.
 */
export function countListeners(guild: Guild | undefined, channelId: string | null | undefined): number {
	if (!guild || !channelId) return 0;
	return guild.voiceStates.cache.filter(
		state => state.channelId === channelId && !(state.member?.user ?? guild.client.users.cache.get(state.id))?.bot,
	).size;
}
