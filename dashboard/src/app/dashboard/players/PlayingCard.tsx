"use client";

import { Pause, Play, SkipForward } from "lucide-react";
import type { Player } from "@/types/api";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Artwork } from "./Artwork";
import { StopButton } from "./StopButton";
import { TrackProgress } from "./TrackProgress";
import { usePlayerControl } from "./usePlayerControl";
import { VolumeSlider } from "./VolumeSlider";

const loopLabels = { off: null, track: "Repeats this song", queue: "Repeats the queue" };

export function PlayingCard({ player }: { player: Player }) {
  const control = usePlayerControl(player);
  const { guildId, guildName, clientId, currentTrack: track, isPaused } = player;
  const titleId = `player-${guildId}-${clientId}`;

  const facts = [
    track && `Requested by ${track.requestedBy.username}`,
    `${player.queueLength} in queue`,
    loopLabels[player.loop],
    player.autoplay && "Autoplay on",
  ].filter(Boolean);

  return (
    <li
      aria-labelledby={titleId}
      className="grid gap-4 rounded-xl border border-line bg-surface p-4 lg:grid-cols-[1fr_18rem] lg:gap-8"
    >
      <div className="min-w-0 space-y-4">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar src={player.guildIcon} name={guildName} />
          <div className="min-w-0">
            <h3 id={titleId} className="truncate font-semibold text-ink" title={guildName}>
              {guildName}
            </h3>
            <p className="truncate text-sm text-ink-muted">
              {[
                player.botName,
                player.voiceChannel?.name,
                `${player.listenerCount} listening`,
              ]
                .filter(Boolean)
                .join(", ")}
            </p>
          </div>
        </div>

        {track && (
          <div className="flex gap-4">
            <Artwork src={track.thumbnail} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-ink" title={track.title}>
                {track.title}
              </p>
              <p className="truncate text-sm text-ink-muted">{track.author}</p>
              <TrackProgress track={track} isPaused={isPaused} />
            </div>
          </div>
        )}
        <p className="text-sm text-ink-muted">{facts.join(", ")}</p>
      </div>

      <div className="space-y-2 lg:self-center">
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            className="min-w-24"
            disabled={control.isPending}
            onClick={() => control.mutate({ clientId, action: isPaused ? "resume" : "pause" })}
          >
            {isPaused ? (
              <Play className="size-4" aria-hidden="true" />
            ) : (
              <Pause className="size-4" aria-hidden="true" />
            )}
            {isPaused ? "Resume" : "Pause"}
          </Button>
          <Button
            variant="secondary"
            disabled={control.isPending}
            onClick={() => control.mutate({ clientId, action: "skip" })}
          >
            <SkipForward className="size-4" aria-hidden="true" />
            Skip
          </Button>
          <StopButton player={player} control={control} />
        </div>
        <VolumeSlider
          volume={player.volume}
          label={`Volume in ${guildName}`}
          onCommit={(volume) =>
            control.mutateAsync({ clientId, action: "volume", volume }).then(
              (updated) => updated?.volume ?? volume,
              () => null // usePlayerControl has already shown the error
            )
          }
        />
      </div>
    </li>
  );
}
