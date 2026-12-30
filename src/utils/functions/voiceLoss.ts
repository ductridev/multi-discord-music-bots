/** Each one costs about 70 seconds of silence. */
const MAX_VOICE_LOSSES = 3;

/**
 * Lavalink ends a track with "cleanup" when nothing has pulled its audio for a minute, so the voice
 * connection is dead. Ask for a new one first; when that keeps failing, stop instead of burning
 * through the queue.
 */
export function nextVoiceLoss(
	endReason: string,
	losses = 0,
): { losses: number; action: 'none' | 'reconnect' | 'stop' } {
	// Only a track that played to its end proves that the connection works again. A replaced, skipped
	// or unplayable track proves nothing, and resetting on those would let the loop go on forever.
	if (endReason !== 'cleanup') return { losses: endReason === 'finished' ? 0 : losses, action: 'none' };
	if (losses + 1 >= MAX_VOICE_LOSSES) return { losses: 0, action: 'stop' };
	return { losses: losses + 1, action: 'reconnect' };
}
