"use client";

import { Suspense } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { BarChart3 } from "lucide-react";
import { api } from "@/lib/api";
import { formatDuration, formatNumber } from "@/lib/utils";
import type { StatsQuery, TimePeriod, TimePoint } from "@/types/api";
import { avatarUrl } from "@/components/ui/Avatar";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field, inputClass } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { QuerySection } from "@/components/ui/QuerySection";
import { Skeleton } from "@/components/ui/Skeleton";
import { DurationBars } from "@/components/stats/DurationBars";
import { RankedList } from "@/components/stats/RankedList";
import { ServerPicker } from "@/components/stats/ServerPicker";
import { SourceBars } from "@/components/stats/SourceBars";
import { TimeChart } from "@/components/stats/TimeChart";
import { sourceName } from "@/components/stats/sources";

const DEFAULT_PERIOD: TimePeriod = "last_24_hours";

const periods: Record<TimePeriod, string> = {
  last_hour: "Last hour",
  last_4_hours: "Last 4 hours",
  today: "Today",
  yesterday: "Yesterday",
  last_24_hours: "Last 24 hours",
  last_7_days: "Last 7 days",
  last_30_days: "Last 30 days",
  all_time: "All time",
};

const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const CHART_SKELETON = "h-80";
const LIST_SKELETON = "h-136";

const nothingYet = (
  <EmptyState
    icon={BarChart3}
    title="Nothing in this period"
    description="Choose a longer period or another server."
  />
);

function isPeriod(value: string | null): value is TimePeriod {
  return value !== null && Object.hasOwn(periods, value);
}

const isFlat = (points: TimePoint[]) => points.every((point) => point.value === 0);

const plays = (count: number) => `${count.toLocaleString("en-US")} ${count === 1 ? "play" : "plays"}`;

/** The rest of the plays ran in an empty voice channel, as 24/7 servers do. */
const heardFor = ({ heard, seconds }: { heard: number; seconds: number }) =>
  `${heard.toLocaleString("en-US")} heard · ${formatDuration(seconds)}`;

const listeners = (average: number) =>
  `${average.toLocaleString("en-US", { maximumFractionDigits: 1 })} ${average === 1 ? "listener" : "listeners"}`;

function useStat<T>(name: string, filters: StatsQuery, load: (query: StatsQuery) => Promise<T>) {
  return useQuery({
    queryKey: ["stats", name, filters],
    queryFn: () => load(filters),
    placeholderData: keepPreviousData,
  });
}

