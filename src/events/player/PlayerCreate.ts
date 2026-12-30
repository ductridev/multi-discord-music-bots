import type { Player } from 'lavalink-client';
import { Event, type Lavamusic } from '../../structures/index';
import { VoiceStateHelper } from '../../utils/VoiceStateHelper';
import { setOpenPlay, type OpenPlay } from '../../utils/database/openPlay';
// import { VoiceBasedChannel } from 'discord.js';

export default class PlayerCreate extends Event {
	constructor(client: Lavamusic, file: string) {
		super(client, file, {
			name: 'playerCreate',
		});
	}

	public async run(player: Player, _reason: string): Promise<void> {
		// Before any await, while the store still holds the previous player: a restarted bot goes on
		// with the play it left open instead of recording a second one.
		const openPlay = this.client.playerSaver?.getPlayer(player.guildId)?.options?.customData?.openPlay as
			| OpenPlay
			| undefined;
		if (openPlay?.context?.botId === this.client.childEnv.clientId) {
			setOpenPlay(player, { ...openPlay, carried: true });
		}

		// Clear any existing timeouts for this guild (cleanup from previous session)
		const listenerTimeout = this.client.timeoutListenersMap.get(player.guildId);
		if (listenerTimeout) {
			clearTimeout(listenerTimeout);
			this.client.timeoutListenersMap.delete(player.guildId);
		}
		
		const songTimeout = this.client.timeoutSongsMap.get(player.guildId);
		if (songTimeout) {
			clearTimeout(songTimeout);
			this.client.timeoutSongsMap.delete(player.guildId);
		}

		// Update voice channel mapping across shards
		await VoiceStateHelper.setVoiceChannel(
			this.client,
			player.guildId,
			player.voiceChannelId!,
			this.client.childEnv.clientId
		);

		if (!player.options.customData) player.options.customData = {};
		player.options.customData.botClientId = this.client.childEnv.clientId;

		// const vc = (this.client.channels.cache.get(player.voiceChannelId!) as VoiceBasedChannel);

		// Change to Singapore RTC
		// if (vc.rtcRegion === null) vc.setRTCRegion('singapore');

		// Save player session across shards
		await VoiceStateHelper.saveSession(
			this.client,
			player.guildId,
			player.voiceChannelId!,
			player
		);

		// Only save to playerSaver if the new player has queue data, or no saved data exists yet.
		// This prevents 247 reconnection (empty player) from overwriting saved state that has tracks.
		const existingSaved = this.client.playerSaver!.getPlayer(player.guildId);
		const hasExistingQueue = existingSaved?.queue?.current || (existingSaved?.queue?.tracks && existingSaved.queue.tracks.length > 0);
		const hasNewQueue = player.queue.current || player.queue.tracks.length > 0;
		if (!hasExistingQueue || hasNewQueue) {
			this.client.playerSaver!.set(player.guildId, JSON.stringify(player.toJSON()));
		}
	}
}


