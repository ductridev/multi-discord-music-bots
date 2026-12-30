"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/utils";
import { Music } from "./Music";
import { formatter, texts, type Lang } from "./texts";
import s from "./wrapped.module.css";

export interface Slide {
  id: string;
  content: ReactNode;
}

const SLIDE_MS = 7_000;
/** Longer than the browser needs to scroll to another slide. */
const SCROLL_MS = 800;

/** CSS variables as a style */
export const vars = (values: Record<string, string | number>) =>
  Object.fromEntries(Object.entries(values).map(([key, value]) => [`--${key}`, value])) as CSSProperties;

const wantsLessMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const StoryControls = createContext({ start: () => {}, restart: () => {} });
export const useStory = () => useContext(StoryControls);

export function Art({ name }: { name: string }) {
  return (
    <div className={s.art}>
      <Image src={`/wrapped/${name}.webp`} alt="" width={700} height={700} draggable={false} />
    </div>
  );
}

/** Counts up once its slide is reached. */
export function CountUp({ value, lang }: { value: number; lang: Lang }) {
  const element = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const target = element.current!;
    const format = formatter(lang);
    let frame = 0;
    const observer = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (!entry.isIntersecting || wantsLessMotion()) return;
      const start = performance.now();
      const step = (now: number) => {
        const done = Math.min(1, Math.max(0, now - start) / 1400);
        target.textContent = format(Math.round(value * (1 - (1 - done) ** 4)));
        if (done < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    }, { threshold: 0.5 });
    observer.observe(target);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      target.textContent = format(value);
    };
  }, [value, lang]);

  return <div ref={element} className={s.count}>{formatter(lang)(value)}</div>;
}

interface StoryProps {
  slides: Slide[];
  lang: Lang;
  title: string;
  onLang: () => void;
}

