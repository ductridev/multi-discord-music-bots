"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { canSignIn, startDiscordLogin } from "@/lib/discordLogin";
import { Art, Story, type Slide } from "./Story";
import { buildSlides } from "./slides";
import { texts, type Lang } from "./texts";
import s from "./wrapped.module.css";

const never = () => () => {};
const browserLang = (): Lang => (navigator.language.startsWith("vi") ? "vi" : "en");

export function Wrapped() {
  const params = useSearchParams();
  const year = params.get("year");
  const wanted = params.get("lang");
  const detected = useSyncExternalStore<Lang>(never, browserLang, () => "vi");
  const [chosen, setChosen] = useState<Lang | null>(null);
  const lang = chosen ?? (wanted === "vi" || wanted === "en" ? wanted : detected);
  const t = texts[lang];

  const queryClient = useQueryClient();
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ["wrapped", year],
    queryFn: () => api.getWrapped(year),
    staleTime: Infinity,
  });
  const status = error instanceof ApiError ? error.status : undefined;

  const signIn = () => {
    const back = new URLSearchParams({ lang });
    if (year) back.set("year", year);
    startDiscordLogin(`/wrapped?${back}`);
  };
  const signOut = async () => {
    // Also after a failure: Discord then asks which account to use.
    await api.logoutWrapped().catch(() => undefined);
    // Forgets the Wrapped of the person who left, and asks again.
    await queryClient.resetQueries({ queryKey: ["wrapped"] });
  };

  const single = (words: ReactNode): Slide[] => [
    { id: "hello", content: (<><div className={s.words}>{words}</div><Art name="hello" /></>) },
  ];

  let slides: Slide[];
  if (data) {
    slides = buildSlides(data, lang, signOut);
  } else if (isFetching || !error) {
    slides = single(<h1 className={s.deep} role="status">{t.loading}</h1>);
  } else if (status === 401) {
    slides = single(
      <>
        <h1 className={s.deep}>{t.helloGuest}</h1>
        {params.get("error") === "login" && <p role="alert" className={s.lead}>{t.loginFailed}</p>}
        <button type="button" className={s.button} disabled={!canSignIn} onClick={signIn}>
          {t.login}
        </button>
        <p className={s.small}>{t.privacy}</p>
      </>
    );
  } else if (status === 404) {
    slides = single(
      <>
        <h1 className={s.deep}>{t.closed}</h1>
        <p className={s.lead}>{t.season}</p>
      </>
    );
  } else if (status === 400) {
    slides = single(
      <>
        <h1 className={s.deep}>{t.noYear}</h1>
        <a className={s.button} href="/wrapped">{t.latest}</a>
      </>
    );
  } else {
    slides = single(
      <>
        <h1 className={s.deep}>{t.broken}</h1>
        <p role="alert" className={s.lead}>{t.tryLater}</p>
        <button type="button" className={s.button} onClick={() => refetch()}>{t.retry}</button>
      </>
    );
  }

  return (
    <Story
      // A new person or year starts from the first slide.
      key={data ? `${data.user.name}:${data.recap.year}` : "guest"}
      slides={slides}
      lang={lang}
      title={data ? `BuNgo Wrapped ${data.recap.year}` : "BuNgo Wrapped"}
      onLang={() => setChosen(lang === "vi" ? "en" : "vi")}
    />
  );
}
