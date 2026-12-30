import assert from 'node:assert/strict';
import test from 'node:test';
import type { Guild } from 'discord.js';
import type { Player } from 'lavalink-client';
import { confirmOpenPlay, countListeners, getOpenPlay } from './openPlay';

test('countListeners counts people without a cached member and skips bots', () => {
	const states = [
		{ id: 'person', channelId: 'vc', member: { user: { bot: false } } },
		{ id: 'uncached', channelId: 'vc', member: null },
		{ id: 'cached-bot', channelId: 'vc', member: { user: { bot: true } } },
		{ id: 'uncached-bot', channelId: 'vc', member: null },
		{ id: 'elsewhere', channelId: 'other', member: { user: { bot: false } } },
	];
	const guild = {
		client: { users: { cache: new Map([['uncached-bot', { bot: true }]]) } },
		voiceStates: {
			cache: { filter: (keep: (state: unknown) => boolean) => ({ size: states.filter(keep).length }) },
		},
	} as unknown as Guild;
	assert.equal(countListeners(guild, 'vc'), 2);
	assert.equal(countListeners(guild, null), 0);
	assert.equal(countListeners(undefined, 'vc'), 0);
});

test('a play loaded from saved data becomes live only when its track is current', () => {
	const player = {
		options: { customData: { openPlay: { identifier: 'a', carried: true } } },
		queue: { current: { info: { identifier: 'b' } } },
	};
	confirmOpenPlay(player as unknown as Player);
	assert.equal(getOpenPlay(player as unknown as Player)?.carried, true);
	player.queue.current.info.identifier = 'a';
	confirmOpenPlay(player as unknown as Player);
	assert.equal(getOpenPlay(player as unknown as Player)?.carried, undefined);
});
