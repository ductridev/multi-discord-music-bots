import type { FastifyInstance } from 'fastify';
import { BotController } from '../controllers/BotController';
import { recordAudit } from '../middleware/audit';
import { botManagementRateLimiter } from '../middleware/rateLimit';
import { botParamsSchema, createBotSchema, updateBotSchema } from '../middleware/validation';

/** Session, request limit and CSRF token are checked in server.ts, for all routes below /api. */
export async function botRoutes(fastify: FastifyInstance) {
	// Get all bots
	fastify.get('/', async () => ({ success: true, data: await BotController.getAllBots() }));

	// Get specific bot
	fastify.get('/:id', async request => {
		const { id } = botParamsSchema.parse(request.params);
		return { success: true, data: await BotController.getBot(id) };
	});

	// Create new bot
	fastify.post('/', { onRequest: botManagementRateLimiter }, async (request, reply) => {
		const body = createBotSchema.parse(request.body);
		const bot = await BotController.createBot(body);
		const { token: _token, ...details } = body;
		await recordAudit(request, 'bot.create', bot.clientId, details);
		return reply.status(201).send({ success: true, data: bot });
	});

	// Update bot
	fastify.patch('/:id', { onRequest: botManagementRateLimiter }, async request => {
		const { id } = botParamsSchema.parse(request.params);
		const body = updateBotSchema.parse(request.body);
		const bot = await BotController.updateBot(id, body);
		await recordAudit(request, 'bot.update', bot.clientId, body);
		return { success: true, data: bot };
	});

	// Delete bot
	fastify.delete('/:id', { onRequest: botManagementRateLimiter }, async request => {
		const { id } = botParamsSchema.parse(request.params);
		const clientId = await BotController.deleteBot(id);
		await recordAudit(request, 'bot.delete', clientId);
		return { success: true, data: null };
	});

	// Start, stop or restart a bot
	for (const action of ['start', 'stop', 'restart'] as const) {
		fastify.post(`/:id/${action}`, { onRequest: botManagementRateLimiter }, async request => {
			const { id } = botParamsSchema.parse(request.params);
			const bot = await BotController[`${action}Bot`](id);
			await recordAudit(request, `bot.${action}`, bot.clientId);
			return { success: true, data: bot };
		});
	}
}
