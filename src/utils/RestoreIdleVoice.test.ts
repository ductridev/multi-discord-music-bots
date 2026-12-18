import { test } from "node:test";
import assert from "node:assert/strict";
import { restoreIdleVoice } from "./ResumeState";

const voice = { token: "t", endpoint: "e", sessionId: "s", channelId: "vc" };

async function restore(player: object) {
	const updates: unknown[] = [];
	let connects = 0;
	await restoreIdleVoice(
		{ updatePlayer: async (data: unknown) => void updates.push(data) } as any,
		{ guildId: "g", voiceChannelId: "vc", connect: async () => void connects++, ...player } as any,
	);
	return { updates, connects };
}

test("idle player resends cached voice data without rejoining", async () => {
	assert.deepEqual(await restore({ voice }), { updates: [{ guildId: "g", playerOptions: { voice } }], connects: 0 });
});

test("idle player rejoins when voice data is incomplete", async () => {
	assert.deepEqual(await restore({ voice: { ...voice, token: undefined } }), { updates: [], connects: 1 });
});

test("a Lavalink error response is thrown, not treated as success", async () => {
	await assert.rejects(
		restoreIdleVoice(
			{ updatePlayer: async () => ({ status: 400, error: "Bad Request", message: "bad voice" }) } as any,
			{ guildId: "g", voiceChannelId: "vc", voice, connect: async () => {} } as any,
		),
		/400/,
	);
});

test("player without a voice channel is left alone", async () => {
	assert.deepEqual(await restore({ voice: {}, voiceChannelId: null }), { updates: [], connects: 0 });
});
