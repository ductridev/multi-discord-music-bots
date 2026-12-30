"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Bot as BotIcon, Music2, Server, Users } from "lucide-react";
import { api } from "@/lib/api";
import { formatNumber } from "@/lib/utils";
import type { Bot, Player } from "@/types/api";
import { Avatar } from "@/components/ui/Avatar";
import { buttonClass } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { PageHeader } from "@/components/ui/PageHeader";
import { QuerySection, StaleNotice } from "@/components/ui/QuerySection";
import { StatCard } from "@/components/ui/StatCard";
import { BotState } from "./bots/BotState";

const REFRESH_MS = 30_000;
const PLAYING_SHOWN = 6;

/** Bots that should run but do not come first, then stopped ones, then online ones. */
function urgency(bot: Bot) {
  if (bot.isOnline) return 2;
  return bot.active ? 0 : 1;
}

function BotRow({ bot }: { bot: Bot }) {
  return (
    <li>
      <Link
        href={`/dashboard/bots/${bot.id}`}
        className="-mx-2 flex min-h-14 items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-surface-muted"
      >
        <Avatar src={bot.avatar} name={bot.name} size={32} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-ink" title={bot.name}>
            {bot.name}
          </span>
          <BotState bot={bot} />
        </span>
        <span className="shrink-0 text-right text-xs text-ink-muted tabular-nums">
          {formatNumber(bot.guildCount)} {bot.guildCount === 1 ? "server" : "servers"}
        </span>
      </Link>
    </li>
  );
}

function PlayingRow({ player }: { player: Player }) {
  const title = player.currentTrack?.title ?? "Unknown song";
  return (
    <li className="flex min-h-14 items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink" title={title}>
          {title}
        </p>
        <p className="truncate text-xs text-ink-muted" title={`${player.guildName}, ${player.botName}`}>
          {player.guildName}, {player.botName}
        </p>
      </div>
      <p className="shrink-0 text-right text-xs text-ink-muted tabular-nums">
        {player.isPaused ? "Paused" : `${formatNumber(player.listenerCount)} listening`}
      </p>
    </li>
  );
}

export default function DashboardPage() {
  const overview = useQuery({
    queryKey: ["overview"],
    queryFn: () => api.getOverview(),
    refetchInterval: REFRESH_MS,
  });
  const bots = useQuery({
    queryKey: ["bots"],
    queryFn: () => api.getBots(),
    refetchInterval: REFRESH_MS,
  });
  const players = useQuery({
    queryKey: ["players"],
    queryFn: () => api.getPlayers(),
    refetchInterval: REFRESH_MS,
  });

  const stats = overview.data;
  const offline = stats ? stats.totalBots - stats.onlineBots : 0;
  const playing = players.data?.filter((player) => player.isPlaying) ?? [];

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" description="What the bots are doing right now." />

      {overview.isError && !stats ? (
        <div className="rounded-xl border border-line bg-surface">
          <ErrorState message={overview.error.message} onRetry={() => overview.refetch()} />
        </div>
      ) : (
        <div className="space-y-3">
          <StaleNotice query={overview} />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4" aria-busy={overview.isPending}>
            <StatCard
              label="Bots online"
              value={stats ? `${stats.onlineBots} of ${stats.totalBots}` : "-"}
              icon={BotIcon}
              hint={stats && (offline > 0 ? `${offline} not online` : "All online")}
            />
            <StatCard
              label="Playing now"
              value={formatNumber(stats?.playingPlayers)}
              icon={Music2}
              hint={stats && `${formatNumber(stats.idlePlayers)} idle`}
            />
            <StatCard
              label="Servers"
              value={formatNumber(stats?.totalServers)}
              icon={Server}
              hint={stats && "Each server counted once"}
            />
            <StatCard
              label="Members"
              value={formatNumber(stats?.totalMembers)}
              icon={Users}
              hint={stats && "Sum of all servers"}
            />
          </div>
        </div>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <QuerySection
          title="Bots"
          action={
            <Link href="/dashboard/bots" className={buttonClass({ variant: "ghost", size: "sm" })}>
              All bots
            </Link>
          }
          query={bots}
          isEmpty={(data) => data.length === 0}
          empty={
            <EmptyState
              icon={BotIcon}
              title="No bots yet"
              description="Add a bot with its Discord token to get started."
              action={
                <Link href="/dashboard/bots/new" className={buttonClass()}>
                  Add bot
                </Link>
              }
            />
          }
        >
          {(data) => (
            <ul className="divide-y divide-line">
              {[...data]
                .sort(
                  (a, b) =>
                    urgency(a) - urgency(b) ||
                    a.name.localeCompare(b.name, undefined, { numeric: true })
                )
                .map((bot) => (
                  <BotRow key={bot.id} bot={bot} />
                ))}
            </ul>
          )}
        </QuerySection>

        <QuerySection
          title="Playing now"
          action={
            <Link href="/dashboard/players" className={buttonClass({ variant: "ghost", size: "sm" })}>
              All players
            </Link>
          }
          query={players}
          isEmpty={() => playing.length === 0}
          empty={
            <EmptyState
              icon={Music2}
              title="Nothing is playing"
              description="Songs show up here as soon as a bot starts one."
            />
          }
        >
          {() => (
            <>
              <ul className="divide-y divide-line">
                {playing.slice(0, PLAYING_SHOWN).map((player) => (
                  <PlayingRow key={`${player.guildId}-${player.clientId}`} player={player} />
                ))}
              </ul>
              {playing.length > PLAYING_SHOWN && (
                <p className="mt-2 text-xs text-ink-muted">
                  and {playing.length - PLAYING_SHOWN} more
                </p>
              )}
            </>
          )}
        </QuerySection>
      </div>
    </div>
  );
}
