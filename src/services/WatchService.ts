import { env } from '../env';

/** The video player runs on its own (watch-service). Without these settings /watch opens Discord's Watch Together. */
export const hasWatchService = () => !!(env.WATCH_CLIENT_ID && env.WATCH_URL && env.WATCH_SECRET);

export type WatchAnswer =
	| { error: 'unsupported' | 'no_results' }
	/** `added` is null when nothing was asked for. The player then opens empty. */
	| { added: 'playing' | 'queued' | 'busy' | 'full' | null; url?: string; title?: string };

/** Plays a link or the first search result in a voice channel. Fails when the player is not running. */
export async function askWatchService(channelId: string, text: string, by: { id: string; name: string }): Promise<WatchAnswer> {
	const response = await fetch(`${env.WATCH_URL!.replace(/\/+$/, '')}/watch`, {
		method: 'POST',
		headers: { authorization: `Bearer ${env.WATCH_SECRET}`, 'content-type': 'application/json' },
		body: JSON.stringify({ channelId, text, by }),
		signal: AbortSignal.timeout(20_000),
	});
	if (!response.ok) {
		await response.body?.cancel();
		throw new Error(`The video player answered HTTP ${response.status}`);
	}
	return (await response.json()) as WatchAnswer;
}
