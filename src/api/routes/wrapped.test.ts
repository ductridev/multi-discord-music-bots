import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import cookie from '@fastify/cookie';
import jwt from '@fastify/jwt';
import Fastify, { type FastifyInstance } from 'fastify';
import { prisma } from '../../database/prisma';
import { initI18n } from '../../structures/I18n';
import { computeWrapped, toRecap } from '../../utils/Wrapped';
import { authenticateJWT, SESSION_COOKIE } from '../middleware/auth';
import { WRAPPED_COOKIE, wrappedRoutes } from './wrapped';

const ANN = '566000000000000001';
const BEN = '566000000000000002';

initI18n({ info: () => {}, warn: () => {} } as any);

const savedRecap = (userId: string) => ({
	...toRecap({
		userId, year: 2026, builtAt: Date.now(), fans: [], historyStart: null, botNames: new Map(), known: new Map(),
		artistsPending: false, commands: [], playlists: { count: 0, songs: 0 },
		stats: computeWrapped([{ g: 'secret-server', b: 'b', u: 'https://x/a', t: userId, d: 60, l: 1, s: Date.parse('2026-05-01T10:00:00Z') }]),
	}),
});

/** The routes as in server.ts, with one route for owners next to them. Records every database call. */
async function start(t: TestContext, now = '2026-12-30T12:00:00+07:00') {
	t.mock.timers.enable({ apis: ['Date'], now: Date.parse(now) });
	const calls: string[] = [];
	const table = (name: string, find: (where: any) => unknown) =>
		new Proxy({}, {
			get: (_target, method: string) => async ({ where }: any) => {
				calls.push(`${name}.${method} ${where.id ?? where.token}`);
				return method === 'findUnique' ? find(where) : null;
			},
		});
	Object.defineProperty(prisma, 'wrappedRecap', {
		configurable: true,
		value: table('wrappedRecap', ({ id }) => ({ data: savedRecap(id.split(':')[1]) })),
	});
	Object.defineProperty(prisma, 'dashboardSession', { configurable: true, value: table('dashboardSession', () => null) });

	const app = Fastify();
	t.after(() => app.close());
	await app.register(jwt, { secret: 'a secret that only the test knows' });
	await app.register(cookie);
	await app.register(wrappedRoutes, { prefix: '/api/wrapped' });
	app.get('/api/bots', { onRequest: authenticateJWT }, async () => 'owners only');
	return { app, calls };
}

const open = (app: FastifyInstance, token?: string, url = '/api/wrapped?year=2026') =>
	app.inject({ url, cookies: token === undefined ? {} : { [WRAPPED_COOKIE]: token } });

test('anybody can sign in with Discord, gets only the own recap, and nothing is saved', async t => {
	const { app, calls } = await start(t);
	const answers: object[] = [{ access_token: 'token' }, { id: ANN, username: 'ann', global_name: 'Ann ✨', avatar: 'abc' }];
	t.mock.method(globalThis, 'fetch', async () => Response.json(answers.shift()));

	const login = await app.inject({ method: 'POST', url: '/api/wrapped/login', payload: { code: 'code' } });
	assert.equal(login.statusCode, 200);
	assert.deepEqual(calls, []);
	const [session] = login.cookies as any[];
	assert.deepEqual([session.name, session.httpOnly, session.path, session.sameSite], [WRAPPED_COOKIE, true, '/api/wrapped', 'Lax']);

	const { data } = (await open(app, session.value)).json();
	assert.deepEqual(data.user, { name: 'Ann ✨', avatar: `https://cdn.discordapp.com/avatars/${ANN}/abc.png?size=256` });
	assert.equal(data.recap.songs[0].title, ANN);
	assert.equal(data.recap.guilds, undefined);
	assert.match(data.texts.vi.persona, /Người mới/);
	assert.match(data.texts.en.thin, /2027/);
	assert.deepEqual(calls, [`wrappedRecap.findUnique 2026:${ANN}`]);
});

test('the sign-in for a Wrapped opens nothing for owners', async t => {
	const { app } = await start(t);
	const token = app.jwt.sign({ listener: { id: BEN, name: 'Ben', avatar: null } });
	assert.equal((await open(app, token)).statusCode, 200);
	for (const name of [SESSION_COOKIE, WRAPPED_COOKIE]) {
		assert.equal((await app.inject({ url: '/api/bots', cookies: { [name]: token } })).statusCode, 401);
	}
});

test('a missing, changed, expired or dashboard token does not open a Wrapped', async t => {
	const { app } = await start(t);
	const listener = { id: ANN, name: 'Ann', avatar: null };
	const [head, , signature] = app.jwt.sign({ listener }).split('.');
	const changed = Buffer.from(JSON.stringify({ listener: { ...listener, id: BEN } })).toString('base64url');
	const refused = {
		missing: undefined,
		empty: '',
		changed: `${head}.${changed}.${signature}`,
		unsigned: `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${changed}.`,
		expired: app.jwt.sign({ listener, iat: 1 }, { expiresIn: 1 }),
		dashboard: app.jwt.sign({ discordId: ANN, role: 'owner', jti: 'x' }),
	};
	for (const [name, token] of Object.entries(refused)) {
		assert.equal((await open(app, token)).statusCode, 401, name);
		assert.equal((await open(app, token, '/api/wrapped/card')).statusCode, 401, name);
	}
});

test('outside of the season nobody gets a Wrapped', async t => {
	const { app, calls } = await start(t, '2027-03-01T00:00:00+07:00');
	const token = app.jwt.sign({ listener: { id: ANN, name: 'Ann', avatar: null } });
	for (const url of ['/api/wrapped', '/api/wrapped?year=2026', '/api/wrapped/card?year=2026']) {
		assert.equal((await open(app, token, url)).statusCode, 404, url);
	}
	// Also without a sign-in, so nobody signs in for nothing.
	assert.equal((await open(app)).statusCode, 404);
	assert.deepEqual(calls, []);
});

test('years without a Wrapped are refused, and the card is a picture to save', async t => {
	const { app } = await start(t);
	const token = app.jwt.sign({ listener: { id: ANN, name: 'Ann', avatar: null } });
	for (const year of ['1999', '2999', '2026.5', 'x']) {
		assert.notEqual((await open(app, token, `/api/wrapped?year=${year}`)).statusCode, 200, year);
	}
	const card = await open(app, token, '/api/wrapped/card?year=2026&lang=en');
	assert.equal(card.headers['content-type'], 'image/webp');
	assert.match(String(card.headers['content-disposition']), /bungo-wrapped-2026\.webp/);
	assert.equal(card.rawPayload.subarray(8, 12).toString(), 'WEBP');
});
