import type { LavalinkNode, Player, StoredQueue } from 'lavalink-client';

/**
 * Whether a saved queue has anything for the resume fallback to replay.
 *
 * Returns `undefined` when no queue was saved at all, so callers can keep the
 * previous behaviour for data written before queues were persisted.
 */
export function hasPlayableQueue(queue?: Partial<StoredQueue> | null): boolean | undefined {
	if (!queue) return undefined;
	return !!queue.current || (queue.tracks?.length ?? 0) > 0;
}

/**
 * Reconnect a trackless player to voice on a fresh Lavalink session.
 *
 * Reuses the cached Discord voice data so the bot does not leave the channel,
 * or asks Discord to issue it again when any part is missing.
 */
export async function restoreIdleVoice(
	node: Pick<LavalinkNode, 'updatePlayer'>,
	player: Pick<Player, 'guildId' | 'voice' | 'voiceChannelId' | 'connect'>,
): Promise<void> {
	const { token, endpoint, sessionId } = player.voice ?? {};
	const channelId = player.voice?.channelId ?? player.voiceChannelId;
	if (!channelId) return;
	if (!token || !endpoint || !sessionId) {
		await player.connect();
		return;
	}
	const res = (await node.updatePlayer({ guildId: player.guildId, playerOptions: { voice: { token, endpoint, sessionId, channelId } } })) as unknown as
		| { status?: number; message?: string }
		| undefined;
	// lavalink-client throws only on 404; other Lavalink errors come back as a response body.
	if ((res?.status ?? 0) >= 400) throw new Error(`Lavalink rejected voice update (${res?.status}): ${res?.message ?? 'no message'}`);
}
