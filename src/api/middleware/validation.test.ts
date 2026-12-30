import assert from 'node:assert/strict';
import test from 'node:test';
import {
	botParamsSchema,
	createBotSchema,
	objectIdDate,
	playerControlSchema,
	toBotName,
	updateBotSchema,
	validationMessage,
} from './validation';

const clientId = '123456789012345678';
// Right shape, not a real token
const token = `${'a'.repeat(24)}.${'b'.repeat(6)}.${'c'.repeat(38)}`;

test('player control needs a client id and a known action', () => {
	assert.ok(playerControlSchema.safeParse({ clientId, action: 'pause' }).success);
	assert.ok(!playerControlSchema.safeParse({ action: 'pause' }).success);
	assert.ok(!playerControlSchema.safeParse({ clientId, action: 'seek' }).success);
	assert.ok(!playerControlSchema.safeParse({ clientId, action: 'pause', extra: 1 }).success);
});

test('volume is an integer from 0 to 100 and required for its action', () => {
	const parse = (volume?: unknown) => playerControlSchema.safeParse({ clientId, action: 'volume', volume }).success;
	assert.ok(parse(0));
	assert.ok(parse(100));
	for (const volume of [undefined, -1, 101, 50.5, '50', NaN]) assert.ok(!parse(volume), String(volume));
});

test('a new bot needs a token and a prefix', () => {
	assert.ok(createBotSchema.safeParse({ token, prefix: '!' }).success);
	assert.ok(!createBotSchema.safeParse({ prefix: '!' }).success);
	assert.ok(!createBotSchema.safeParse({ token: 'not a token', prefix: '!' }).success);
	assert.ok(!createBotSchema.safeParse({ token: `${token}\r\nX-Header: 1`, prefix: '!' }).success);
	assert.ok(!createBotSchema.safeParse({ token, prefix: '!', clientId }).success);
});

test('a rejected token is not repeated in the message', () => {
	const result = createBotSchema.safeParse({ token: 'secret-value', prefix: '!' });
	assert.ok(result.error);
	assert.ok(!validationMessage(result.error).includes('secret-value'));
});

test('a bot update accepts the editable fields only', () => {
	assert.deepEqual(updateBotSchema.parse({ prefix: 'm! ', activity: '' }), { prefix: 'm! ', activity: null });
	for (const body of [
		{},
		{ token },
		{ clientId },
		{ active: false },
		{ guildConfigs: { connect: [] } },
		{ prefix: ' ' },
		{ status: 'offline' },
		{ activityType: 6 },
	]) {
		assert.ok(!updateBotSchema.safeParse(body).success, JSON.stringify(Object.keys(body)));
	}
});

test('a bot name is always a valid file name', () => {
	assert.ok(updateBotSchema.safeParse({ name: '[1b] BuNgo Bot Music' }).success);
	assert.ok(!updateBotSchema.safeParse({ name: '../../other' }).success);
	assert.equal(toBotName('../AC/DC: live'), '.. AC DC  live');
});

test('bot ids are client ids or database ids', () => {
	assert.ok(botParamsSchema.safeParse({ id: clientId }).success);
	assert.ok(botParamsSchema.safeParse({ id: '507f1f77bcf86cd799439011' }).success);
	assert.ok(!botParamsSchema.safeParse({ id: 'abc' }).success);
	assert.equal(objectIdDate('507f1f77bcf86cd799439011').toISOString(), '2012-10-17T21:13:27.000Z');
});
