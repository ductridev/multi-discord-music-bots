import type { Player, Track, TrackStuckEvent } from 'lavalink-client';
import { Event, type Lavamusic } from '../../structures/index';
import { finishPlay } from '../../utils/database/trackPlay';

export default class TrackStuck extends Event {
	constructor(client: Lavamusic, file: string) {
		super(client, file, {
			name: 'trackStuck',
		});
	}

	public async run(player: Player, _track: Track | null, _payload: TrackStuckEvent): Promise<void> {
		await finishPlay(this.client, player, 'stuck');
	}
}
