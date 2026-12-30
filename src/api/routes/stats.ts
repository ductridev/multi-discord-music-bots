import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { StatsController, type StatsQuery } from '../controllers/StatsController';
import { resolveTimeZone, TIME_PERIODS } from '../controllers/statsPeriods';

const discordId = z.string().regex(/^\d{17,20}$/, 'must be a Discord ID');

const querySchema = z.object({
	period: z.enum(TIME_PERIODS).default('last_24_hours'),
	guildId: discordId.optional(),
	tz: z
		.string()
		.default('Asia/Ho_Chi_Minh')
		.transform((name, ctx) => {
			const zone = resolveTimeZone(name);
			if (zone) return zone;
			ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'must be an IANA time zone' });
			return z.NEVER;
		}),
});

const historySchema = z.object({
	days: z.coerce.number().int().min(1).max(30).default(7),
	clientId: discordId.optional(),
});

const filteredRoutes: Record<string, (query: StatsQuery) => Promise<unknown>> = {
	'/charts/plays': StatsController.getPlaysChart,
	'/charts/listeners': StatsController.getListenersChart,
	'/charts/sources': StatsController.getSourcesChart,
	'/charts/hours': StatsController.getHoursChart,
	'/charts/weekdays': StatsController.getWeekdaysChart,
	'/lists/tracks': StatsController.getTopTracks,
	'/lists/requesters': StatsController.getTopRequesters,
	'/lists/commands': StatsController.getTopCommands,
	'/lists/servers': StatsController.getTopServers,
};

/** The session is checked in server.ts, which also turns invalid input into a 400 and a failure into a 500. */
export async function statsRoutes(fastify: FastifyInstance) {
	fastify.get('/overview', async () => ({ success: true, data: await StatsController.getOverview() }));
	fastify.get('/bots', async () => ({ success: true, data: StatsController.getBots() }));
	fastify.get('/servers', async () => ({ success: true, data: StatsController.getServers() }));

	fastify.get('/history', async request => {
		const { days, clientId } = historySchema.parse(request.query);
		return { success: true, data: await StatsController.getHistory(days, clientId) };
	});

	for (const [path, load] of Object.entries(filteredRoutes)) {
		fastify.get(path, async request => ({ success: true, data: await load(querySchema.parse(request.query)) }));
	}
}
