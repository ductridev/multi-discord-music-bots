"use client";

import { useEffect, useState } from "react";
import type { Player } from "@/types/api";
import { formatTrackTime } from "@/lib/utils";

interface TrackProgressProps {
  track: NonNullable<Player["currentTrack"]>;
  isPaused: boolean;
}

/** Counts on between two server updates, so that only this part renders every second. */
export function TrackProgress({ track, isPaused }: TrackProgressProps) {
  const [tick, setTick] = useState({ track, position: track.position });

  useEffect(() => {
    if (isPaused || track.isLive) return;
    const startedAt = performance.now();
    const timer = setInterval(() => {
      const position = track.position + performance.now() - startedAt;
      setTick({ track, position: Math.min(position, track.duration) });
    }, 1000);
    return () => clearInterval(timer);
  }, [track, isPaused]);

  if (track.isLive) {
    return (
      <span className="mt-2 inline-block rounded bg-danger-soft px-1.5 py-0.5 text-xs font-medium text-danger">
        Live
      </span>
    );
  }

  // A tick of the previous update is out of date as soon as the server sends a new position.
  const position = tick.track === track ? tick.position : track.position;
  const percent = track.duration > 0 ? Math.min((position / track.duration) * 100, 100) : 0;

  return (
    <div className="mt-2">
      <div className="h-1 overflow-hidden rounded-full bg-line" aria-hidden="true">
        <div
          className="h-full bg-ink transition-[width] duration-1000 ease-linear"
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="mt-1 flex justify-between text-xs text-ink-muted tabular-nums">
        <span>{formatTrackTime(position)}</span>
        <span>{formatTrackTime(track.duration)}</span>
      </p>
    </div>
  );
}
