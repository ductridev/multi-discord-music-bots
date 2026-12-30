import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { createRateLimiter } from './rateLimit';

type Limiter = ReturnType<typeof createRateLimiter>;

/** Sends one request through the limiter and returns the status the client would get. */
async function hit(limiter: Limiter, ip: string, handlerStatus = 200): Promise<number> {
	const raw = new EventEmitter();
	const reply = {
		statusCode: 200,
		raw,
		header: () => reply,
		status: (code: number) => {
			reply.statusCode = code;
			return reply;
		},
		send: () => reply,
	};
	await limiter({ ip } as FastifyRequest, reply as unknown as FastifyReply);
	if (reply.statusCode !== 429) reply.statusCode = handlerStatus;
	raw.emit('finish');
	return reply.statusCode;
}

test('keys that name object internals are ordinary keys', async () => {
	const limiter = createRateLimiter({ max: 1, windowMs: 60_000 });
	for (const key of ['__proto__', 'constructor', 'toString']) {
		assert.equal(await hit(limiter, key), 200);
		assert.equal(await hit(limiter, key), 429);
	}
	assert.equal(({} as Record<string, unknown>).count, undefined);
	assert.deepEqual(Object.keys(Object.prototype), []);
});

test('limiters and keys do not share a count', async () => {
	const first = createRateLimiter({ max: 1, windowMs: 60_000 });
	const second = createRateLimiter({ max: 1, windowMs: 60_000 });
	assert.equal(await hit(first, 'a'), 200);
	assert.equal(await hit(first, 'a'), 429);
	assert.equal(await hit(first, 'b'), 200);
	assert.equal(await hit(second, 'a'), 200);
});

test('failuresOnly gives successful requests back', async () => {
	const limiter = createRateLimiter({ max: 2, windowMs: 60_000, failuresOnly: true });
	for (let i = 0; i < 10; i++) assert.equal(await hit(limiter, 'a'), 200);
	assert.equal(await hit(limiter, 'a', 401), 401);
	assert.equal(await hit(limiter, 'a', 401), 401);
	assert.equal(await hit(limiter, 'a'), 429);
});

test('a new window starts at zero', async t => {
	t.mock.timers.enable({ apis: ['Date'], now: 1_000 });
	const limiter = createRateLimiter({ max: 1, windowMs: 1_000 });
	assert.equal(await hit(limiter, 'a'), 200);
	assert.equal(await hit(limiter, 'a'), 429);
	t.mock.timers.tick(1_000);
	assert.equal(await hit(limiter, 'a'), 200);
});
