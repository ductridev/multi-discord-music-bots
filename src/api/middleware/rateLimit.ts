import type { FastifyReply, FastifyRequest } from 'fastify';
import type {} from './auth'; // Declares request.dashboardUser

export interface RateLimitOptions {
	max: number;
	windowMs: number;
	/** Gives a request back once it succeeded, so only failures use up the limit. */
	failuresOnly?: boolean;
	keyGenerator?: (request: FastifyRequest) => string;
}

/**
 * Create a rate limiter middleware
 */
export function createRateLimiter(options: RateLimitOptions) {
	const { max, windowMs, failuresOnly = false, keyGenerator = request => request.ip } = options;

	// The keys come from the network, so this must be a Map: on a plain object `__proto__` would
	// reach Object.prototype. Emptying it at the end of each window also bounds its size.
	const counts = new Map<string, number>();
	let resetAt = 0;

	return async (request: FastifyRequest, reply: FastifyReply) => {
		const now = Date.now();
		if (now >= resetAt) {
			counts.clear();
			resetAt = now + windowMs;
		}

		const key = keyGenerator(request);
		const count = (counts.get(key) ?? 0) + 1;

		if (count > max) {
			const retryAfter = Math.ceil((resetAt - now) / 1000);
			reply.header('Retry-After', retryAfter);
			return reply.status(429).send({
				success: false,
				error: `Too many requests. Try again in ${retryAfter} seconds.`,
			});
		}

		counts.set(key, count);

		if (failuresOnly) {
			const windowEnd = resetAt;
			reply.raw.once('finish', () => {
				if (reply.statusCode < 400 && resetAt === windowEnd) counts.set(key, counts.get(key)! - 1);
			});
		}
	};
}

// After authentication the user is the key: visitors who share an address with the owner (the
// same proxy) cannot use up the owner's requests.
const byUser = (request: FastifyRequest) => request.dashboardUser?.id ?? request.ip;

/**
 * Preset rate limiters for different endpoints
 */

export const loginRateLimiter = createRateLimiter({
	max: 15,
	windowMs: 10 * 60 * 1000,
	failuresOnly: true,
});

// Far above what several open dashboard tabs poll
export const apiRateLimiter = createRateLimiter({
	max: 600,
	windowMs: 60 * 1000,
	keyGenerator: byUser,
});

export const botManagementRateLimiter = createRateLimiter({
	max: 10,
	windowMs: 60 * 1000,
	failuresOnly: true,
	keyGenerator: byUser,
});
