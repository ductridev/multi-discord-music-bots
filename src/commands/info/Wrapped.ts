import {
	ActionRowBuilder,
	AttachmentBuilder,
	ButtonBuilder,
	ButtonStyle,
	ContainerBuilder,
	Locale,
	type MessageComponentInteraction,
	MessageFlags,
	type MessageActionRowComponentBuilder,
	StringSelectMenuBuilder,
	escapeMarkdown,
} from 'discord.js';
import { dashboardUrl } from '../../api/discordProfile';
import { getCard, getRecap } from '../../services/WrappedService';
import { Command, type Context, type Lavamusic } from '../../structures/index';
import { FIRST_WRAPPED_YEAR, NIGHT_HOURS, type Recap, WRAPPED_TIME_ZONE, localYear, openWrappedYear } from '../../utils/Wrapped';
import { PALETTES, WRAPPED_PAGES, type WrappedPage } from '../../utils/WrappedCards';

const MEDALS = ['🥇', '🥈', '🥉'];
const IDLE_MS = 60_000;
/** Discord allows 4000 characters of text in one message. */
const MAX_TEXT = 3_900;

const shorten = (text: string, max = 60) => {
	const letters = [...text];
	return letters.length > max ? `${letters.slice(0, max - 1).join('')}…` : text;
};

const songLink = ({ title, url }: { title: string; url: string }, max = 60) => {
	const text = escapeMarkdown(shorten(title.replace(/[[\]]/g, ' ').replace(/\s+/g, ' ').trim() || '?', max));
	return /^https?:\/\/\S+$/.test(url) && url.length <= 150 ? `[${text}](${url.replace(/\)/g, '%29')})` : text;
};

