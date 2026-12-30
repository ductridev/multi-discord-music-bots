import assert from 'node:assert/strict';
import test from 'node:test';
import { normaliseRequester } from './requester';

const bot = {
	id: 'bot',
	username: 'Music Bot',
	discriminator: '0001',
	displayAvatarURL: () => 'https://cdn.example/bot.png',
};
const user = {
	id: 'user',
	username: 'Listener',
	discriminator: '0',
	displayAvatarURL: () => 'https://cdn.example/user.png',
};

test('a Discord user becomes a plain requester', () => {
	assert.deepEqual(normaliseRequester(user, bot), {
		id: 'user',
		username: 'Listener',
		avatarURL: 'https://cdn.example/user.png',
		discriminator: '0',
	});
});

test('a transformed requester keeps its identity, also after a JSON round trip', () => {
	const once = normaliseRequester(user, bot);
	assert.deepEqual(normaliseRequester(once, bot), once);
	assert.deepEqual(normaliseRequester(JSON.parse(JSON.stringify(once)), bot), once);
	assert.equal(normaliseRequester({ id: 'user', username: 'Listener' }, bot).id, 'user');
});

test('a requester without an identity falls back to the bot', () => {
	for (const missing of [undefined, null, 'user', {}, { username: 'Listener' }]) {
		assert.equal(normaliseRequester(missing, bot).id, 'bot');
	}
	assert.equal(normaliseRequester(undefined, null).id, '');
});
