import assert from 'node:assert/strict';
import test from 'node:test';
import { nextVoiceLoss } from './voiceLoss';

test('two losses in a row reconnect, the third stops and starts the count again', () => {
	const first = nextVoiceLoss('cleanup', undefined);
	assert.deepEqual(first, { losses: 1, action: 'reconnect' });
	const second = nextVoiceLoss('cleanup', first.losses);
	assert.deepEqual(second, { losses: 2, action: 'reconnect' });
	assert.deepEqual(nextVoiceLoss('cleanup', second.losses), { losses: 0, action: 'stop' });
});

test('only a track that finished resets the count', () => {
	assert.deepEqual(nextVoiceLoss('finished', 2), { losses: 0, action: 'none' });
	for (const reason of ['stopped', 'replaced', 'loadFailed']) {
		assert.deepEqual(nextVoiceLoss(reason, 2), { losses: 2, action: 'none' });
	}
});
