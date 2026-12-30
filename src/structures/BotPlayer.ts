import { Player, type PlayerJson } from 'lavalink-client';

/** Player data that has to survive a restart. Votes and other running state start fresh. */
const SAVED_DATA = ['autoplay', 'summonUserId', 'messageId'];

/** lavalink-client leaves a player's own data out of its JSON, so every saved player would lose it. */
export default class BotPlayer extends Player {
	public toJSON(): PlayerJson {
		return {
			...super.toJSON(),
			data: Object.fromEntries(SAVED_DATA.map(key => [key, this.getData(key)])),
		};
	}
}
