import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import jwt from '@fastify/jwt';
import cookie from '@fastify/cookie';
import sensible from '@fastify/sensible';
import { ZodError } from 'zod';
import type { Lavamusic } from '../structures';
import { prisma } from '../database/prisma';
import { env } from '../env';
import { StatsController } from './controllers/StatsController';
import { dashboardSocket } from './websocket/DashboardSocket';
import { authRoutes } from './routes/auth';
import { botRoutes } from './routes/bots';
import { playerRoutes } from './routes/players';
import { statsRoutes } from './routes/stats';
import { watchRoutes } from './routes/watch';
import { wrappedRoutes } from './routes/wrapped';
import {
	authenticateJWT,
	findOwnerSession,
	isUsableJwtSecret,
	SESSION_COOKIE,
	validateCSRF,
} from './middleware/auth';
import { ApiError, loggableError } from './middleware/errors';
import { apiRateLimiter } from './middleware/rateLimit';
import { validationMessage } from './middleware/validation';
import Logger from '../structures/Logger';

const logger = new Logger('API-Server');

/**
 * Starts the dashboard API. Never throws and never ends the process: when it cannot start, the
 * bots keep playing without a dashboard.
 */
export async function startApiServer(bots: Lavamusic[]): Promise<void> {
	if (!isUsableJwtSecret(env.JWT_SECRET)) {
		logger.error(
			'JWT_SECRET is missing, shorter than 16 characters or still the example value. The dashboard API ' +
				'stays off, the bots are not affected. Create a secret with: openssl rand -base64 64',
		);
		return;
	}

	const apiPort = Number(env.API_PORT);
	const dashboardUrls = env.DASHBOARD_URL.split(',').map(url => url.trim()); // Support multiple origins
	const isProduction = process.env.NODE_ENV === 'production';

	// Create Fastify instance with security configurations
	const fastify = Fastify({
		logger: {
			level: isProduction ? 'warn' : 'info',
		},
		// Only a proxy on this host or in a private network may name the client address
		trustProxy: ['loopback', 'uniquelocal'],
		bodyLimit: 1048576, // 1MB limit
		requestIdHeader: 'x-request-id',
		requestIdLogLabel: 'reqId',
	});

	try {
		// Register security plugins
		await fastify.register(helmet, {
			contentSecurityPolicy: {
				directives: {
					defaultSrc: ["'self'"],
					styleSrc: ["'self'", "'unsafe-inline'"],
					scriptSrc: ["'self'"],
					imgSrc: ["'self'", 'data:', 'https:'],
				},
			},
			crossOriginEmbedderPolicy: false,
			crossOriginResourcePolicy: { policy: 'cross-origin' },
			hsts: {
				maxAge: 31536000,
				includeSubDomains: true,
				preload: true,
			},
		});

		await fastify.register(cors, {
			origin: dashboardUrls,
			credentials: true,
			methods: ['GET', 'POST', 'PATCH', 'DELETE'],
			allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
			exposedHeaders: ['Retry-After'],
		});

		await fastify.register(jwt, {
			secret: env.JWT_SECRET,
			sign: {
				expiresIn: '7d',
				algorithm: 'HS256',
			},
			verify: {
				algorithms: ['HS256'],
			},
		});

		await fastify.register(cookie);
		await fastify.register(sensible);

		// Global error handler
		fastify.setErrorHandler((error, request, reply) => {
			if (error instanceof ZodError) {
				return reply.status(400).send({ success: false, error: validationMessage(error) });
			}

			const { statusCode = 500, message } = error as Error & { statusCode?: number };
			if (statusCode >= 500) request.log.error({ err: loggableError(error) }, 'Request failed');

			// Don't expose internal errors
			const isPublic = error instanceof ApiError || statusCode < 500;
			return reply
				.status(statusCode)
				.send({ success: false, error: isPublic ? message : 'Internal server error' });
		});

		fastify.setNotFoundHandler((_request, reply) =>
			reply.status(404).send({ success: false, error: 'Not found' }),
		);

		// Health check
		fastify.get('/health', async () => {
			return {
				status: 'ok',
				uptime: process.uptime(),
				bots: bots.length,
				timestamp: new Date().toISOString(),
			};
		});

		// Register routes
		await fastify.register(authRoutes, { prefix: '/api/auth' });
		await fastify.register(wrappedRoutes, { prefix: '/api/wrapped' });
		await fastify.register(
			async api => {
				// Checked before the body is read, for every route below
				api.addHook('onRequest', authenticateJWT);
				api.addHook('onRequest', apiRateLimiter);
				api.addHook('onRequest', validateCSRF);

				await api.register(botRoutes, { prefix: '/bots' });
				await api.register(playerRoutes, { prefix: '/players' });
				await api.register(statsRoutes, { prefix: '/stats' });
			},
			{ prefix: '/api' },
		);

		if (env.WATCH_SECRET) {
			await fastify.register(watchRoutes, {
				prefix: '/internal/watch',
				bots,
				secret: env.WATCH_SECRET,
				savePlay: play => prisma.watchPlay.upsert({ ...play, select: { id: true } }),
			});
		}

		fastify.addHook('preClose', async () => {
			StatsController.stopRecording();
			// Long-lived sockets would otherwise keep close() waiting
			dashboardSocket.close();
		});

		// Start listening first to get the server
		await fastify.listen({ port: apiPort, host: '0.0.0.0' });
		logger.success(`🚀 API Server running on http://0.0.0.0:${apiPort}`);
		logger.info(`CORS enabled for: ${dashboardUrls.join(', ')}`);

		StatsController.startRecording();

		// Initialize WebSocket after server is listening
		dashboardSocket.initialize(fastify.server, dashboardUrls, async cookieHeader => {
			const token = fastify.parseCookie(cookieHeader ?? '')[SESSION_COOKIE];
			return (await findOwnerSession(fastify, token)) !== null;
		});
	} catch (error) {
		logger.error('Failed to start API server, the dashboard is not available:', loggableError(error));
		await fastify.close().catch(() => undefined);
	}
}
