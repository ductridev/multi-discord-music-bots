"use client";

import Image from "next/image";
import { useState } from "react";

/** Discord sends an avatar hash, some answers already hold the full address. */
export function avatarUrl(userId: string, avatar: string | null) {
  if (!avatar || avatar.startsWith("http")) return avatar;
  return `https://cdn.discordapp.com/avatars/${userId}/${avatar}.png?size=64`;
}

interface AvatarProps {
  src?: string | null;
  name: string;
  size?: number;
}

/** Decorative: the name is always written next to it. */
export function Avatar({ src, name, size = 40 }: AvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (src?.startsWith("http") && src !== failedSrc) {
    return (
      <Image
        src={src}
        alt=""
        width={size}
        height={size}
        onError={() => setFailedSrc(src)}
        className="shrink-0 rounded-full bg-surface-muted object-cover"
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-full bg-surface-muted font-semibold text-ink-muted"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {/* Skips the bracket in names such as "[100b] BuNgo". */}
      {name.match(/[\p{L}\p{N}]/u)?.[0].toUpperCase() ?? "?"}
    </span>
  );
}
