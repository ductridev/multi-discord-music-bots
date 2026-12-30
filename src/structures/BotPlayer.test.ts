import assert from 'node:assert/strict';
import test from 'node:test';
import BotPlayer from './BotPlayer';

test('saved player data survives a JSON round trip, running state does not', () => {
	const player: BotPlayer = Object.assign(Object.create(BotPlayer.prototype), { guildId: 'guild', data: {} });
	player.setData('autoplay', false);
	player.setData('messageId', '123456789012345678');
	player.setData('skipVotes', new Set(['user']));

	const saved = JSON.parse(JSON.stringify(player));
	assert.equal(saved.guildId, 'guild');
	assert.deepEqual(saved.data, { autoplay: false, messageId: '123456789012345678' });
});
