import type { FastifyInstance } from 'fastify';
import { PlayerController } from '../controllers/PlayerController';
import { recordAudit } from '../middleware/audit';
import { guildParamsSchema, playerControlSchema } from '../middleware/validation';

/** Session, request limit and CSRF token are checked in server.ts, for all routes below /api. */
export async function playerRoutes(fastify: FastifyInstance) {
	// Get all active players
	fastify.get('/', async () => ({ success: true, data: PlayerController.getAllPlayers() }));

	// Control player
	fastify.post('/:guildId/control', async request => {
		const { guildId } = guildParamsSchema.parse(request.params);
		const body = playerControlSchema.parse(request.body);
		const player = await PlayerController.controlPlayer(guildId, body);
		await recordAudit(request, `player.${body.action}`, guildId, body);
		return { success: true, data: player };
	});
}
