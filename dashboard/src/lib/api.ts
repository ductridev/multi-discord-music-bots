import axios, { type AxiosRequestConfig } from "axios";
import type {
  Bot,
  BotStat,
  CommandCount,
  CreateBotBody,
  DashboardUser,
  HourPoint,
  Overview,
  Player,
  PlayerControlBody,
  ServerItem,
  SourceCount,
  StatsQuery,
  TimePoint,
  TopRequester,
  TopServer,
  TopTrack,
  UpdateBotBody,
  WeekdayPoint,
  WrappedData,
} from "@/types/api";

/** `status` is 0 when no answer came back at all. */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

// Relative URLs: the Next.js server (or the reverse proxy) forwards /api to the bot process.
const http = axios.create({ withCredentials: true });

let csrfToken: string | null = null;

// Older versions kept the session token here, where any script could read it.
if (typeof window !== "undefined") {
  window.localStorage.removeItem("dashboard_token");
}

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (!axios.isAxiosError(error)) {
    return new ApiError(0, error instanceof Error ? error.message : "Unknown error");
  }
  if (!error.response) return new ApiError(0, "The server could not be reached");

  const { status, data } = error.response;
  if (typeof data?.error === "string" && data.error) return new ApiError(status, data.error);
  return new ApiError(
    status,
    status >= 500
      ? "The server is not available right now"
      : `The server refused the request (${status})`
  );
}

async function sendOnce<T>(config: AxiosRequestConfig): Promise<T> {
  try {
    const { data } = await http.request({
      ...config,
      headers: csrfToken && config.method !== "GET" ? { "X-CSRF-Token": csrfToken } : undefined,
    });
    if (data?.success !== true) throw new ApiError(502, "The server sent an unexpected answer");
    if (data.csrfToken) csrfToken = data.csrfToken;
    return data;
  } catch (error) {
    throw toApiError(error);
  }
}

async function send<T>(config: AxiosRequestConfig): Promise<T> {
  try {
    return await sendOnce<T>(config);
  } catch (error) {
    const isStaleCsrf =
      error instanceof ApiError && error.status === 403 && error.message === "Invalid CSRF token";
    if (!isStaleCsrf) throw error;
    // The token belongs to the session, so another tab can have changed it. /me tells the new one.
    await sendOnce({ method: "GET", url: "/api/auth/me" });
    return sendOnce<T>(config);
  }
}

async function request<T>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  url: string,
  data?: unknown
): Promise<T> {
  try {
    return (await send<{ data: T }>({ method, url, data })).data;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load drops all cached data
      window.location.assign("/login?error=session_expired");
    }
    throw error;
  }
}

function getStats<T>(path: string, { period, guildId }: StatsQuery): Promise<T> {
  const params = new URLSearchParams({ period });
  if (guildId) params.set("guildId", guildId);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (tz) params.set("tz", tz);
  return request<T>("GET", `/api/stats/${path}?${params}`);
}

export const api = {
  // Auth
  async login(code: string): Promise<DashboardUser> {
    const { user } = await send<{ user: DashboardUser }>({
      method: "POST",
      url: "/api/auth/discord",
      data: { code },
    });
    return user;
  },

  async getCurrentUser(): Promise<DashboardUser> {
    const { user } = await send<{ user: DashboardUser }>({ method: "GET", url: "/api/auth/me" });
    return user;
  },

  /** The browser is signed out even when this throws: then only the server side session may live on. */
  async logout(): Promise<void> {
    try {
      await send({ method: "POST", url: "/api/auth/logout" });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return;
      // The cookie is httpOnly, so a script cannot delete it. The dashboard's own server can.
      await fetch("/auth/session", { method: "DELETE" }).catch(() => undefined);
      throw error;
    } finally {
      csrfToken = null;
    }
  },

  // Wrapped has its own sign in, which every Discord user can use
  async loginWrapped(code: string): Promise<void> {
    await send({ method: "POST", url: "/api/wrapped/login", data: { code } });
  },

  async logoutWrapped(): Promise<void> {
    await send({ method: "POST", url: "/api/wrapped/logout" });
  },

  /** Unlike the calls below, a 401 stays an error here, because this page has its own sign in. */
  async getWrapped(year: string | null): Promise<WrappedData> {
    const query = year ? `?year=${encodeURIComponent(year)}` : "";
    return (await send<{ data: WrappedData }>({ method: "GET", url: `/api/wrapped${query}` })).data;
  },

  // Bots
  getBots: () => request<Bot[]>("GET", "/api/bots"),
  getBot: (id: string) => request<Bot>("GET", `/api/bots/${encodeURIComponent(id)}`),
  createBot: (body: CreateBotBody) => request<Bot>("POST", "/api/bots", body),
  updateBot: (id: string, body: UpdateBotBody) =>
    request<Bot>("PATCH", `/api/bots/${encodeURIComponent(id)}`, body),
  deleteBot: (id: string) => request<unknown>("DELETE", `/api/bots/${encodeURIComponent(id)}`),
  startBot: (id: string) => request<unknown>("POST", `/api/bots/${encodeURIComponent(id)}/start`),
  stopBot: (id: string) => request<unknown>("POST", `/api/bots/${encodeURIComponent(id)}/stop`),
  restartBot: (id: string) =>
    request<unknown>("POST", `/api/bots/${encodeURIComponent(id)}/restart`),

  // Players
  getPlayers: () => request<Player[]>("GET", "/api/players"),
  /** Returns the updated player, or null after a stop. */
  controlPlayer: (guildId: string, body: PlayerControlBody) =>
    request<Player | null>("POST", `/api/players/${encodeURIComponent(guildId)}/control`, body),

  // Statistics
  getOverview: () => request<Overview>("GET", "/api/stats/overview"),
  getBotStats: () => request<BotStat[]>("GET", "/api/stats/bots"),
  getServers: () => request<ServerItem[]>("GET", "/api/stats/servers"),
  getPlaysChart: (q: StatsQuery) => getStats<TimePoint[]>("charts/plays", q),
  getListenersChart: (q: StatsQuery) => getStats<TimePoint[]>("charts/listeners", q),
  getSourcesChart: (q: StatsQuery) => getStats<SourceCount[]>("charts/sources", q),
  getHoursChart: (q: StatsQuery) => getStats<HourPoint[]>("charts/hours", q),
  getWeekdaysChart: (q: StatsQuery) => getStats<WeekdayPoint[]>("charts/weekdays", q),
  getTopTracks: (q: StatsQuery) => getStats<TopTrack[]>("lists/tracks", q),
  getTopRequesters: (q: StatsQuery) => getStats<TopRequester[]>("lists/requesters", q),
  getTopCommands: (q: StatsQuery) => getStats<CommandCount[]>("lists/commands", q),
  getTopServers: (q: StatsQuery) => getStats<TopServer[]>("lists/servers", q),
};
