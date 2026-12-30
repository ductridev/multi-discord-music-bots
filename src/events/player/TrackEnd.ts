import type { GuildMember, TextChannel, VoiceBasedChannel } from 'discord.js';
import type { Player, Track, TrackEndEvent } from 'lavalink-client';
import { Event, type Lavamusic } from '../../structures/index';
import { updateSetup } from '../../utils/SetupSystem';
import { T } from '../../structures/I18n';
import { dashboardSocket } from '../../api/websocket/DashboardSocket';
import { isTrackLoopReplay } from '../../utils/TrackLoop';
import { finishPlay } from '../../utils/database/trackPlay';
import { nextVoiceLoss } from '../../utils/functions/voiceLoss';

export default class TrackEnd extends Event {
	constructor(client: Lavamusic, file: string) {
		super(client, file, {
			name: 'trackEnd',
		});
	}

	public async run(player: Player, track: Track | null, payload: TrackEndEvent): Promise<void> {
		// A voice reconnect sends the current track again, which first ends it as "replaced".
		// That is still the same play. A stop that is followed by another track is a skip.
		const current = player.queue.current?.info.identifier;
		if (payload.reason !== 'replaced' || payload.track?.info.identifier !== current)
			void finishPlay(this.client, player, payload.reason);
		dashboardSocket.playersChanged(player.guildId, this.client.childEnv.clientId);

		// Track loop replaying the same track: keep the message, trackStart will reuse it.
		// lavalink-client has already advanced the queue by now, so a skip while looping
		// leaves a different queue.current and the message is deleted below.
		const loopReplay = isTrackLoopReplay(player.repeatMode, player.queue.current?.encoded, track?.encoded);
		// Release the embed before any await: the next trackStart can land during the awaits
		// below, and with the same track queued twice it would reuse this doomed embed.
		const messageId = player.get<string | undefined>('messageId');
		if (!loopReplay) player.set('messageId', undefined);

		// Stop live lyrics session if active
		if (this.client.liveLyricsService) {
			this.client.liveLyricsService.handleTrackEnd(player.guildId);
		}

		// Save player queue
		await player.queue.utils.save();

		const voiceLoss = nextVoiceLoss(payload.reason, player.get<number | undefined>('voiceLosses'));
		player.set('voiceLosses', voiceLoss.losses);
		if (voiceLoss.action !== 'none') {
			this.client.logger.warn(`Dead voice connection in guild ${player.guildId}, next step: ${voiceLoss.action}`);
			try {
				if (voiceLoss.action === 'reconnect') {
					// Joining the same channel again makes Discord send fresh voice data.
					await player.connect();
				} else {
					// stopPlaying only stops when no track is left, so QueueEnd puts these back.
					player.set('keptQueue', [player.queue.current, ...player.queue.tracks].filter(Boolean));
					await player.stopPlaying(true, false);
				}
			} catch (error) {
				this.client.logger.error(`Voice recovery failed in guild ${player.guildId}:`, error);
			}
		}

		if (loopReplay) return;

		const guild = this.client.guilds.cache.get(player.guildId);
		if (!guild) return;

		const locale = await this.client.db.getLanguage(player.guildId);
		await updateSetup(this.client, guild, locale);

		// For queue loop or normal mode, delete the message (new track will have new message)
		if (!messageId) return;

		const channel = guild.channels.cache.get(player.textChannelId!) as TextChannel;
		if (!channel) return;

		const message = await channel.messages.fetch(messageId).catch(() => {
			null;
		});
		if (!message) return;

		if (message.deletable)
			message.delete().catch(() => {
				null;
			});

		const is247 = await this.client.db.get_247(this.client.childEnv.clientId, player.guildId);
		const vc = guild.channels.cache.get(player.voiceChannelId!) as VoiceBasedChannel;
		if (!(vc && vc.members instanceof Map)) return;

		if (vc.members instanceof Map && [...vc.members.values()].filter((x: GuildMember) => !x.user.bot).length <= 0) {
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
						embeds: [embed.setColor(this.client.color.main).setDescription(T(locale, 'will_leave.no_listeners', { time: time }))],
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
							embeds: [embed.setColor(this.client.color.red).setDescription(T(locale, 'event.voice_state_update.left_due_to_timeout_no_listeners', { channelId: player.voiceChannelId }))],
						});
					}

					player.destroy();
				}, time * 60_000);
				this.client.timeoutListenersMap.set(player.guildId, timeout);
			}
		}
	}
}


