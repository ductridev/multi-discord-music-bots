export interface DashboardUser {
  id: string;
  discordId: string;
  username: string;
  avatar: string | null;
  role: string;
  createdAt: string;
  lastLogin: string;
}

// Bots
export type BotStatus = "online" | "idle" | "dnd" | "invisible";

export interface Bot {
  id: string;
  clientId: string;
  name: string;
  avatar: string | null;
  prefix: string;
  status: BotStatus;
  activity: string | null;
  activityType: number;
  active: boolean;
  messageContentIntent: boolean;
  isOnline: boolean;
  guildCount: number;
  userCount: number;
  playerCount: number;
  uptime: number; // seconds
  ping: number | null;
  createdAt: string;
}

export interface CreateBotBody {
  token: string;
  prefix: string;
  name?: string;
  status?: BotStatus;
  activity?: string;
  activityType?: number;
}

export interface UpdateBotBody {
  name?: string;
  prefix?: string;
  status?: BotStatus;
  activity?: string;
  activityType?: number;
  messageContentIntent?: boolean;
}

// Players
export interface Player {
  guildId: string;
  guildName: string;
  guildIcon: string | null;
  clientId: string;
  botName: string;
  voiceChannel: { id: string; name: string } | null;
  textChannel: { id: string; name: string } | null;
  listenerCount: number;
  isPlaying: boolean;
  isPaused: boolean;
  volume: number;
  loop: "off" | "track" | "queue";
  autoplay: boolean;
  queueLength: number;
  currentTrack: {
    title: string;
    author: string;
    uri: string;
    thumbnail: string | null;
    duration: number; // ms
    position: number; // ms
    isLive: boolean;
    requestedBy: { id: string; username: string; avatar: string | null };
  } | null;
}

export type PlayerControlBody =
  | { clientId: string; action: "pause" | "resume" | "skip" | "stop" }
  | { clientId: string; action: "volume"; volume: number };

// Statistics
export type TimePeriod =
  | "last_hour"
  | "last_4_hours"
  | "today"
  | "yesterday"
  | "last_24_hours"
  | "last_7_days"
  | "last_30_days"
  | "all_time";

export interface StatsQuery {
  period: TimePeriod;
  guildId?: string;
}

export interface Overview {
  onlineBots: number;
  totalBots: number;
  totalServers: number;
  totalMembers: number;
  playingPlayers: number;
  idlePlayers: number;
  totalPlays: number;
}

export interface BotStat {
  clientId: string;
  name: string;
  guildCount: number;
  userCount: number;
  playerCount: number;
  uptime: number; // seconds
  ping: number | null;
}

export interface ServerItem {
  guildId: string;
  guildName: string;
  guildIcon: string | null;
  memberCount: number;
}

export interface TimePoint {
  timestamp: string;
  value: number;
}

export interface SourceCount {
  source: string;
  count: number;
}

export interface HourPoint {
  hour: number; // 0-23
  seconds: number;
}

export interface WeekdayPoint {
  weekday: number; // 1-7, Monday is 1
  seconds: number;
}

export interface TopTrack {
  title: string;
  url: string;
  source: string;
  plays: number;
  heard: number; // plays with somebody in the voice channel
  seconds: number;
}

export interface TopRequester {
  userId: string;
  username: string | null;
  avatar: string | null;
  plays: number;
  heard: number; // plays with somebody in the voice channel
  seconds: number;
}

export interface CommandCount {
  name: string;
  count: number;
}

export interface TopServer {
  guildId: string;
  guildName: string | null;
  plays: number;
  heard: number; // plays with somebody in the voice channel
  seconds: number;
}

// Wrapped
export interface WrappedSong {
  url: string;
  title: string;
  plays: number;
  seconds: number;
  image: string | null;
}

export interface WrappedArtist {
  name: string;
  plays: number;
  seconds: number;
  songs: number;
  image: string | null;
}

/** The parts of a saved recap that the page shows. */
export interface WrappedRecap {
  year: number;
  persona: string;
  thin: boolean;
  plays: number;
  seconds: number;
  songCount: number;
  artistCount: number;
  streak: number;
  place: { rank: number; total: number } | null;
  songs: WrappedSong[];
  topSongFan: { rank: number; total: number } | null;
  repeat: { day: string; url: string; title: string; plays: number } | null;
  onlyMine: { count: number };
  artists: WrappedArtist[];
  biggestDay: { day: string; plays: number } | null;
  longestSession: { at: number; seconds: number } | null;
  months: { plays: number; seconds: number; top: { url: string; title: string } | null }[];
  hours: number[]; // seconds listened, from midnight in Vietnam
  weekdays: number[]; // seconds listened, from Monday
  crowd: { people: number; url: string; title: string } | null;
  commands: { total: number };
  playlists: { count: number; songs: number };
}

export interface WrappedTexts {
  persona: string;
  personaText: string;
  thin: string;
  none: string;
}

export interface WrappedData {
  user: { name: string; avatar: string | null };
  recap: WrappedRecap;
  texts: { vi: WrappedTexts; en: WrappedTexts };
}
