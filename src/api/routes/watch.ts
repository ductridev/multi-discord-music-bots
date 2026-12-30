import { createHash, timingSafeEqual } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import type { Track } from 'lavalink-client';
import { z } from 'zod';
import type { Lavamusic } from '../../structures';
import { siteOf } from '../../utils/sites';

interface Options {
	bots: Lavamusic[];
	secret: string;
	/** Saves a new row, or replaces the one with that id. */
	savePlay(play: Pick<Prisma.WatchPlayUpsertArgs, 'where' | 'create' | 'update'>): Promise<unknown>;
}

const count = z.number().int().min(0).max(2_147_483_647);
const userId = z.string().max(30);
/** The cut can go through an emoji, and MongoDB takes no half ones. */
const cut = (max: number) => z.string().transform(text => text.slice(0, max).toWellFormed());
const playsSchema = z.object({
	plays: z
		.array(
			z.object({
				id: z.string().regex(/^[\da-f]{24}$/),
				channelId: z.string().max(30),
				// Cut, not refused: viewers choose the link, and one long one would take the other rows with it.
				url: cut(2000),
				title: cut(200),
				duration: count,
				addedBy: userId.nullable(),
				startedAt: z.number().int().min(0).max(8.64e15),
				times: count,
				seconds: count,
				crowd: count,
				viewers: z.array(z.object({ id: userId, seconds: count })),
			}),
		)
		.max(100),
});

const hash = (text: string) => createHash('sha256').update(text).digest();

/** What the video player has to ask, because only the bot has a Discord token and Lavalink. */
export async function watchRoutes(fastify: FastifyInstance, { bots, secret, savePlay }: Options) {
	const wanted = hash(`Bearer ${secret}`);
	const botOf = (app: unknown) => bots.find(bot => bot.childEnv.clientId === app);

	fastify.addHook('onRequest', async (request, reply) => {
		if (!timingSafeEqual(hash(request.headers.authorization ?? ''), wanted)) return reply.status(401).send({ error: 'Unauthorized' });
		if (!bots.some(bot => bot.isReady())) return reply.status(503).send({ error: 'The bots are not ready' });
	});

	/** What Discord signs with for the Activity of one of our bots. */
	fastify.get<{ Querystring: { app?: string } }>('/app', async ({ query }) => {
		const bot = botOf(query.app);
		if (!bot) return { publicKey: null };
		const { verify_key } = (await bot.rest.get('/applications/@me')) as { verify_key: string };
		return { publicKey: verify_key };
	});

	/** The channel of a running Activity. */
	fastify.get<{ Querystring: { app?: string; instance?: string } }>('/channel', async ({ query }) => {
		const bot = botOf(query.app);
		if (!bot || typeof query.instance !== 'string' || !/^[\w-]{1,200}$/.test(query.instance)) return { channelId: null };
		try {
			const instance = await bot.rest.get(`/applications/${bot.childEnv.clientId}/activity-instances/${query.instance}`);
			return { channelId: (instance as { location?: { channel_id?: string } }).location?.channel_id ?? null };
		} catch (error) {
			const { status, code } = error as { status?: number; code?: number };
			// 50225: this was never the id of an Activity
			if (status === 404 || code === 50225) return { channelId: null };
			throw error;
		}
	});

	const guildOf = (channelId: string) => {
		const channel = bots.map(bot => bot.channels.cache.get(channelId)).find(found => found && !found.isDMBased());
		return channel && 'guild' in channel ? channel.guild : undefined;
	};

	fastify.get<{ Querystring: { channel?: string; user?: string } }>('/name', async ({ query }) => {
		const member = await guildOf(String(query.channel))?.members.fetch(String(query.user)).catch(() => null);
		return { name: member?.displayName ?? '' };
	});

	/** What people watched, for the recap. The player sends a row again with higher numbers, or when it did not get an answer. */
	fastify.post('/plays', async ({ body }, reply) => {
		const input = playsSchema.safeParse(body);
		if (!input.success) return reply.status(400).send({ error: 'Not the statistics of videos' });
		for (const { id, viewers, startedAt, ...play } of input.data.plays) {
			const guildId = guildOf(play.channelId)?.id;
			const row = {
				...play,
				source: siteOf(play.url)?.id ?? 'unknown',
				startedAt: new Date(startedAt),
				viewers: viewers.map(({ id: u, seconds: s }) => ({ u, s })),
			};
			// Undefined keeps the server that is already saved, in case the bot has left it since.
			await savePlay({ where: { id }, create: { id, ...row, guildId: guildId ?? null }, update: { ...row, guildId } });
		}
		return { saved: input.data.plays.length };
	});

	fastify.get<{ Querystring: { text?: string } }>('/search', async ({ query }) => {
		const bot = bots.find(bot => bot.isReady())!;
		const { tracks } = await bot.manager.search(String(query.text), bot.user, 'ytsearch');
		return {
			results: (tracks as Track[])
				.filter(({ info }) => info.sourceName === 'youtube' && info.uri && !info.isStream)
				.slice(0, 20)
				.map(({ info }) => ({ url: info.uri, title: info.title, seconds: Math.round(info.duration / 1000), author: info.author })),
		};
	});
}
