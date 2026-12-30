import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { getCard, getRecap } from '../../services/WrappedService';
import { T } from '../../structures/I18n';
import { Language } from '../../types';
import { FIRST_WRAPPED_YEAR, type Recap, openWrappedYear } from '../../utils/Wrapped';
import { readDiscordProfile } from '../discordProfile';
import { createRateLimiter, loginRateLimiter } from '../middleware/rateLimit';
import { loginSchema } from '../middleware/validation';

interface Listener {
	id: string;
	name: string;
	avatar: string | null;
}

declare module 'fastify' {
	interface FastifyRequest {
		listener?: Listener;
	}
}

export const WRAPPED_COOKIE = 'wrapped_session';
const SESSION_SECONDS = 7 * 24 * 60 * 60;

const cookieOptions = {
	httpOnly: true,
	secure: process.env.NODE_ENV === 'production',
	sameSite: 'lax',
	// The browser sends it to these routes only
	path: '/api/wrapped',
} as const;

const querySchema = z.object({
	year: z.coerce
		.number()
		.int()
		.min(FIRST_WRAPPED_YEAR)
		.refine(year => year <= openWrappedYear(Date.now())!, 'must not be in the future')
		.optional(),
	lang: z.enum(['vi', 'en']).default('vi'),
});

const languages = { vi: Language.Vietnamese, en: Language.EnglishUS };

const wrappedRateLimiter = createRateLimiter({
	max: 60,
	windowMs: 60 * 1000,
	keyGenerator: request => request.listener?.id ?? request.ip,
});

async function requireOpen(_request: FastifyRequest, reply: FastifyReply) {
	if (!openWrappedYear(Date.now())) return reply.status(404).send({ success: false, error: 'No Wrapped is available right now' });
}

async function requireListener(request: FastifyRequest, reply: FastifyReply) {
	try {
		const token = request.cookies[WRAPPED_COOKIE] ?? '';
		// A dashboard token is signed with the same secret, but has no `listener`.
		request.listener = request.server.jwt.verify<{ listener?: Listener }>(token).listener;
	} catch {
		// Missing, changed or expired
	}
	if (!request.listener) return reply.status(401).send({ success: false, error: 'Not signed in' });
}

function textsIn(language: string, recap: Recap) {
	const t = (key: string, vars?: Record<string, string>) => T(language, `cmd.wrapped.${key}`, vars);
	return {
		persona: t(`personas.${recap.persona}.name`),
		personaText: t(`personas.${recap.persona}.text`),
		thin: t('notes.thin', { next: String(recap.year + 1) }),
		none: t('notes.none', { year: String(recap.year) }),
	};
}

/**
 * The page where everybody can open their own Wrapped. Its sign-in is separate from the one of the
 * dashboard: a signed cookie, no row in the database, and no other route accepts it.
 */
export async function wrappedRoutes(fastify: FastifyInstance) {
	fastify.post('/login', { onRequest: loginRateLimiter }, async (request, reply) => {
		const { code } = loginSchema.parse(request.body);
		const profile = await readDiscordProfile(code, request.log);
		const listener: Listener = {
			id: profile.id,
			name: profile.global_name || profile.username,
			avatar: profile.avatar && `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.png?size=256`,
		};

		const token = fastify.jwt.sign({ listener }, { expiresIn: SESSION_SECONDS });
		reply.setCookie(WRAPPED_COOKIE, token, { ...cookieOptions, maxAge: SESSION_SECONDS });
		return { success: true };
	});

	fastify.post('/logout', async (_request, reply) => {
		reply.clearCookie(WRAPPED_COOKIE, cookieOptions);
		return { success: true };
	});

	fastify.get('/', { onRequest: [requireOpen, requireListener, wrappedRateLimiter] }, async (request, reply) => {
		const { year = openWrappedYear(Date.now())! } = querySchema.parse(request.query);
		const { id, name, avatar } = request.listener!;
		const recap = await getRecap(id, year);
		const { guilds: _notShown, ...shown } = recap;

		reply.header('Cache-Control', 'private, no-store');
		return {
			success: true,
			data: { user: { name, avatar }, recap: shown, texts: { vi: textsIn(languages.vi, recap), en: textsIn(languages.en, recap) } },
		};
	});

	fastify.get('/card', { onRequest: [requireOpen, requireListener, wrappedRateLimiter] }, async (request, reply) => {
		const { year = openWrappedYear(Date.now())!, lang } = querySchema.parse(request.query);
		const { id, name, avatar } = request.listener!;
		const card = await getCard('overview', id, await getRecap(id, year), { name, avatar }, languages[lang], lang);

		return reply
			.header('Cache-Control', 'private, no-store')
			.header('Content-Disposition', `attachment; filename="bungo-wrapped-${year}.webp"`)
			.type('image/webp')
			.send(card);
	});
}
