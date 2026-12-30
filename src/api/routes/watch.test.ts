import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { sanitizeRequestBody } from '../middleware/auth';
import { watchRoutes } from './watch';

const secret = 's'.repeat(32);

/** The routes, with a bot that knows one Activity and one member. */
async function withRoutes(run: (get: (path: string, key?: string, body?: object) => Promise<{ status: number; body: any }>, bot: { ready: boolean; asked: string[]; rows: Map<string, any> }) => Promise<void>) {
	const state = { ready: true, asked: [] as string[], rows: new Map<string, any>() };
	const bot = {
		isReady: () => state.ready,
		childEnv: { clientId: 'app' },
		user: {},
		rest: {
			get: async (path: string) => {
				state.asked.push(path);
				if (path === '/applications/@me') return { verify_key: 'abc' };
				if (path.endsWith('/i-1')) return { location: { channel_id: '42' } };
				if (path.endsWith('/i-junk')) throw Object.assign(new Error('Activity ID is invalid'), { status: 400, code: 50225 });
				throw Object.assign(new Error('Discord said no'), { status: path.endsWith('/broken') ? 500 : 404 });
			},
		},
		channels: { cache: new Map([['42', { isDMBased: () => false, guild: { id: 'g', members: { fetch: async (id: string) => (id === 'alex' ? { displayName: 'Alex' } : Promise.reject(new Error('unknown'))) } } }]]) },
		manager: {
			search: async () => ({
				tracks: [
					{ info: { sourceName: 'youtube', uri: 'https://youtu.be/a', title: 'A', duration: 61_400, author: 'B' } },
					{ info: { sourceName: 'youtube', uri: 'https://youtu.be/live', isStream: true } },
					{ info: { sourceName: 'deezer', uri: 'https://deezer.com/1' } },
				],
			}),
		},
	};
	const fastify = Fastify();
	// As in server.ts.
	fastify.addHook('preHandler', sanitizeRequestBody);
	await fastify.register(watchRoutes, { prefix: '/internal/watch', bots: [{ isReady: () => false, childEnv: { clientId: 'other' }, channels: { cache: new Map() } } as any, bot as any], secret, savePlay: async ({ where, create, update }) => {
		const saved = state.rows.get(where.id!);
		// Like Prisma, which leaves a field alone when its new value is undefined.
		const { id, ...row } = saved ? { ...saved, ...Object.fromEntries(Object.entries(update).filter(([, value]) => value !== undefined)) } : create;
		state.rows.set(where.id!, row);
	} });
	try {
		await run(async (path, key = secret, body) => {
			const response = await fastify.inject({ method: body ? 'POST' : 'GET', payload: body, url: `/internal/watch${path}`, headers: { authorization: `Bearer ${key}` } });
			return { status: response.statusCode, body: response.json() };
		}, state);
	} finally {
		await fastify.close();
	}
}

test('only the player gets answers', () =>
	withRoutes(async (get, bot) => {
		for (const key of ['', 'wrong', `${secret}x`]) assert.equal((await get('/app', key)).status, 401);
		assert.deepEqual(bot.asked, []);
		assert.deepEqual((await get('/app?app=app')).body, { publicKey: 'abc' });
		for (const unknown of ['', '?app=stranger']) assert.deepEqual((await get(`/app${unknown}`)).body, { publicKey: null });
		assert.deepEqual(bot.asked, ['/applications/@me']);
		bot.ready = false;
		assert.equal((await get('/app')).status, 503);
	}));

test('the player learns the channel, a name and search results', () =>
	withRoutes(async (get, bot) => {
		assert.deepEqual((await get('/channel?app=app&instance=i-1')).body, { channelId: '42' });
		assert.deepEqual(bot.asked, ['/applications/app/activity-instances/i-1']);
		for (const id of ['gone', 'i-junk']) assert.deepEqual((await get(`/channel?app=app&instance=${id}`)).body, { channelId: null });
		assert.equal((await get('/channel?app=app&instance=broken')).status, 500, 'an error is not the same as a closed Activity');
		const asked = bot.asked.length;
		for (const bad of ['', '?app=app', '?instance=i-1', '?app=stranger&instance=i-1', '?app=app&instance=..%2F..%2Fusers', '?app=app&instance=a&instance=b']) assert.deepEqual((await get(`/channel${bad}`)).body, { channelId: null });
		assert.equal(bot.asked.length, asked);

		assert.deepEqual((await get('/name?channel=42&user=alex')).body, { name: 'Alex' });
		for (const other of ['?channel=42&user=sam', '?channel=1&user=alex', '']) assert.deepEqual((await get(`/name${other}`)).body, { name: '' });
		assert.deepEqual((await get('/search?text=a')).body, { results: [{ url: 'https://youtu.be/a', title: 'A', seconds: 61, author: 'B' }] });
	}));

test('what people watched is saved once per id, and junk is refused as a whole', async () => {
	const play = {
		id: 'a'.repeat(24), channelId: '42', url: 'https://vt.tiktok.com/abc', title: 'T'.repeat(300), duration: 60, addedBy: null,
		startedAt: Date.UTC(2027, 0, 1), times: 1, seconds: 50, crowd: 2, viewers: [{ id: 'alex', seconds: 50 }],
	};
	await withRoutes(async (get, { rows }) => {
		assert.equal((await get('/plays', 'wrong', { plays: [play] })).status, 401);
		for (const junk of [{}, { plays: 5 }, { plays: [{ ...play, id: 'x' }] }, { plays: [play, { ...play, seconds: -1 }] }, { plays: [{ ...play, viewers: [{ id: { $ne: 1 }, seconds: 1 }] }] }])
			assert.equal((await get('/plays', secret, junk)).status, 400);
		assert.equal(rows.size, 0);

		assert.deepEqual(await get('/plays', secret, { plays: [play, { ...play, id: 'b'.repeat(24), channelId: '1' }] }), { status: 200, body: { saved: 2 } });
		await get('/plays', secret, { plays: [{ ...play, id: 'c'.repeat(24), url: `${play.url}?${'x'.repeat(9000)}` }] });
		assert.equal(rows.get('c'.repeat(24)).url.length, 2000);
		await get('/plays', secret, { plays: [{ ...play, times: 2, seconds: 110, viewers: [{ id: 'alex', seconds: 110 }] }] });
		assert.equal(rows.size, 3);
		assert.deepEqual(rows.get(play.id), {
			channelId: '42', url: play.url, title: 'T'.repeat(200), duration: 60, addedBy: null, startedAt: new Date(play.startedAt),
			times: 2, seconds: 110, crowd: 2, guildId: 'g', source: 'tiktok', viewers: [{ u: 'alex', s: 110 }],
		});
		assert.equal(rows.get('b'.repeat(24)).guildId, null, 'the bot has left that server');

		await get('/plays', secret, { plays: [{ ...play, channelId: '1', times: 3 }] });
		assert.deepEqual([rows.get(play.id).times, rows.get(play.id).guildId], [3, 'g'], 'a server that is already known stays');

		const titles = { 'A <B> C': 'A <B> C', [`${'T'.repeat(199)}\u{1F3AC}`]: `${'T'.repeat(199)}\uFFFD` };
		for (const [title, saved] of Object.entries(titles)) {
			await get('/plays', secret, { plays: [{ ...play, title }] });
			assert.equal(rows.get(play.id).title, saved);
		}
	});
});