export function Story({ slides, lang, title, onLang }: StoryProps) {
  const t = texts[lang];
  const root = useRef<HTMLDivElement>(null);
  const deck = useRef<HTMLElement>(null);
  const bars = useRef<HTMLDivElement>(null);
  const goal = useRef({ index: 0, until: 0 });
  const held = useRef(false);
  const progress = useRef(0);

  // The slide that moves out keeps its content until it is gone.
  const [{ at, leaving }, setView] = useState<{ at: number; leaving?: number }>({ at: 0 });
  const [running, setRunning] = useState(false);
  const [music, setMusic] = useState<"none" | "on" | "off">("none");
  const last = slides.length - 1;

  const go = (index: number) => {
    const next = Math.min(last, Math.max(0, index));
    goal.current = { index: next, until: performance.now() + SCROLL_MS };
    deck.current!.scrollTo({
      left: next * deck.current!.clientWidth,
      // Rushing past many slides would be a storm of colours.
      behavior: wantsLessMotion() || Math.abs(next - at) > 2 ? "instant" : "smooth",
    });
  };
  /** Counts from where a running scroll will end, so quick presses are not lost. */
  const step = (by: number) => go((performance.now() < goal.current.until ? goal.current.index : at) + by);

  // Browsers allow sound only after a press, so the first one inside the story starts the music.
  const wake = () => {
    if (music === "none" && last > 0) setMusic("on");
  };
  const press = (by: number) => {
    wake();
    step(by);
  };

  // The slide that fills most of the screen is the current one, however it got there.
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const next = [...deck.current!.children].indexOf(entry.target);
          setView((view) => (view.at === next ? view : { at: next, leaving: view.at }));
        }
      },
      { root: deck.current, threshold: 0.55 }
    );
    for (const slide of deck.current!.children) observer.observe(slide);
    return () => observer.disconnect();
  }, [slides.length]);

  // The timer of the current slide. A new slide starts from zero, a pause keeps the position.
  useEffect(() => {
    progress.current = 0;
    const bar = bars.current?.children[at] as HTMLElement | undefined;
    bar?.style.setProperty("--p", "0%");
    return () => {
      bar?.style.removeProperty("--p");
    };
  }, [at]);

  useEffect(() => {
    if (!running || at === last) return;
    const bar = bars.current!.children[at] as HTMLElement;
    let before = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      if (!held.current) progress.current += Math.min(100, Math.max(0, now - before)) / SLIDE_MS;
      before = now;
      bar.style.setProperty("--p", `${Math.min(1, progress.current) * 100}%`);
      if (progress.current < 1) frame = requestAnimationFrame(tick);
      else go(at + 1);
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `go` reads only refs and `last`
  }, [running, at, last]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "ArrowRight") press(1);
      else if (event.key === "ArrowLeft") press(-1);
      else return;
      event.preventDefault();
    };
    const release = () => {
      held.current = false;
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || wantsLessMotion()) return;
      root.current!.style.setProperty("--mx", ((event.clientX / window.innerWidth) * 2 - 1).toFixed(3));
      root.current!.style.setProperty("--my", ((event.clientY / window.innerHeight) * 2 - 1).toFixed(3));
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      window.removeEventListener("pointermove", onMove);
    };
  });

  const controls = {
    start: () => {
      setRunning(!wantsLessMotion());
      press(1);
    },
    restart: () => go(0),
  };

  return (
    <StoryControls.Provider value={controls}>
      <div ref={root} className={s.root} lang={lang}>
        <main
          ref={deck}
          className={s.deck}
          onScrollEnd={() => setView((view) => ({ at: view.at }))}
          onPointerDown={() => {
            held.current = true;
          }}
          onWheel={(event) => {
            // A mouse wheel turns one slide. Sideways scrolling already works by itself.
            if (Math.abs(event.deltaY) <= Math.abs(event.deltaX) || performance.now() < goal.current.until) return;
            step(Math.sign(event.deltaY));
          }}
        >
          {slides.map(({ id, content }, index) => (
            <section
              key={id}
              className={cn(s.slide, s[id], index === at && s.on, index === leaving && s.leaving)}
              aria-label={t.slide(index + 1)}
              inert={index !== at}
            >
              {content}
            </section>
          ))}
        </main>

        <header className={s.top}>
          {last > 0 && (
            <div ref={bars} className={s.progress}>
              {slides.map(({ id }, index) => (
                <button
                  key={id}
                  type="button"
                  aria-label={t.slide(index + 1)}
                  aria-current={index === at ? "step" : undefined}
                  className={cn(index < at && s.past)}
                  onClick={() => {
                    wake();
                    go(index);
                  }}
                >
                  <i />
                </button>
              ))}
            </div>
          )}
          <div className={s.brand}>
            <span className={s.pill}>{title}</span>
            <span className={s.tools}>
              {music !== "none" && (
                <button
                  type="button"
                  className={s.pill}
                  aria-label={t.music}
                  aria-pressed={music === "on"}
                  onClick={() => setMusic(music === "on" ? "off" : "on")}
                >
                  {music === "on" ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
                </button>
              )}
              <button type="button" className={s.pill} onClick={onLang} lang={lang === "vi" ? "en" : "vi"}>
                {t.otherLang}
              </button>
            </span>
          </div>
        </header>

        {last > 0 && (
          <nav className={s.nav}>
            <button type="button" aria-label={t.previous} disabled={at === 0} onClick={() => press(-1)}>
              <ChevronLeft aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={t.autoplay}
              aria-pressed={running}
              disabled={at === last}
              onClick={() => {
                wake();
                setRunning(!running);
              }}
            >
              {running ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
            </button>
            <button type="button" aria-label={t.next} disabled={at === last} onClick={() => press(1)}>
              <ChevronRight aria-hidden="true" />
            </button>
          </nav>
        )}

        {music !== "none" && <Music playing={music === "on"} />}
      </div>
    </StoryControls.Provider>
  );
}
