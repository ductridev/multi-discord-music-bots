"use client";

import { useRef, useState, type SyntheticEvent } from "react";
import { Volume2 } from "lucide-react";

interface VolumeSliderProps {
  volume: number;
  label: string;
  /** Resolves to the volume that is really set, or to null after a failure. */
  onCommit: (volume: number) => Promise<number | null>;
}

export function VolumeSlider({ volume, label, onCommit }: VolumeSliderProps) {
  // What the user chose, kept until `volume` has caught up so that the thumb does not jump back.
  const [draft, setDraft] = useState<number | null>(null);
  const sending = useRef<number | null>(null);
  if (draft === volume) setDraft(null);
  const shown = draft ?? volume;

  const commit = async (event: SyntheticEvent<HTMLInputElement>) => {
    const next = Number(event.currentTarget.value);
    const isUntouched = draft === null && sending.current === null;
    // Blur follows the release, so the same value can arrive twice.
    if (isUntouched || next === (sending.current ?? volume)) return;
    sending.current = next;
    const confirmed = await onCommit(next);
    if (sending.current !== next) return;
    sending.current = null;
    setDraft((current) => (current === next ? confirmed : current));
  };

  return (
    <div className="flex min-h-10 min-w-0 items-center gap-2 text-sm text-ink-muted">
      <Volume2 className="size-4 shrink-0" aria-hidden="true" />
      <input
        type="range"
        min={0}
        max={100}
        value={shown}
        aria-label={label}
        aria-valuetext={`${shown}%`}
        className="h-10 min-w-0 flex-1 cursor-pointer accent-accent"
        onChange={(event) => setDraft(Number(event.target.value))}
        onPointerUp={commit}
        onPointerCancel={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
      <span className="w-10 shrink-0 text-right tabular-nums">{shown}%</span>
    </div>
  );
}
