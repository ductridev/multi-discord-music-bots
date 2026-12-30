import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';

// env.ts refuses to load without it.
process.env.NODES ??= '[]';
const { env } = require('../../env') as typeof import('../../env');
// The real structures/index also loads src/index.ts, and that starts the bots.
const structures = require.resolve('../../structures/index');
require.cache[structures] = Object.assign(new Module(structures), { exports: { Command: require('../../structures/Command').default }, loaded: true });
const { default: Watch } = require('./Watch') as typeof import('./Watch');

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
	Object.assign(env, { WATCH_URL: undefined, WATCH_SECRET: undefined });
});

/** Runs /watch in a voice channel where music plays, and lists what it did in order. */
async function watch(text: string, { player = true, inVoice = true, invite = true, pause = true } = {}) {
	Object.assign(env, player ? { WATCH_URL: 'http://player', WATCH_SECRET: 's' } : { WATCH_URL: undefined, WATCH_SECRET: undefined });
	const did: string[] = [];
	const step = (name: string, works: boolean) => {
		did.push(name);
		if (!works) throw new Error(name);
	};
	globalThis.fetch = async () => {
		step('video', true);
		return Response.json({ added: 'queued', url: 'https://youtu.be/a', title: 'A' });
	};
	const embed: any = { setColor: () => embed, setFooter: () => embed, setTimestamp: () => embed, setDescription: (value: string) => ((embed.text = value), embed) };
	const client: any = {
		embed: () => embed,
		color: {},
		childEnv: { clientId: 'app' },
		logger: { error: () => undefined },
		manager: { getPlayer: () => ({ playing: true, paused: false, voiceChannelId: 'v', pause: async () => step('pause', pause) }) },
	};
	const ctx: any = {
		locale: (key: string) => key,
		member: { id: 'alex', displayName: 'Alex', voice: { channelId: inVoice ? 'v' : null } },
		guild: { id: 'g', invites: { create: async () => (step('invite', invite), { url: 'https://discord.gg/a' }) } },
		sendMessage: async (message: any) => did.push(message.components ? 'button' : 'refusal'),
	};
	const command = new Watch(client);
	await command.run(client, ctx, [text]);
	return { did, text: embed.text as string, command };
}

test('the video is added only when people can open the player', async () => {
	assert.deepEqual((await watch('cats')).did, ['invite', 'video', 'pause', 'button']);
	const refused = await watch('cats', { invite: false });
	assert.deepEqual(refused.did, ['invite', 'refusal']);
	assert.equal(refused.text, 'cmd.watch.errors.invite_failed');
});

test('the button is sent even when the music does not pause', async () => {
	assert.match((await watch('cats')).text, /messages\.paused/);
	const { did, text } = await watch('cats', { pause: false });
	assert.deepEqual(did, ['invite', 'video', 'pause', 'button']);
	assert.doesNotMatch(text, /messages\.paused/);
});

test('it needs a voice channel, but no free music bot', async () => {
	const { did, text, command } = await watch('cats', { inVoice: false });
	assert.deepEqual(did, ['refusal']);
	assert.equal(text, 'event.interaction.no_voice_channel');
	assert.equal(command.player.voice, false);
});

test('search is offered only with the player', async () => {
	const withPlayer = await watch('cats');
	assert.equal((withPlayer.command.options[0] as any).description, 'cmd.watch.options.link');
	const without = await watch('cats', { player: false });
	assert.equal((without.command.options[0] as any).description, 'cmd.watch.options.youtube_link');
	assert.deepEqual(without.did, ['refusal']);
});
