import type { Player, Track, TrackExceptionEvent } from 'lavalink-client';
import { Event, type Lavamusic } from '../../structures/index';
import { finishPlay } from '../../utils/database/trackPlay';

export default class TrackError extends Event {
	constructor(client: Lavamusic, file: string) {
		super(client, file, {
			name: 'trackError',
		});
	}

	public async run(player: Player, _track: Track | null, payload: TrackExceptionEvent): Promise<void> {
		// Also emitted when a queued track cannot be resolved, which says nothing about the open play.
		if (payload?.type !== 'TrackExceptionEvent') return;
		await finishPlay(this.client, player, 'error');
	}
}
