"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Plus, Server } from "lucide-react";
import { api } from "@/lib/api";
import type { Bot } from "@/types/api";
import { formatNumber, formatUptime } from "@/lib/utils";
import { Avatar } from "@/components/ui/Avatar";
import { buttonClass } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { PageHeader } from "@/components/ui/PageHeader";
import { StaleNotice } from "@/components/ui/QuerySection";
import { Skeleton } from "@/components/ui/Skeleton";
import { BotActions } from "./BotActions";
import { BotState } from "./BotState";

function BotRow({ bot }: { bot: Bot }) {
  const facts = [
    { label: "Servers", value: formatNumber(bot.guildCount) },
    { label: "Players", value: formatNumber(bot.playerCount) },
    { label: "Uptime", value: bot.isOnline ? formatUptime(bot.uptime) : "-" },
  ];

  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-3 p-4">
      <Link
        href={`/dashboard/bots/${bot.id}`}
        className="group flex min-w-0 flex-1 basis-64 items-center gap-3 rounded-lg"
      >
        <Avatar src={bot.avatar} name={bot.name} />
        <span className="min-w-0">
          <span
            className="block truncate font-medium text-ink group-hover:underline"
            title={bot.name}
          >
            {bot.name}
          </span>
          <BotState bot={bot} />
        </span>
      </Link>

      <dl className="grid w-full grid-cols-3 gap-4 text-sm sm:w-64">
        {facts.map(({ label, value }) => (
          <div key={label}>
            <dt className="text-xs text-ink-muted">{label}</dt>
            <dd className="font-medium text-ink tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="flex w-full justify-end gap-1 sm:w-32">
        <BotActions bot={bot} compact />
      </div>
    </li>
  );
}

export default function BotsPage() {
  const query = useQuery({
    queryKey: ["bots"],
    queryFn: api.getBots,
    refetchInterval: 30_000,
  });
  const { data: bots, error, refetch } = query;

  const addBot = (
    <Link href="/dashboard/bots/new" className={buttonClass()}>
      <Plus className="size-4" aria-hidden="true" />
      Add bot
    </Link>
  );

  let content;
  if (bots?.length) {
    content = (
      <ul className="divide-y divide-line">
        {[...bots]
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
          .map((bot) => (
            <BotRow key={bot.id} bot={bot} />
          ))}
      </ul>
    );
  } else if (bots) {
    content = (
      <EmptyState
        icon={Server}
        title="No bots yet"
        description="Add a bot with its Discord token to get started."
        action={addBot}
      />
    );
  } else if (error) {
    content = (
      <ErrorState
        title="Could not load the bots"
        message={error.message}
        onRetry={() => refetch()}
      />
    );
  } else {
    content = <Skeleton className="h-96" />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bots"
        description={
          bots && `${bots.filter((bot) => bot.isOnline).length} of ${bots.length} online`
        }
        actions={addBot}
      />
      {bots && <StaleNotice query={query} />}
      <div className="rounded-xl border border-line bg-surface">{content}</div>
    </div>
  );
}
