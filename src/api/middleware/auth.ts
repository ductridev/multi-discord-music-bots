import { createHmac, timingSafeEqual } from 'node:crypto';
import type { DashboardUser } from '@prisma/client';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { prisma } from '../../database/prisma';
import { env } from '../../env';
import { loggableError } from './errors';

declare module 'fastify' {
	interface FastifyRequest {
		dashboardUser?: DashboardUser;
	}
}

export const SESSION_COOKIE = 'dashboard_session';

/** Whether JWT_SECRET can protect sessions: long enough, and not the published example value. */
export function isUsableJwtSecret(secret: string | undefined): secret is string {
	return !!secret && secret.length >= 16 && !secret.startsWith('your-super-secret-jwt-key');
}

/**
 * The session a cookie belongs to, or null when it does not give access. OWNER_IDS is checked
 * here, on every request, so a removed owner is out at once.
 */
export async function findOwnerSession(fastify: FastifyInstance, token: string | undefined) {
	if (!token) return null;

	try {
		fastify.jwt.verify(token);
	} catch {
		return null;
	}

	const session = await prisma.dashboardSession.findUnique({
		where: { token },
		include: { user: true },
	});

	if (!session || session.expiresAt < new Date()) return null;
	if (!env.OWNER_IDS?.includes(session.user.discordId)) return null;
	return session;
}

/**
 * Require a valid session cookie of a current owner
 */
export async function authenticateJWT(request: FastifyRequest, reply: FastifyReply) {
	if (request.dashboardUser) return;

	const session = await findOwnerSession(request.server, request.cookies[SESSION_COOKIE]);

	if (!session) {
		return reply.status(401).send({ success: false, error: 'Not signed in' });
	}

	// Validate session IP (optional strict mode)
	const strictMode = process.env.SESSION_STRICT_IP === 'true';
	if (strictMode && session.ipAddress && session.ipAddress !== request.ip) {
		request.log.warn(`IP mismatch for session: ${session.ipAddress} vs ${request.ip}`);
		return reply.status(401).send({ success: false, error: 'Session IP mismatch' });
	}

	request.dashboardUser = session.user;
}

/**
 * The CSRF token of a session. Derived instead of stored: it survives a restart and is the same
 * in every tab.
 */
export function csrfTokenFor(sessionToken: string): string {
	return createHmac('sha256', env.JWT_SECRET!).update(`csrf:${sessionToken}`).digest('hex');
}

/**
 * CSRF protection middleware for state-changing operations. Runs after authenticateJWT.
 */
export async function validateCSRF(request: FastifyRequest, reply: FastifyReply) {
	// Skip CSRF validation for requests that change nothing
	if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return;

	const expected = Buffer.from(csrfTokenFor(request.cookies[SESSION_COOKIE] ?? ''));
	const received = Buffer.from(String(request.headers['x-csrf-token'] ?? ''));

	if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
		return reply.status(403).send({ success: false, error: 'Invalid CSRF token' });
	}
}

/** Ends the session of a cookie. Never throws: signing out must always work. */
export async function endSession(request: FastifyRequest): Promise<void> {
	const token = request.cookies[SESSION_COOKIE];
	if (!token) return;

	try {
		// Only tokens signed here can have a row, an expired one included
		request.server.jwt.verify(token, { ignoreExpiration: true });
		await prisma.dashboardSession.deleteMany({ where: { token } });
	} catch (error) {
		request.log.warn({ err: loggableError(error) }, 'Could not delete the session');
	}
}
