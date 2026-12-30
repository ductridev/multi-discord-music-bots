import { test } from "node:test";
import assert from "node:assert/strict";
import PlayerUpdate from "./PlayerUpdate";

const G = "guild";
const track = { encoded: "abc" };
const blank = { current: null, tracks: [], previous: [] };

function setup(storedQueue: object, liveQueue: any) {
	const queues = new Map([[G, JSON.stringify(storedQueue)]]);
	const players = new Map([[G, JSON.stringify({ queue: storedQueue, lastPosition: 35171 })]]);
	const client = {
		childEnv: { clientId: "bot" },
		manager: {
			queueStore: {
				ensureLoaded: async () => {},
				get: (k: string) => queues.get(k),
				parse: (v: string) => JSON.parse(v),
			},
		},
		playerSaver: { set: async (k: string, v: string) => void players.set(k, v) },
	};
	const player = {
		guildId: G,
		options: {},
		queue: { ...liveQueue, utils: { save: async () => void queues.set(G, JSON.stringify(liveQueue)) } },
		toJSON: () => ({ guildId: G, options: {}, queue: liveQueue, lastPosition: 0 }),
	};
	const event = new PlayerUpdate(client as any, "PlayerUpdate.ts");
	return { run: () => event.run(null as any, player as any), queue: () => JSON.parse(queues.get(G)!), saved: () => JSON.parse(players.get(G)!) };
}

test("blank player rejoining voice keeps the saved queue and position", async () => {
	const s = setup({ ...blank, current: track, tracks: [track] }, blank);
	await s.run();
	assert.equal(s.queue().tracks.length, 1);
	assert.deepEqual(s.saved().queue.current, track);
	assert.equal(s.saved().lastPosition, 35171);
});

test("a stopped queue still clears the saved player", async () => {
	const s = setup(blank, blank);
	await s.run();
	assert.equal(s.saved().lastPosition, 0);
});

test("a playing queue is saved over the old one", async () => {
	const s = setup({ ...blank, current: { encoded: "old" } }, { ...blank, current: track });
	await s.run();
	assert.deepEqual(s.queue().current, track);
	assert.deepEqual(s.saved().queue.current, track);
});
