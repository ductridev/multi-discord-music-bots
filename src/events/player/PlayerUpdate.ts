import type { Player } from 'lavalink-client';
// Direct imports (not structures/index) keep this module loadable in unit tests.
import Event from '../../structures/Event';
import type Lavamusic from '../../structures/Lavamusic';
import { hasPlayableQueue } from '../../utils/ResumeState';
import { confirmOpenPlay } from '../../utils/database/openPlay';

export default class PlayerUpdate extends Event {
	constructor(client: Lavamusic, file: string) {
		super(client, file, {
			name: 'playerUpdate',
		});
	}

	public async run(oldPlayer: Player, newPlayer: Player): Promise<void> {
		if (!newPlayer.options.customData) newPlayer.options.customData = {};
		newPlayer.options.customData.botClientId = this.client.childEnv.clientId;
		confirmOpenPlay(newPlayer);
		const newPlayerData = newPlayer.toJSON();

		const shouldSave =
			!oldPlayer ||
			!oldPlayer.node ||
			oldPlayer.voiceChannelId !== newPlayerData.voiceChannelId ||
			oldPlayer.textChannelId !== newPlayerData.textChannelId ||
			oldPlayer.options.selfDeaf !== newPlayerData.options.selfDeaf ||
			oldPlayer.options.selfMute !== newPlayerData.options.selfMute ||
			oldPlayer.node.id !== newPlayerData.nodeId ||
			oldPlayer.node.sessionId !== newPlayerData.nodeSessionId ||
			oldPlayer.options.applyVolumeAsFilter !==
			newPlayerData.options.applyVolumeAsFilter ||
			oldPlayer.options.instaUpdateFiltersFix !==
			newPlayerData.options.instaUpdateFiltersFix ||
			oldPlayer.options.vcRegion !== newPlayerData.options.vcRegion ||
			oldPlayer.queue !== newPlayerData.queue;

		// Rejoining voice after a restart fires this with a blank player before the saved queue is
		// restored; saving it here would erase that queue. Stop and queue end save their own blank
		// queue to the store first, so those still go through.
		const store = this.client.manager.queueStore;
		await store.ensureLoaded();
		const stored = store.get(newPlayer.guildId);
		if (!hasPlayableQueue(newPlayer.queue) && stored && hasPlayableQueue(store.parse(stored))) return;

		if (shouldSave) {
			// Save player queue
			await newPlayer.queue.utils.save();
			await this.client.playerSaver!.set(newPlayerData.guildId, JSON.stringify(newPlayerData));
			// await this.client.db.setSavedPlayerData(newPlayerData, this.client.childEnv.clientId);
		}
	}
}


