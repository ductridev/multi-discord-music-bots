import type { TextChannel } from 'discord.js';
import type { Player, Track, TrackEndEvent, TrackExceptionEvent, TrackStuckEvent, UnresolvedTrack } from 'lavalink-client';
import { Event, type Lavamusic } from '../../structures/index';
import { deleteNowPlayingMessage } from '../../utils/NowPlayingMessage';
import { updateSetup } from '../../utils/SetupSystem';
import { T } from '../../structures/I18n';
import { PeriodicMessageSystem } from '../../utils/PeriodicMessageSystem';
import { dashboardSocket } from '../../api/websocket/DashboardSocket';
import { finishPlay } from '../../utils/database/trackPlay';

export default class QueueEnd extends Event {
	constructor(client: Lavamusic, file: string) {
		super(client, file, {
			name: 'queueEnd',
		});
	}

	public async run(
		player: Player,
		_track: Track | null,
		payload: TrackEndEvent | TrackStuckEvent | TrackExceptionEvent,
	): Promise<void> {
		// The last track of a queue ends with this event instead of trackEnd.
		const reason = 'reason' in payload ? payload.reason : 'finished';
		const keptQueue = player.get<(Track | UnresolvedTrack)[] | undefined>('keptQueue');
		void finishPlay(this.client, player, keptQueue ? 'cleanup' : reason);
		dashboardSocket.playersChanged(player.guildId, this.client.childEnv.clientId);

		// The voice connection was dead during the last track; without a new one the next song is silent too.
		if (reason === 'cleanup') {
			player.connect().catch(error =>
				this.client.logger.error(`Voice recovery failed in guild ${player.guildId}:`, error),
			);
		}

		// TrackEnd stopped a player whose voice connection stayed dead. Keep its queue for the moment
		// somebody joins again (see VoiceStateUpdate).
		if (keptQueue) {
			player.set('keptQueue', undefined);
			player.queue.tracks.unshift(...keptQueue);
		}

		const guild = this.client.guilds.cache.get(player.guildId);
		if (!guild) return;

		// Captured before the awaits below: a track queued meanwhile posts its own embed.
		const nowPlayingId = player.get<string | undefined>('messageId');

		// End periodic message session when queue ends
		PeriodicMessageSystem.endSession(player.guildId, this.client.childEnv.clientId);

		// Clear all vote data
		const voteActions = ['skip', 'stop', 'pause', 'resume', 'volume', 'seek', 'shuffle', 'skipto', 'clearqueue', 'leave'];
		for (const action of voteActions) {
			player.set(`${action}Votes`, new Set<string>());
			player.set(`${action}VoteMessageId`, undefined);
			player.set(`${action}VoteChannelId`, undefined);
		}
		player.set('keepVotes', new Set<string>());

		// Save player queue
		await player.queue.utils.save();

		// Persist the now-idle player state. playerUpdate only fires while a track
		// streams, so without this the last-playing snapshot (old queue.current)
		// stays frozen in playerData/Redis and a restart resurrects a track the
		// user already stopped. Writing the idle snapshot keeps the store mirroring
		// live state; the entry is reaped by TTL, not deleted here.
		await this.client.playerSaver!.set(player.guildId, JSON.stringify(player.toJSON()));

		const locale = await this.client.db.getLanguage(player.guildId);
		await updateSetup(this.client, guild, locale);

		if (player.voiceChannelId) {
			// await this.client.utils.setVoiceStatus(this.client, player.voiceChannelId, "");
		}

		// A missing message (TrackEnd already deleted it) must not skip the idle-disconnect timer below.
		await deleteNowPlayingMessage(guild, player, nowPlayingId);

		const is247 = await this.client.db.get_247(this.client.childEnv.clientId, player.guildId);

		if (keptQueue || player.queue.tracks.length <= 0) {
			if (!this.client.timeoutListenersMap.has(player.guildId) && !this.client.timeoutSongsMap.has(player.guildId) && !is247) {
				const channel = this.client.channels.cache.get(player.textChannelId!);
				const locale = await this.client.db.getLanguage(player.guildId);
				const embed = this.client.embed().setFooter({
					text: "BuNgo Music Bot 🎵 • Maded by Gúp Bu Ngô with ♥️",
					iconURL: "https://raw.githubusercontent.com/ductridev/multi-distube-bots/refs/heads/master/assets/img/bot-avatar-1.jpg",
				})
					.setTimestamp();
				const time = 5;

				if (channel && channel.isTextBased()) {
					await (channel as TextChannel).send({
						embeds: [embed.setColor(this.client.color.main).setDescription(T(locale, 'will_leave.no_songs', { time: time }))],
					});
				}
				const timeout = setTimeout(async () => {
					if (!player?.voiceChannelId) return;

					const channel = this.client.channels.cache.get(player.textChannelId!);
					const locale = await this.client.db.getLanguage(player.guildId);
					const embed = this.client.embed()
						.setFooter({
							text: "BuNgo Music Bot 🎵 • Maded by Gúp Bu Ngô with ♥️",
							iconURL: "https://raw.githubusercontent.com/ductridev/multi-distube-bots/refs/heads/master/assets/img/bot-avatar-1.jpg",
						})
						.setTimestamp();

					if (channel && channel.isTextBased()) {
						await (channel as TextChannel).send({
							embeds: [embed.setColor(this.client.color.red).setDescription(T(locale, 'event.voice_state_update.left_due_to_timeout_no_songs', { channelId: player.voiceChannelId }))],
						});
					}

					player.destroy();
				}, time * 60_000);
				this.client.timeoutSongsMap.set(player.guildId, timeout);
			}
		}
	}
}


