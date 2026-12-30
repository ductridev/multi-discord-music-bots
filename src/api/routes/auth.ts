import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { DashboardUser } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { env } from '../../env';
import { readDiscordProfile } from '../discordProfile';
import {
	authenticateJWT,
	csrfTokenFor,
	endSession,
	findOwnerSession,
	SESSION_COOKIE,
	validateCSRF,
} from '../middleware/auth';
import { ApiError } from '../middleware/errors';
import { apiRateLimiter, loginRateLimiter } from '../middleware/rateLimit';
import { loginSchema, objectIdDate } from '../middleware/validation';

const DAY_MS = 24 * 60 * 60 * 1000;
const SESSION_MS = 7 * DAY_MS;
// However often it is refreshed, a session ends this long after the sign-in
const MAX_SESSION_AGE_MS = 30 * DAY_MS;

const cookieOptions = {
	httpOnly: true,
	secure: process.env.NODE_ENV === 'production',
	sameSite: 'lax',
	path: '/',
} as const;

function toUser(user: DashboardUser) {
	return {
		id: user.id,
		discordId: user.discordId,
		username: user.username,
		avatar: user.avatar,
		role: user.role,
		createdAt: user.createdAt,
		lastLogin: user.lastLogin,
	};
}

export async function authRoutes(fastify: FastifyInstance) {
	// The random id keeps a session token unguessable, even for somebody who knows the secret
	const signToken = (user: DashboardUser) =>
		fastify.jwt.sign({ discordId: user.discordId, role: user.role, jti: randomUUID() });

	// Discord OAuth2 callback
	fastify.post('/discord', { onRequest: loginRateLimiter }, async (request, reply) => {
		const { code } = loginSchema.parse(request.body);
		const profile = await readDiscordProfile(code, request.log);

		if (!env.OWNER_IDS?.includes(profile.id)) {
			request.log.warn(`Dashboard sign-in refused for Discord user ${profile.id}`);
			throw new ApiError(403, 'Only bot owners can use this dashboard.');
		}

		// Create or update user
		const details = { username: profile.username, avatar: profile.avatar, role: 'owner' };
		const user = await prisma.dashboardUser.upsert({
			where: { discordId: profile.id },
			update: { ...details, lastLogin: new Date() },
			create: { discordId: profile.id, ...details },
		});

		const token = signToken(user);
		await prisma.dashboardSession.create({
			data: {
				userId: user.id,
				token,
				expiresAt: new Date(Date.now() + SESSION_MS),
				ipAddress: request.ip,
				userAgent: request.headers['user-agent'],
			},
		});

		reply.setCookie(SESSION_COOKIE, token, { ...cookieOptions, maxAge: SESSION_MS / 1000 });
		return { success: true, user: toUser(user), csrfToken: csrfTokenFor(token) };
	});

	// Get current user
	fastify.get('/me', { onRequest: [authenticateJWT, apiRateLimiter] }, async request => ({
		success: true,
		user: toUser(request.dashboardUser!),
		csrfToken: csrfTokenFor(request.cookies[SESSION_COOKIE]!),
	}));

	// Refresh token
	fastify.post(
		'/refresh',
		{ onRequest: [authenticateJWT, apiRateLimiter, validateCSRF] },
		async (request, reply) => {
			const session = await findOwnerSession(fastify, request.cookies[SESSION_COOKIE]);
			const endsAt = session ? objectIdDate(session.id).getTime() + MAX_SESSION_AGE_MS : 0;
			const expiresAt = new Date(Math.min(Date.now() + SESSION_MS, endsAt));
			if (!session || expiresAt <= new Date()) throw new ApiError(401, 'Session expired');

			const token = signToken(session.user);
			await prisma.dashboardSession.update({ where: { id: session.id }, data: { token, expiresAt } });

			reply.setCookie(SESSION_COOKIE, token, { ...cookieOptions, expires: expiresAt });
			return { success: true, user: toUser(session.user), csrfToken: csrfTokenFor(token) };
		},
	);

	// Logout
	fastify.post('/logout', async (request, reply) => {
		await endSession(request);
		reply.clearCookie(SESSION_COOKIE, cookieOptions);
		return { success: true };
	});
}