/** The text under each card: links, and what does not fit on the picture. */
function describe(recap: Recap, guildId: string, lang: string, t: (key: string, vars?: Record<string, string>) => string) {
	const year = String(recap.year);
	const n = (value: number, digits = 0) => value.toLocaleString(lang, { maximumFractionDigits: digits });
	const percent = (share: number) => share.toLocaleString(lang, { style: 'percent', maximumFractionDigits: 0 });
	const minutes = (seconds: number) => t('minutes', { n: n(Math.round(seconds / 60)) });
	const date = (at: number | string) =>
		new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeZone: WRAPPED_TIME_ZONE }).format(
			typeof at === 'number' ? at : Date.parse(`${at}T00:00:00+07:00`),
		);
	const row = (key: string, value: string) => `**${t(`labels.${key}`)}:** ${value}`;
	const list = (lines: string[]) => lines.map((line, i) => `${MEDALS[i] ?? `**${i + 1}.**`} ${line}`);
	const small = (line: string) => `-# ${line}`;
	const total = recap.seconds || 1;
	const here = recap.guilds.find(([id]) => id === guildId)?.[1] ?? 0;
	const monthName = new Intl.DateTimeFormat(lang, { month: 'long', timeZone: 'UTC' });

	const pages: Record<WrappedPage, (string | false | null | undefined)[]> = {
		overview: [
			`### ${t(`personas.${recap.persona}.name`)}`,
			t(`personas.${recap.persona}.text`),
			'',
			row('plays', n(recap.plays)),
			row('time', minutes(recap.seconds)),
			recap.place &&
				row('place', t('place', {
					rank: n(recap.place.rank),
					total: n(recap.place.total),
					percent: percent(Math.ceil((recap.place.rank / recap.place.total) * 100) / 100),
				})),
			recap.songs[0] && row('top_song', `${songLink(recap.songs[0])} · ${n(recap.songs[0].plays)}×`),
			recap.artists[0] && row('top_artist', `${escapeMarkdown(shorten(recap.artists[0].name))} · ${n(recap.artists[0].plays)}×`),
			recap.first && row('first_song', `${songLink(recap.first)} · ${date(recap.first.at)}`),
			'',
			!recap.plays && small(t('notes.none', { year })),
			recap.thin && small(t('notes.thin', { next: String(recap.year + 1) })),
			recap.countsEmptyRooms && small(t('notes.empty_rooms')),
			recap.historyStart !== null && small(t('notes.history', { date: date(recap.historyStart) })),
			small(t('notes.counting')),
			small(t('updated', { time: `<t:${Math.floor(recap.builtAt / 1000)}:R>` })),
		],
		songs: [
			...list(recap.songs.map((s) => `${songLink(s)} · **${n(s.plays)}×** · ${minutes(s.seconds)}`)),
			'',
			recap.topSongFan && row('fan', t('fan', { rank: n(recap.topSongFan.rank), total: n(recap.topSongFan.total) })),
			recap.repeat && row('repeat', `${songLink(recap.repeat)} · ${n(recap.repeat.plays)}× · ${date(recap.repeat.day)}`),
			recap.onlyMine.count > 0 && row('only_mine', n(recap.onlyMine.count)),
			...recap.onlyMine.songs.map((s) => `- ${songLink(s, 45)}`),
		],
		artists: [
			...list(
				recap.artists.map((a) => `${escapeMarkdown(shorten(a.name))} · **${n(a.plays)}×** · ${minutes(a.seconds)} · ${t('songs_of_artist', { n: n(a.songs) })}`),
			),
			!recap.artists.length && t('notes.no_artists'),
			'',
			small(t(recap.artistsPending ? 'notes.artists_loading' : 'notes.artists_coverage', { percent: percent(Math.floor(recap.artistCoverage * 100) / 100) })),
		],
		months: recap.months.map(
			(m, i) => m.plays > 0 && `**${monthName.format(Date.UTC(recap.year, i, 1))}** · ${n(m.plays)}× · ${minutes(m.seconds)}${m.top ? ` · ${songLink(m.top, 40)}` : ''}`,
		),
		clock: [
			row('busiest_hour', `${String(recap.hours.indexOf(Math.max(...recap.hours))).padStart(2, '0')}:00`),
			row('night', percent(NIGHT_HOURS.reduce((sum, h) => sum + recap.hours[h], 0) / total)),
			row('weekend', percent((recap.weekdays[5] + recap.weekdays[6]) / total)),
			small(t('labels.by_hour')),
		],
		habits: [
			recap.biggestDay && row('biggest_day', `${date(recap.biggestDay.day)} · ${n(recap.biggestDay.plays)}×`),
			recap.longestSession && row('session', `${date(recap.longestSession.at)} · ${minutes(recap.longestSession.seconds)}`),
			recap.crowd && row('crowd', `${n(recap.crowd.people)} · ${songLink(recap.crowd)}`),
			recap.plays > 0 && row('this_server', percent(here / recap.plays)),
			// Newer versions of the bot do not record these plays, so the number can be missing.
			recap.emptyRoomPlays > 0 && row('alone', n(recap.emptyRoomPlays)),
			recap.sources.length > 0 && row('sources', recap.sources.map(([name, plays]) => `${name} ${percent(plays / recap.plays)}`).join(' · ')),
			recap.bots.length > 0 && row('bots', recap.bots.map((bot) => `${escapeMarkdown(bot.name)} ${n(bot.plays)}×`).join(' · ')),
			row('commands', [n(recap.commands.total), ...recap.commands.top.map((c) => `\`${c.name}\` ${n(c.count)}×`)].join(' · ')),
			row('playlists', t('playlists', { lists: n(recap.playlists.count), songs: n(recap.playlists.songs) })),
		],
	};

	return (page: WrappedPage) => {
		let left = MAX_TEXT;
		const lines = pages[page].filter((line): line is string => typeof line === 'string');
		return lines.filter((line) => (left -= line.length + 1) >= 0).join('\n').trim();
	};
}

export default class Wrapped extends Command {
	constructor(client: Lavamusic) {
		super(client, {
			name: 'wrapped',
			description: {
				content: 'cmd.wrapped.description',
				examples: ['wrapped', 'wrapped 2026'],
				usage: 'wrapped [year]',
			},
			category: 'info',
			aliases: ['recap', 'yearend'],
			cooldown: 10,
			args: false,
			vote: false,
			player: {
				voice: false,
				dj: false,
				active: false,
				djPerm: null,
			},
			permissions: {
				dev: false,
				client: ['SendMessages', 'ReadMessageHistory', 'ViewChannel', 'EmbedLinks'],
				user: [],
			},
			slashCommand: true,
			options: [
				{
					name: 'year',
					description: 'cmd.wrapped.options.year',
					type: 4,
					required: false,
				},
			],
		});
	}

