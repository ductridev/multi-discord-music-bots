"use client";

import { useEffect, useRef, useState } from "react";
import s from "./wrapped.module.css";

const PLAYER = "https://www.youtube-nocookie.com";
// The same playlist as on the website of the bots
const VIDEO = "mVnyDzloXa4";
const PLAYLIST = "PLdaKx2L6ax9n_1nXpe23-2DbAOIwYOiWr";
const VOLUME = 50;

/**
 * Background music from YouTube. It talks to the player with messages instead of loading YouTube's
 * script, so no foreign code runs on this page. Put it on the page only after a press.
 */
export function Music({ playing }: { playing: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source === frame.current?.contentWindow && String(event.data).includes('"onReady"')) setReady(true);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const send = (func: string, ...args: unknown[]) =>
      frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), PLAYER);
    send("setVolume", VOLUME);
    send(playing ? "playVideo" : "pauseVideo");
  }, [ready, playing]);

  const query = new URLSearchParams({
    enablejsapi: "1",
    autoplay: "1",
    controls: "0",
    loop: "1",
    playsinline: "1",
    listType: "playlist",
    list: PLAYLIST,
    origin: window.location.origin,
  });

  return (
    <iframe
      ref={frame}
      className={s.music}
      src={`${PLAYER}/embed/${VIDEO}?${query}`}
      title="YouTube"
      allow="autoplay; encrypted-media"
      // YouTube refuses to play without knowing the page
      referrerPolicy="strict-origin-when-cross-origin"
      tabIndex={-1}
      aria-hidden="true"
      onLoad={() =>
        frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: "music" }), PLAYER)
      }
    />
  );
}
