import { JSONStore } from "./JSONStore";
import { env } from "../env";

const NODE_SESSION_TTL_S = 365 * 24 * 60 * 60;

/**
 * Last Lavalink session id per node (nodeId -> sessionId) for one bot.
 *
 * Written on every `ready`, so it always holds the live session. Startup sends it
 * as `Session-Id` to resume the paused session. Player records are not a reliable
 * source: idle players keep the id of whatever session they were saved under.
 */
export class NodeSessionStore extends JSONStore {
	constructor(name: string) {
		super(
			`${process.cwd()}/data/nodeSessions-${name}.json`,
			env.REDIS_URL
				? {
					url: env.REDIS_URL,
					keyPrefix: `nodesession:${name}:`,
					// Refreshed only on `ready`; a node can stay connected longer than the
					// player TTL, and an expired key falls back to stale player records.
					// A stale id is harmless (Lavalink opens a new session), so keep it long.
					ttlSeconds: NODE_SESSION_TTL_S,
				}
				: undefined,
		);
	}
}