function Stats() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const periodParam = searchParams.get("period");
  const serverParam = searchParams.get("server");
  const period = isPeriod(periodParam) ? periodParam : DEFAULT_PERIOD;
  const guildId = serverParam && /^\d{17,20}$/.test(serverParam) ? serverParam : undefined;
  const filters: StatsQuery = guildId ? { period, guildId } : { period };

  const setFilter = (key: "period" | "server", value?: string) => {
    const params = new URLSearchParams(searchParams);
    if (value) params.set(key, value);
    else params.delete(key);
    const query = params.toString();
    window.history.pushState(null, "", query ? `${pathname}?${query}` : pathname);
  };

  const playsChart = useStat("plays", filters, api.getPlaysChart);
  const listenersChart = useStat("listeners", filters, api.getListenersChart);
  const hours = useStat("hours", filters, api.getHoursChart);
  const weekdaysChart = useStat("weekdays", filters, api.getWeekdaysChart);
  const sources = useStat("sources", filters, api.getSourcesChart);
  const tracks = useStat("tracks", filters, api.getTopTracks);
  const requesters = useStat("requesters", filters, api.getTopRequesters);
  const servers = useStat("top-servers", filters, api.getTopServers);
  const commands = useStat("commands", filters, api.getTopCommands);

  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Statistics"
        description={`Days and hours are in your time zone, ${timeZone}.`}
      />

      <div role="group" aria-label="Filters" className="grid gap-3 sm:grid-cols-[13rem_minmax(0,20rem)]">
        <Field label="Period">
          {(id) => (
            <select
              id={id}
              value={period}
              onChange={(event) => setFilter("period", event.target.value)}
              className={inputClass}
            >
              {Object.entries(periods).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Server">
          {(id) => (
            <ServerPicker id={id} value={guildId} onChange={(server) => setFilter("server", server)} />
          )}
        </Field>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <QuerySection
          title="Plays over time"
          query={playsChart}
          isEmpty={isFlat}
          empty={nothingYet}
          skeletonClassName={CHART_SKELETON}
          className="lg:col-span-2"
        >
          {(points) => <TimeChart points={points} valueName="Plays" formatValue={plays} isCount />}
        </QuerySection>

        <QuerySection
          title="Average listeners"
          description="People in the voice channel per play that somebody heard"
          query={listenersChart}
          isEmpty={isFlat}
          empty={nothingYet}
          skeletonClassName={CHART_SKELETON}
        >
          {(points) => (
            <TimeChart points={points} valueName="Average listeners" formatValue={listeners} />
          )}
        </QuerySection>

        <QuerySection
          title="Sources"
          description="Where the played songs come from"
          query={sources}
          isEmpty={(data) => data.every(({ count }) => count === 0)}
          empty={nothingYet}
          skeletonClassName={CHART_SKELETON}
        >
          {(data) => <SourceBars sources={data} />}
        </QuerySection>

        <QuerySection
          title="Listening time by hour"
          description="Hour of the day, in your time zone"
          query={hours}
          isEmpty={(data) => data.every(({ seconds }) => seconds === 0)}
          empty={nothingYet}
          skeletonClassName={CHART_SKELETON}
        >
          {(data) => (
            <DurationBars
              labelName="Hour"
              rows={data.map(({ hour, seconds }) => {
                const start = String(hour).padStart(2, "0");
                return { label: start, name: `${start}:00 to ${start}:59`, seconds };
              })}
            />
          )}
        </QuerySection>

        <QuerySection
          title="Listening time by weekday"
          description="Day of the week, in your time zone"
          query={weekdaysChart}
          isEmpty={(data) => data.every(({ seconds }) => seconds === 0)}
          empty={nothingYet}
          skeletonClassName={CHART_SKELETON}
        >
          {(data) => (
            <DurationBars
              labelName="Weekday"
              rows={data.map(({ weekday, seconds }) => {
                const name = weekdays[weekday - 1];
                return { label: name.slice(0, 3), name, seconds };
              })}
            />
          )}
        </QuerySection>

        <QuerySection
          title="Most played songs"
          description="All plays, the ones that somebody heard, and time listened"
          query={tracks}
          isEmpty={(data) => data.length === 0}
          empty={nothingYet}
          skeletonClassName={LIST_SKELETON}
        >
          {(data) => (
            <RankedList
              items={data.map((track, index) => ({
                key: `${track.url}-${index}`,
                label: track.title,
                note: sourceName(track.source),
                href: track.url,
                value: plays(track.plays),
                detail: heardFor(track),
              }))}
            />
          )}
        </QuerySection>

        <QuerySection
          title="Songs requested by"
          description="Who asked for the songs, not who listened"
          query={requesters}
          isEmpty={(data) => data.length === 0}
          empty={nothingYet}
          skeletonClassName={LIST_SKELETON}
        >
          {(data) => (
            <RankedList
              items={data.map((user) => ({
                key: user.userId,
                label: user.username ?? "Unknown user",
                note: user.username ? undefined : user.userId,
                avatar: avatarUrl(user.userId, user.avatar),
                value: plays(user.plays),
                detail: heardFor(user),
              }))}
            />
          )}
        </QuerySection>

        <QuerySection
          title="Most active servers"
          description="All plays, the ones that somebody heard, and time listened"
          query={servers}
          isEmpty={(data) => data.length === 0}
          empty={nothingYet}
          skeletonClassName={LIST_SKELETON}
        >
          {(data) => (
            <RankedList
              items={data.map((server) => ({
                key: server.guildId,
                label: server.guildName ?? "Unknown server",
                note: server.guildName ? undefined : server.guildId,
                value: plays(server.plays),
                detail: heardFor(server),
              }))}
            />
          )}
        </QuerySection>

        <QuerySection
          title="Most used commands"
          description="How often each command was run"
          query={commands}
          isEmpty={(data) => data.length === 0}
          empty={nothingYet}
          skeletonClassName={LIST_SKELETON}
        >
          {(data) => (
            <RankedList
              items={data.map((command) => ({
                key: command.name,
                label: command.name,
                value: formatNumber(command.count),
              }))}
            />
          )}
        </QuerySection>
      </div>
    </div>
  );
}

export default function StatsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Stats />
    </Suspense>
  );
}
