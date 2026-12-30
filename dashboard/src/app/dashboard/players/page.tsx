"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Music2 } from "lucide-react";
import { api } from "@/lib/api";
import type { Player } from "@/types/api";
import { Avatar } from "@/components/ui/Avatar";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Field, inputClass } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { StaleNotice } from "@/components/ui/QuerySection";
import { Skeleton } from "@/components/ui/Skeleton";
import { PlayingCard } from "./PlayingCard";

const keyOf = (player: Player) => `${player.guildId}-${player.clientId}`;

function IdleRow({ player }: { player: Player }) {
  return (
    <li className="flex items-center gap-3 px-4 py-2">
      <Avatar src={player.guildIcon} name={player.guildName} size={32} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink" title={player.guildName}>
          {player.guildName}
        </p>
        <p className="truncate text-xs text-ink-muted">
          {[player.botName, player.voiceChannel?.name].filter(Boolean).join(", ")}
        </p>
      </div>
    </li>
  );
}

function Players({ players, search }: { players: Player[]; search: string }) {
  const needle = search.trim().toLowerCase();
  const matches = players.filter(
    (player) =>
      player.guildName.toLowerCase().includes(needle) ||
      player.botName.toLowerCase().includes(needle)
  );
  const playing = matches.filter((player) => player.isPlaying);
  const idle = matches.filter((player) => !player.isPlaying);

  if (matches.length === 0) {
    return (
      <EmptyState
        icon={Music2}
        title={needle ? `No player matches "${search.trim()}"` : "No players"}
        description={
          needle ? undefined : "A player shows up here as soon as a bot joins a voice channel."
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby="playing-now" className="space-y-3">
        <h2 id="playing-now" className="font-semibold text-ink">
          Playing now ({playing.length})
        </h2>
        {playing.length > 0 ? (
          <ul className="space-y-3">
            {playing.map((player) => (
              <PlayingCard key={keyOf(player)} player={player} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">Nothing is playing right now.</p>
        )}
      </section>

      {idle.length > 0 && (
        // A search opens the list, so that a match is never hidden.
        <details
          open={needle ? true : undefined}
          className="group rounded-xl border border-line bg-surface"
        >
          <summary className="flex min-h-12 list-none items-center gap-2 rounded-xl px-4 font-semibold text-ink [&::-webkit-details-marker]:hidden">
            <ChevronRight
              className="size-4 shrink-0 transition-transform group-open:rotate-90"
              aria-hidden="true"
            />
            Idle ({idle.length})
          </summary>
          <ul className="divide-y divide-line border-t border-line">
            {idle.map((player) => (
              <IdleRow key={keyOf(player)} player={player} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export default function PlayersPage() {
  const [search, setSearch] = useState("");
  const query = useQuery({
    queryKey: ["players"],
    queryFn: api.getPlayers,
    refetchInterval: 10_000,
  });
  const { data: players, error, refetch } = query;

  let content;
  if (players) {
    content = <Players players={players} search={search} />;
  } else if (error) {
    content = (
      <ErrorState
        title="Could not load the players"
        message={error.message}
        onRetry={() => refetch()}
      />
    );
  } else {
    content = <Skeleton className="h-96" />;
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Players" description="Control the music in every server." />
      {players && <StaleNotice query={query} />}
      {players && players.length > 0 && (
        <div className="max-w-sm">
          <Field label="Search by server or bot">
            {(id) => (
              <input
                id={id}
                type="search"
                autoComplete="off"
                className={inputClass}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            )}
          </Field>
        </div>
      )}
      {content}
    </div>
  );
}
