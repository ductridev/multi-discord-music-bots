import type { Requester } from '../../types';

interface BotUser {
	id: string;
	username: string;
	discriminator?: string;
	displayAvatarURL(options: { extension: 'png' }): string;
}

/**
 * Turns a requester into the plain object kept on a track. Accepts a discord.js user as well as
 * an object that was already transformed (restored queues, autoplay, node reconnects), which
 * keeps its identity. Only a requester without an id falls back to the bot.
 */
export function normaliseRequester(requester: any, bot: BotUser | null): Requester {
	const known = requester?.id && typeof requester.id === 'string' ? requester : bot;
	return {
		id: known?.id ?? '',
		username: known?.username ?? '',
		avatarURL:
			typeof known?.displayAvatarURL === 'function'
				? known.displayAvatarURL({ extension: 'png' })
				: known?.avatarURL,
		discriminator: known?.discriminator,
	};
}
