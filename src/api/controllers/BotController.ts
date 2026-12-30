import type { BotConfig, Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { activeBots } from '../../index';
import { shardStart, withBotLock } from '../../shard';
import Logger from '../../structures/Logger';
import { ApiError, loggableError } from '../middleware/errors';
import {
	BOT_STATUSES,
	objectIdDate,
	toBotName,
	type CreateBotBody,
	type UpdateBotBody,
} from '../middleware/validation';
import { dashboardSocket } from '../websocket/DashboardSocket';

const logger = new Logger('BotController');

// Discord sends the servers within about 15 seconds after the login
const READY_TIMEOUT_MS = 20_000;

const runningBot = (clientId: string) => activeBots.find(bot => bot.childEnv.clientId === clientId);

/** The bot as the dashboard sees it. The input type has no token, so none can slip through. */
function toBot(bot: Omit<BotConfig, 'token'>) {
	const client = runningBot(bot.clientId);
	const isOnline = client?.isReady() ?? false;
	const ping = client?.ws.ping ?? -1;

	return {
		id: bot.id,
		clientId: bot.clientId,
		name: bot.name,
		avatar: client?.user?.displayAvatarURL({ extension: 'png', size: 256 }) ?? null,
		prefix: bot.prefix,
		status: BOT_STATUSES.find(status => status === bot.status) ?? 'online',
		activity: bot.activity,
		activityType: bot.activityType ?? 0,
		active: bot.active,
		messageContentIntent: bot.messageContentIntent,
		isOnline,
		guildCount: client?.guilds.cache.size ?? 0,
		userCount: client?.guilds.cache.reduce((total, guild) => total + (guild.memberCount ?? 0), 0) ?? 0,
		playerCount: client?.manager?.players.size ?? 0,
		uptime: Math.floor((client?.uptime ?? 0) / 1000),
		ping: isOnline && ping >= 0 ? Math.round(ping) : null,
		createdAt: objectIdDate(bot.id).toISOString(),
	};
}

/** Finds a bot by its database id or its Discord client id. */
async function findBot(id: string) {
	const bot = await prisma.botConfig.findUnique({
		where: id.length === 24 ? { id } : { clientId: id },
		omit: { token: true },
	});
	if (!bot) throw new ApiError(404, 'Bot not found');
	return bot;
}

async function assertNameIsFree(name: string, clientId: string): Promise<void> {
	// Saved queues and players are stored by bot name, so two bots with one name would share them
	const other = await prisma.botConfig.findFirst({
		where: { name, clientId: { not: clientId } },
		select: { id: true },
	});
	if (other) throw new ApiError(409, 'Another bot already has this name');
}

async function saveBot(clientId: string, data: Prisma.BotConfigUpdateInput) {
	return await prisma.botConfig.update({ where: { clientId }, data, omit: { token: true } });
}

/** Starts a bot the way the process start does and waits until it is online. */
async function launch(clientId: string): Promise<void> {
	const config = await prisma.botConfig.findUniqueOrThrow({ where: { clientId } });

	try {
		const client = await shardStart(config);
		const deadline = Date.now() + READY_TIMEOUT_MS;
		while (!client.isReady() && Date.now() < deadline) {
			await new Promise(resolve => setTimeout(resolve, 250));
		}
		if (!client.isReady()) {
			await client.stop();
			throw new Error('Discord did not report the bot as ready in time');
		}
	} catch (error) {
		logger.error(`Failed to start bot ${clientId}:`, loggableError(error));
		throw new ApiError(500, 'The bot could not start. Check its token in the Discord developer portal and the bot log.');
	}
}

async function fetchBotUser(token: string): Promise<{ id: string; username: string }> {
	const response = await fetch('https://discord.com/api/v10/users/@me', {
		headers: { Authorization: `Bot ${token}` },
		signal: AbortSignal.timeout(10_000),
	}).catch(() => null);

	if (response?.status === 401) throw new ApiError(400, 'Discord does not accept this bot token');
	if (!response?.ok) throw new ApiError(500, 'Could not reach Discord to check the token. Please try again.');
	return (await response.json()) as { id: string; username: string };
}

export class BotController {
	// Get all bots
	static async getAllBots() {
		const bots = await prisma.botConfig.findMany({ orderBy: { name: 'asc' }, omit: { token: true } });
		return bots.map(toBot);
	}

	// Get specific bot
	static async getBot(id: string) {
		return toBot(await findBot(id));
	}

	// Create new bot
	static async createBot({ token, name, ...settings }: CreateBotBody) {
		const user = await fetchBotUser(token);
		const clientId = user.id;

		return await withBotLock(clientId, async () => {
			const existing = await prisma.botConfig.findUnique({ where: { clientId }, select: { id: true } });
			if (existing) throw new ApiError(409, 'This bot already exists');

			const botName = name ?? (toBotName(user.username) || clientId);
			await assertNameIsFree(botName, clientId);

			const bot = await prisma.botConfig.create({
				data: { ...settings, name: botName, token, clientId },
				omit: { token: true },
			});
			logger.success(`Created new bot: ${bot.name} (${clientId})`);

			// The bot exists from here on. A failed start shows as offline and can be tried again.
			await launch(clientId).catch(() => null);
			dashboardSocket.botsChanged(clientId);
			return toBot(bot);
		});
	}

	// Update bot
	static async updateBot(id: string, changes: UpdateBotBody) {
		const { clientId } = await findBot(id);

		return await withBotLock(clientId, async () => {
			if (changes.name) await assertNameIsFree(changes.name, clientId);
			const bot = await saveBot(clientId, changes);

			const client = runningBot(clientId);
			if (client) {
				// Prefix lookups and presence updates read childEnv
				Object.assign(client.childEnv, changes);
				if (changes.status || changes.activity !== undefined || changes.activityType !== undefined) {
					client.applyPresence();
				}
			}

			logger.success(`Updated bot: ${bot.name} (${clientId})`);
			dashboardSocket.botsChanged(clientId);
			return toBot(bot);
		});
	}

	// Delete bot
	static async deleteBot(id: string) {
		const { clientId } = await findBot(id);

		return await withBotLock(clientId, async () => {
			await runningBot(clientId)?.stop();
			await prisma.$transaction([
				prisma.guildBotConfig.deleteMany({ where: { botClientId: clientId } }),
				prisma.stay.deleteMany({ where: { botClientId: clientId } }),
				prisma.botConfig.delete({ where: { clientId }, select: { id: true } }),
			]);

			logger.success(`Deleted bot: ${clientId}`);
			dashboardSocket.botsChanged(clientId);
			return clientId;
		});
	}

	// Start bot
	static async startBot(id: string) {
		const { clientId } = await findBot(id);

		return await withBotLock(clientId, async () => {
			const { active } = await findBot(clientId);
			const running = runningBot(clientId);
			if (running && active) throw new ApiError(409, 'This bot is already running');

			const bot = await saveBot(clientId, { active: true });
			if (!running) await launch(clientId);
			dashboardSocket.botsChanged(clientId);
			return toBot(bot);
		});
	}

	// Stop bot
	static async stopBot(id: string) {
		const { clientId } = await findBot(id);

		return await withBotLock(clientId, async () => {
			const { active } = await findBot(clientId);
			const running = runningBot(clientId);
			if (!running && !active) throw new ApiError(409, 'This bot is already stopped');

			const bot = await saveBot(clientId, { active: false });
			await running?.stop();
			dashboardSocket.botsChanged(clientId);
			return toBot(bot);
		});
	}

	// Restart bot
	static async restartBot(id: string) {
		const { clientId } = await findBot(id);

		return await withBotLock(clientId, async () => {
			const running = runningBot(clientId);
			if (!running) throw new ApiError(409, 'This bot is not running');

			await running.stop();
			await launch(clientId);
			return toBot(await findBot(clientId));
		});
	}
}
