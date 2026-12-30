import type { Lavamusic } from '../../structures/index';
import { saveSessions } from '../../utils/functions/saveSessionsOnExit';
import type { BotPlugin } from '../index';

const antiCrash: BotPlugin = {
	name: 'AntiCrash Plugin',
	version: '1.0.0',
	author: 'Appu',
	initialize: (client: Lavamusic) => {
		const handleExit = async (): Promise<void> => {
			if (client) {
				// Set shutdown flag to prevent player data deletion
				client.isShuttingDown = true;
				client.logger.info('Graceful shutdown initiated - preserving player state...');
				await saveSessions();
				client.logger.star('Disconnecting from Discord...');
				await client.destroy();
				client.logger.success('Successfully disconnected from Discord!');
				process.exit();
			}
		};
		client.processListeners = [
			['unhandledRejection', () => {
				// client.logger.error('Unhandled Rejection at:', promise, 'reason:', reason);
			}],
			['uncaughtException', () => {
				// client.logger.error('Uncaught Exception thrown:');
			}],
			['SIGINT', handleExit],
			['SIGTERM', handleExit],
			['SIGQUIT', handleExit],
		];
		for (const [event, listener] of client.processListeners) process.on(event, listener);
	},
	// Removes the listeners of this bot only; those of the other bots stay in place
	shutdown: (client: Lavamusic) => {
		for (const [event, listener] of client.processListeners) process.off(event, listener);
		client.processListeners = [];
	},
};

export default antiCrash;


