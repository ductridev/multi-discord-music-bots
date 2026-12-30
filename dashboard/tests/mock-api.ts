import type { Page, Request } from "@playwright/test";
import type {
  Bot,
  CommandCount,
  DashboardUser,
  HourPoint,
  Overview,
  Player,
  ServerItem,
  SourceCount,
  TimePoint,
  TopRequester,
  TopServer,
  TopTrack,
  WeekdayPoint,
} from "../src/types/api";

export const LONG_TITLE =
  "Lạc Trôi | Official Music Video | Sơn Tùng M-TP (Bản chính thức, có phụ đề tiếng Việt và tiếng Anh)";

export const NHAC_SERVER = "811111111111111111";

const user: DashboardUser = {
  id: "665000000000000000000001",
  discordId: "566000000000000001",
  username: "owner",
  avatar: null,
  role: "owner",
  createdAt: "2026-01-05T08:00:00.000Z",
  lastLogin: "2026-12-30T01:00:00.000Z",
};

function bot(index: number, name: string, isOnline: boolean): Bot {
  return {
    id: `66500000000000000000010${index}`,
    clientId: `90000000000000000${index}`,
    name,
    avatar: null,
    prefix: `${index}b!`,
    status: "online",
    activity: "nhạc Việt",
    activityType: 2,
    active: true,
    messageContentIntent: true,
    isOnline,
    guildCount: isOnline ? 120 - index : 0,
    userCount: isOnline ? 48_200 : 0,
    playerCount: isOnline ? 2 : 0,
    uptime: isOnline ? 705_600 : 0,
    ping: isOnline ? 84 : null,
    createdAt: "2026-02-01T00:00:00.000Z",
  };
}

export const bots: Bot[] = [
  bot(0, "BuNgo Bot Music", true),
  bot(1, "[100b] BuNgo Bot Music", true),
  bot(2, "[101b] BuNgo Bot Music", false),
];

function player(index: number, guildId: string, guildName: string, title: string | null): Player {
  return {
    guildId,
    guildName,
    guildIcon: null,
    clientId: bots[index].clientId,
    botName: bots[index].name,
    voiceChannel: { id: "822222222222222222", name: "Phòng Nhạc 1" },
    textChannel: { id: "833333333333333333", name: "music-bot" },
    listenerCount: title ? 5 : 0,
    isPlaying: title !== null,
    isPaused: false,
    volume: 80,
    loop: "off",
    autoplay: false,
    queueLength: title ? 12 : 0,
    currentTrack: title
      ? {
          title,
          author: "Sơn Tùng M-TP Official",
          uri: "https://www.youtube.com/watch?v=Llw9Q6akRo4",
          thumbnail: null,
          duration: 253_000,
          position: 61_000,
          isLive: false,
          requestedBy: { id: user.discordId, username: "Thảo", avatar: null },
        }
      : null,
  };
}

/** Two bots play in the same server: a control must name the bot. */
export const players: Player[] = [
  player(0, NHAC_SERVER, "Hội Mê Nhạc 🎵", LONG_TITLE),
  player(1, NHAC_SERVER, "Hội Mê Nhạc 🎵", "밤편지 (Through the Night)"),
  player(1, "844444444444444444", "Quiet place", null),
];

const overview: Overview = {
  onlineBots: 2,
  totalBots: 3,
  totalServers: 312,
  totalMembers: 48_200,
  playingPlayers: 2,
  idlePlayers: 1,
  totalPlays: 246_800,
};

const servers: ServerItem[] = [
  { guildId: NHAC_SERVER, guildName: "Hội Mê Nhạc 🎵", guildIcon: null, memberCount: 1200 },
  { guildId: "844444444444444444", guildName: "Quiet place", guildIcon: null, memberCount: 45 },
];

// Midnight to 23:00 in Vietnam.
const points: TimePoint[] = Array.from({ length: 24 }, (_, hour) => ({
  timestamp: new Date(Date.UTC(2026, 11, 28, 17 + hour)).toISOString(),
  value: hour === 21 ? 87 : hour,
}));

const sources: SourceCount[] = [
  { source: "youtube", count: 300 },
  { source: "spotify", count: 100 },
];

const hours: HourPoint[] = Array.from({ length: 24 }, (_, hour) => ({ hour, seconds: hour * 900 }));

const weekdays: WeekdayPoint[] = Array.from({ length: 7 }, (_, index) => ({
  weekday: index + 1,
  seconds: (index + 1) * 7200,
}));

const tracks: TopTrack[] = [
  { title: LONG_TITLE, url: "https://www.youtube.com/watch?v=Llw9Q6akRo4", source: "youtube", plays: 40, heard: 31, seconds: 9120 },
];

const requesters: TopRequester[] = [
  { userId: user.discordId, username: "Thảo", avatar: null, plays: 31, heard: 30, seconds: 7300 },
  { userId: "855555555555555555", username: null, avatar: null, plays: 2, heard: 1, seconds: 300 },
];

const topServers: TopServer[] = [
  { guildId: NHAC_SERVER, guildName: "Hội Mê Nhạc 🎵", plays: 400, heard: 150, seconds: 86_400 },
];

const commands: CommandCount[] = [
  { name: "play", count: 900 },
  { name: "skip", count: 77 },
];

export interface Reply {
  status?: number;
  body: unknown;
}

export const ok = (data: unknown): Reply => ({ body: { success: true, data } });
export const fail = (status: number, error: string): Reply => ({
  status,
  body: { success: false, error },
});

type Handler = (request: Request) => Reply;

const defaults: Record<string, Handler> = {
  "GET /api/auth/me": () => ({ body: { success: true, user, csrfToken: "test-csrf-token" } }),
  "GET /api/bots": () => ok(bots),
  [`GET /api/bots/${bots[0].id}`]: () => ok(bots[0]),
  "GET /api/players": () => ok(players),
  "GET /api/stats/overview": () => ok(overview),
  "GET /api/stats/bots": () => ok([]),
  "GET /api/stats/servers": () => ok(servers),
  "GET /api/stats/charts/plays": () => ok(points),
  "GET /api/stats/charts/listeners": () => ok(points.map((point) => ({ ...point, value: 2.5 }))),
  "GET /api/stats/charts/sources": () => ok(sources),
  "GET /api/stats/charts/hours": () => ok(hours),
  "GET /api/stats/charts/weekdays": () => ok(weekdays),
  "GET /api/stats/lists/tracks": () => ok(tracks),
  "GET /api/stats/lists/requesters": () => ok(requesters),
  "GET /api/stats/lists/servers": () => ok(topServers),
  "GET /api/stats/lists/commands": () => ok(commands),
};

/** Answers every API call from memory and returns the log of the calls. */
export async function mockApi(page: Page, overrides: Record<string, Handler> = {}) {
  const handlers = { ...defaults, ...overrides };
  const requests: Request[] = [];

  await page.route(
    (url) => url.pathname.startsWith("/socket.io"),
    (route) => route.abort()
  );
  await page.route(
    (url) => url.pathname.startsWith("/api/"),
    async (route) => {
      const request = route.request();
      requests.push(request);
      const key = `${request.method()} ${new URL(request.url()).pathname}`;
      const reply = handlers[key]?.(request) ?? fail(404, `No mock for ${key}`);
      await route.fulfill({ status: reply.status ?? 200, json: reply.body });
    }
  );

  return requests;
}
