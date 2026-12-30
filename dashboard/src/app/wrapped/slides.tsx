"use client";

import { useState } from "react";
import Image from "next/image";
import type { WrappedData } from "@/types/api";
import { cn } from "@/lib/utils";
import { Art, CountUp, useStory, vars, type Slide } from "./Story";
import { formatter, texts, type Lang } from "./texts";
import s from "./wrapped.module.css";

const MASCOTS: Record<string, string> = { night_owl: "moon", repeater: "vinyl" };
/** The hours that count as night in the saved recap */
const NIGHT = [22, 23, 0, 1, 2, 3, 4];

const shorten = (text: string, max: number) => {
  const letters = [...text.trim()];
  return letters.length > max ? `${letters.slice(0, max - 1).join("").trimEnd()}…` : text.trim();
};

/** Long titles of videos get smaller letters. */
const sizeOf = (text: string) => (text.length > 44 ? s.tiny : text.length > 20 ? s.compact : undefined);

function Cover({ url, index }: { url: string | null; index: number }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={cn(s.cover, s[`cover${index % 5}`])}>
      {url && !failed && (
        <Image
          src={url}
          alt=""
          width={480}
          height={480}
          draggable={false}
          referrerPolicy="no-referrer"
          // Pictures from YouTube have black bars above and below.
          className={cn(url.includes("ytimg.com") && s.zoomed)}
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}

function Hello({ data, lang, onSwitch }: { data: WrappedData; lang: Lang; onSwitch: () => void }) {
  const t = texts[lang];
  const { start } = useStory();
  const { user, recap } = data;
  const hasPlays = recap.plays > 0;

  return (
    <>
      <div className={s.year}>{recap.year}</div>
      <div className={s.words}>
        <p className={s.person}>
          {user.avatar && <Image src={user.avatar} alt="" width={52} height={52} />}
          {shorten(user.name, 32)}
        </p>
        <h1 className={s.deep}>{hasPlays ? t.hello(recap.year) : data.texts[lang].none}</h1>
        {(recap.thin || !hasPlays) && <p className={s.lead}>{data.texts[lang].thin}</p>}
        {hasPlays && (
          <button type="button" className={s.button} onClick={start}>
            {t.start}
          </button>
        )}
        <p className={s.small}>
          {t.privacy}{" "}
          <button type="button" className={s.link} onClick={onSwitch}>
            {t.switchAccount}
          </button>
        </p>
      </div>
      <Art name="hello" />
    </>
  );
}

function Clock({ hours }: { hours: number[] }) {
  const most = Math.max(...hours, 1);
  const point = (hour: number, radius: number) => {
    const angle = (hour / 24) * 2 * Math.PI - Math.PI / 2;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius].map((value) => value.toFixed(1));
  };
  return (
    <svg className={s.clock} viewBox="-110 -110 220 220" aria-hidden="true">
      {hours.map((seconds, hour) => (
        <path
          key={hour}
          d={`M${point(hour + 0.5, 46).join(" ")}L${point(hour + 0.5, 47 + (seconds / most) * 59).join(" ")}`}
          pathLength={1}
          className={cn(seconds === most && s.most)}
          style={vars({ i: hour })}
        />
      ))}
      {[0, 6, 12, 18].map((hour) => {
        const [x, y] = point(hour, 31);
        return (
          <text key={hour} x={x} y={y} dy={5}>
            {hour}
          </text>
        );
      })}
    </svg>
  );
}

function Card({ data, lang }: { data: WrappedData; lang: Lang }) {
  const t = texts[lang];
  const n = formatter(lang);
  const { restart } = useStory();
  const { user, recap } = data;
  const rows = [
    [t.card.minutes, n(recap.seconds / 60)],
    [t.card.plays, n(recap.plays)],
    [t.card.song, recap.songs[0] && shorten(recap.songs[0].title, 34)],
    [t.card.artist, recap.artists[0] && shorten(recap.artists[0].name, 24)],
  ].filter(([, value]) => value);

  return (
    <>
      <div className={s.collect}>
        <div className={s.inside} />
        <div className={s.info}>
          <span>{shorten(user.name, 28)}</span>
          <h2 className={s.deep}>Wrapped {recap.year}</h2>
          <dl>
            {rows.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <Image className={s.frame} src="/wrapped/frame.webp" alt="" width={1248} height={832} draggable={false} />
        <div className={s.shine} />
        <Image className={s.mascot} src="/wrapped/trophy.webp" alt="" width={600} height={600} draggable={false} />
      </div>
      <div className={s.actions}>
        <a className={cn(s.button, s.light)} href={`/api/wrapped/card?year=${recap.year}&lang=${lang}`} download>
          {t.save}
        </a>
        <button type="button" className={s.button} onClick={restart}>
          {t.again}
        </button>
      </div>
    </>
  );
}

export function buildSlides(data: WrappedData, lang: Lang, onSwitch: () => void): Slide[] {
  const { recap } = data;
  const t = texts[lang];
  const n = formatter(lang);
  const percent = new Intl.NumberFormat(t.locale, { style: "percent", maximumFractionDigits: 0 });
  const minutes = (seconds: number) => n(seconds / 60);
  const day = (value: string) =>
    new Intl.DateTimeFormat(t.locale, { day: "numeric", month: "short", timeZone: "UTC" }).format(Date.parse(value));

  const slides: Slide[] = [{ id: "hello", content: <Hello data={data} lang={lang} onSwitch={onSwitch} /> }];
  if (!recap.plays) return slides;

  const total = recap.seconds || 1;
  const days = Math.floor(recap.seconds / 86_400);
  const fullHours = Math.floor(recap.seconds / 3_600);
  const compared = days > 1 ? t.days(n(days)) : fullHours > 1 && t.hours(n(fullHours));
  const place = recap.place && t.place(n(recap.place.rank), n(recap.place.total));
  slides.push({
    id: "minutes",
    content: (
      <>
        <div className={s.equalizer} aria-hidden="true">
          {Array.from({ length: 22 }, (_, i) => (
            <i key={i} style={vars({ h: 28 + Math.round(68 * Math.abs(Math.sin(i * 1.7))) })} />
          ))}
        </div>
        <div className={s.words}>
          <p className={s.lead}>{t.listened(recap.year)}</p>
          <CountUp value={Math.round(recap.seconds / 60)} lang={lang} />
          <h2>{t.minutes}</h2>
          <p className={s.lead}>{[compared, place].filter(Boolean).join(" ")}</p>
        </div>
      </>
    ),
  });

  const [song] = recap.songs;
  if (song) {
    slides.push({
      id: "song",
      content: (
        <>
          <div className={s.words}>
            <p className={s.lead}>{t.songOfYear}</p>
            <Cover url={song.image} index={0} />
            <h2 className={cn(s.deep, sizeOf(song.title))}>{shorten(song.title, 90)}</h2>
            <p className={s.lead}>
              {t.times(n(song.plays), minutes(song.seconds))}
              {recap.topSongFan && recap.topSongFan.total > 1 && (
                <>
                  <br />
                  {t.fan(n(recap.topSongFan.rank), n(recap.topSongFan.total))}
                </>
              )}
            </p>
          </div>
          <Art name="vinyl" />
        </>
      ),
    });
  }

  if (recap.songs.length > 1) {
    slides.push({
      id: "songs",
      content: (
        <>
          <h2>{t.topSongs}</h2>
          <ol className={s.rows}>
            {recap.songs.slice(0, 5).map((item, i) => (
              <li key={item.url} style={vars({ i })}>
                <b>{i + 1}</b>
                <Cover url={item.image} index={i} />
                <div>
                  <strong>{item.title}</strong>
                  <span>{t.times(n(item.plays), minutes(item.seconds))}</span>
                  <div className={s.bar} style={vars({ w: (item.plays / song.plays) * 100 })} />
                </div>
              </li>
            ))}
          </ol>
        </>
      ),
    });
  }

  const [artist] = recap.artists;
  if (artist) {
    slides.push({
      id: "artists",
      content: (
        <>
          <div className={s.words}>
            <p className={s.lead}>{t.artistOfYear}</p>
            <h2 className={cn(s.deep, sizeOf(artist.name))}>{shorten(artist.name, 60)}</h2>
            <div className={s.podium}>
              {[1, 0, 2].map((rank, i) => {
                const item = recap.artists[rank];
                return item ? (
                  <div key={rank} style={vars({ i, column: i + 1, h: [23, 15, 10][rank] })}>
                    <Cover url={item.image} index={rank} />
                    <strong>{shorten(item.name, 26)}</strong>
                    <div className={s.box}>
                      <b>{rank + 1}</b>
                    </div>
                  </div>
                ) : null;
              })}
            </div>
            {recap.artistCount > 1 && <p className={s.lead}>{t.artists(n(recap.artistCount))}</p>}
          </div>
          <Art name="singer" />
        </>
      ),
    });
  }

  const most = Math.max(...recap.months.map((month) => month.plays));
  const best = recap.months.findIndex((month) => month.plays === most);
  const favorite = recap.months[best].top;
  slides.push({
    id: "months",
    content: (
      <>
        <div className={s.words}>
          <h2 className={s.deep}>{t.month(best)}</h2>
          <p className={s.lead}>{t.monthTop(n(most), favorite ? shorten(favorite.title, 60) : undefined)}</p>
        </div>
        <Art name="bars" />
        <div className={s.chart}>
          {recap.months.map(({ plays }, i) => (
            <div key={i} className={cn(i === best && s.most)} style={vars({ h: (plays / most) * 74, i })}>
              <b>{plays > 0 && n(plays)}</b>
              <i />
              <span>{t.monthShort(i)}</span>
            </div>
          ))}
        </div>
      </>
    ),
  });

  const busiest = recap.hours.indexOf(Math.max(...recap.hours));
  const night = NIGHT.reduce((sum, hour) => sum + recap.hours[hour], 0) / total;
  const weekend = (recap.weekdays[5] + recap.weekdays[6]) / total;
  slides.push({
    id: "hours",
    content: (
      <>
        <div className={s.stars} />
        <div className={s.words}>
          <h2 className={s.deep}>{t.hour(`${String(busiest).padStart(2, "0")}:00`)}</h2>
          <div className={s.side}>
            <Clock hours={recap.hours} />
            <div className={s.shares}>
              <span>
                <b>{percent.format(night)}</b>
                {t.night}
              </span>
              <span>
                <b>{percent.format(weekend)}</b>
                {t.weekend}
              </span>
            </div>
          </div>
        </div>
        <Art name="moon" />
      </>
    ),
  });

  const { persona, personaText } = data.texts[lang];
  slides.push({
    id: "persona",
    content: (
      <>
        <div className={s.sun} />
        <Art name={MASCOTS[recap.persona] ?? "hello"} />
        <div className={s.words}>
          <p className={s.lead}>{t.listenerType}</p>
          {/* The name starts with an emoji, which would get no 3D side. */}
          <h2 className={s.deep}>{persona.replace(/^[^\p{L}]+/u, "")}</h2>
          <p className={s.lead}>{personaText}</p>
        </div>
      </>
    ),
  });

  const facts = [
    recap.onlyMine.count > 0 && t.onlyMine(n(recap.onlyMine.count)),
    recap.streak > 1 && t.streak(n(recap.streak)),
    recap.repeat && recap.repeat.plays > 1 && t.repeat(n(recap.repeat.plays), shorten(recap.repeat.title, 40)),
    recap.crowd && recap.crowd.people > 1 && t.crowd(n(recap.crowd.people)),
    recap.longestSession && t.session(minutes(recap.longestSession.seconds)),
    recap.biggestDay && t.biggestDay(day(recap.biggestDay.day), n(recap.biggestDay.plays)),
    t.songCount(n(recap.songCount)),
    recap.commands.total > 0 && t.commands(n(recap.commands.total)),
    recap.playlists.count > 0 && t.playlists(n(recap.playlists.count)),
  ].filter((fact): fact is string[] => Boolean(fact));
  slides.push({
    id: "facts",
    content: (
      <>
        <h2 className={s.deep}>{t.funFacts}</h2>
        <div className={s.notes}>
          {facts.slice(0, 6).map(([value, text], i) => (
            <div key={text} style={vars({ i })}>
              <b>{value}</b>
              {text}
            </div>
          ))}
        </div>
      </>
    ),
  });

  slides.push({ id: "card", content: <Card data={data} lang={lang} /> });
  return slides;
}
