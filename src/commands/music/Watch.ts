import { ActionRowBuilder, ButtonBuilder, ButtonStyle, type GuildMember, InviteTargetType } from 'discord.js';
import { Command, type Context, type Lavamusic } from '../../structures/index';
import { toYouTubeUrl, WATCH_TOGETHER_APP_ID } from '../../utils/WatchTogether';
import { askWatchService, hasWatchService, type WatchAnswer } from '../../services/WatchService';

export default class Watch extends Command {
	constructor(client: Lavamusic) {
		// Watch Together cannot search.
		const search = hasWatchService();
		super(client, {
			name: 'watch',
			description: {
				content: 'cmd.watch.description',
				examples: ['watch https://www.youtube.com/watch?v=example', ...(search ? ['watch', 'watch funny cats'] : [])],
				usage: search ? 'watch [link or search]' : 'watch <link>',
			},
			category: 'music',
			aliases: [],
			cooldown: 5,
			args: false,
			vote: false,
			player: {
				// No bot joins the channel, so it does not matter whether one is free. run() checks the caller.
				voice: false,
				dj: false,
				active: false,
				djPerm: null,
			},
			permissions: {
				dev: false,
				client: ['SendMessages', 'ReadMessageHistory', 'ViewChannel', 'EmbedLinks', 'CreateInstantInvite'],
				user: [],
			},
			slashCommand: true,
			options: [
				{
					name: 'link',
					description: search ? 'cmd.watch.options.link' : 'cmd.watch.options.youtube_link',
					type: 3,
					required: false,
				},
			],
		});
	}

	public async run(client: Lavamusic, ctx: Context, args: string[]): Promise<any> {
		const embed = client.embed();
		const player = hasWatchService();
		const refuse = (key: string) => ctx.sendMessage({ embeds: [embed.setColor(client.color.red).setDescription(ctx.locale(key, { command: this.name }))] });
		const text = args.join(' ').trim();
		const member = ctx.member as GuildMember;
		const voiceChannelId = member.voice.channelId;
		if (!voiceChannelId) return await refuse('event.interaction.no_voice_channel');

		// Without a video the player opens empty, and people pick one there.
		let answer: WatchAnswer = { added: null, url: (!player && toYouTubeUrl(text)) || undefined };
		if (!player && !answer.url) return await refuse('cmd.watch.errors.invalid_link');

		// Before the video is added, so that the playlist stays as it is when nobody can open the player.
		let inviteUrl: string;
		try {
			const invite = await ctx.guild.invites.create(voiceChannelId, {
				targetType: InviteTargetType.EmbeddedApplication,
				targetApplication: player ? client.childEnv.clientId : WATCH_TOGETHER_APP_ID,
				maxAge: 3600,
			});
			inviteUrl = invite.url;
		} catch (error) {
			client.logger.error('[Watch] Could not create the invite:', error);
			return await refuse('cmd.watch.errors.invite_failed');
		}

		if (player) {
			try {
				answer = await askWatchService(voiceChannelId, text, { id: member.id, name: member.displayName });
			} catch (error) {
				client.logger.error('[Watch] The video player did not answer:', error);
				return await refuse('cmd.watch.errors.unavailable');
			}
			if ('error' in answer) return await refuse(answer.error === 'unsupported' ? 'cmd.watch.errors.unsupported_link' : 'cmd.search.errors.no_results');
			if (answer.added === 'busy' || answer.added === 'full') return await refuse(`cmd.watch.errors.${answer.added}`);
		}
		const { added, url, title } = answer;
		const message = !player ? 'ready' : !added ? 'pick' : added === 'queued' ? 'queued' : 'player_ready';

		// Paused only once the video can open, and only for the listeners who asked.
		const music = client.manager.getPlayer(ctx.guild.id);
		let paused = false;
		if (music?.playing && !music.paused && music.voiceChannelId === voiceChannelId) {
			try {
				await music.pause();
				paused = true;
			} catch (error) {
				client.logger.error('[Watch] Could not pause the music:', error);
			}
		}

		return await ctx.sendMessage({
			embeds: [
				embed
					.setColor(client.color.main)
					.setDescription(`${ctx.locale(`cmd.watch.messages.${message}`)}${url ? `\n\`\`\`\n${title ? `${title.replaceAll('`', "'")}\n` : ''}${url}\n\`\`\`` : '\n'}${paused ? ctx.locale('cmd.watch.messages.paused') : ''}`),
			],
			components: [
				new ActionRowBuilder<ButtonBuilder>().addComponents(
					new ButtonBuilder()
						.setLabel(ctx.locale(player ? 'cmd.watch.messages.player_button' : 'cmd.watch.messages.button'))
						.setURL(inviteUrl)
						.setStyle(ButtonStyle.Link),
				),
			],
		});
	}
}
