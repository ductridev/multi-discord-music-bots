"use client";

import { useState } from "react";
import Image from "next/image";
import { Music } from "lucide-react";

/** Decorative: the track title is always written next to it. */
export function Artwork({ src }: { src: string | null }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (src && src !== failedSrc) {
    return (
      <Image
        src={src}
        alt=""
        width={64}
        height={64}
        onError={() => setFailedSrc(src)}
        className="size-16 shrink-0 rounded-lg bg-surface-muted object-cover"
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-ink-muted"
    >
      <Music className="size-6" />
    </span>
  );
}