	public async run(client: Lavamusic, ctx: Context): Promise<any> {
		const now = Date.now();
		const lang = Locale[ctx.guildLocale as keyof typeof Locale] ?? Locale.EnglishUS;
		const openYear = openWrappedYear(now);
		if (!openYear) {
			const date = new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' }).format(Date.UTC(localYear(now), 11, 15));
			return await ctx.sendMessage({ content: ctx.locale('cmd.wrapped.errors.closed', { date }) });
		}
		const year = ctx.args[0] === undefined ? openYear : Number(ctx.args[0]);
		if (!Number.isInteger(year) || year < FIRST_WRAPPED_YEAR || year > openYear) {
			return await ctx.sendMessage({
				content: ctx.locale('cmd.wrapped.errors.year', { from: String(FIRST_WRAPPED_YEAR), to: String(openYear) }),
			});
		}

		const user = ctx.author!;
		const recap = await getRecap(user.id, year);
		const t = (key: string, vars?: Record<string, string>) => ctx.locale(`cmd.wrapped.${key}`, vars);
		const text = describe(recap, ctx.guild.id, lang, t);
		const person = { name: user.displayName, avatar: user.displayAvatarURL({ extension: 'png', size: 256 }) };

		// Without songs the other pages have nothing to show.
		const pages = WRAPPED_PAGES.filter((page) => recap.plays || page === 'overview' || page === 'habits');
		let current: WrappedPage = 'overview';

		const view = async (page: WrappedPage, controls: boolean, withCard = true) => {
			const card = withCard
				? await getCard(page, user.id, recap, person, ctx.guildLocale!, lang).catch((error) => {
						client.logger.error('Could not draw a Wrapped card:', error);
						return null;
					})
				: null;
			const file = `wrapped-${year}-${page}.webp`;
			const title = t(`titles.${page}`);

			const container = new ContainerBuilder().setAccentColor(Number.parseInt(PALETTES[page][1].slice(1), 16));
			if (card) {
				container.addMediaGalleryComponents((gallery) => gallery.addItems((item) => item.setURL(`attachment://${file}`).setDescription(title)));
			} else {
				container.addTextDisplayComponents((display) => display.setContent(`## ${title}`));
			}
			container.addTextDisplayComponents((display) => display.setContent(text(page) || '-'));

			const web = new ButtonBuilder()
				.setStyle(ButtonStyle.Link)
				.setURL(`${dashboardUrl()}/wrapped?year=${year}`)
				.setLabel(t('open'));
			const buttons = new ActionRowBuilder<MessageActionRowComponentBuilder>();
			container.addSeparatorComponents((separator) => separator);
			if (controls) {
				const at = pages.indexOf(page);
				const button = (id: string, emoji: string, target: number) =>
					new ButtonBuilder().setCustomId(id).setEmoji(emoji).setStyle(ButtonStyle.Secondary).setDisabled(!pages[target]);
				const menu = new StringSelectMenuBuilder()
					.setCustomId('page')
					.addOptions(pages.map((value) => ({ value, label: t(`titles.${value}`).slice(0, 100), default: value === page })));
				container.addActionRowComponents(new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(menu));
				buttons.addComponents(button('back', client.emoji.page.back, at - 1), button('next', client.emoji.page.next, at + 1));
			}
			container.addActionRowComponents(buttons.addComponents(web));
			return {
				components: [container],
				files: card ? [new AttachmentBuilder(card, { name: file })] : [],
				flags: MessageFlags.IsComponentsV2 as const,
			};
		};

		let withCard = true;
		const message = await ctx.sendMessage(await view(current, true)).catch(async (error) => {
			// Most likely the bot may not attach files here. The text alone still works.
			client.logger.warn('Could not send a Wrapped card:', error);
			withCard = false;
			return await ctx.sendMessage(await view(current, true, false));
		});

		if (withCard) {
			// Draws the other pages now, so turning a page only has to send a finished picture.
			for (const page of pages) void getCard(page, user.id, recap, person, ctx.guildLocale!, lang).catch(() => null);
		}

		const turn = async (interaction: MessageComponentInteraction) => {
			if (interaction.user.id !== user.id) {
				await interaction.reply({ content: ctx.locale('buttons.errors.not_author'), flags: MessageFlags.Ephemeral });
				return;
			}
			const step = interaction.customId === 'next' ? 1 : -1;
			const target = interaction.isStringSelectMenu() ? (interaction.values[0] as WrappedPage) : pages[pages.indexOf(current) + step];
			current = target ?? current;
			await interaction.deferUpdate();
			await interaction.editReply({ ...(await view(current, true, withCard)), attachments: [] });
		};

		const collector = message.createMessageComponentCollector({ idle: IDLE_MS });
		collector.on('collect', (interaction) => {
			turn(interaction).catch((error) => client.logger.warn('Could not turn a Wrapped page:', error));
		});
		collector.on('end', async () => {
			// The message can be deleted by now.
			await message.edit({ ...(await view(current, false, withCard)), attachments: [] }).catch(() => null);
		});
	}
}
