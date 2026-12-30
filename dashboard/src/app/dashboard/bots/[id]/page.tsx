"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, ArrowLeft, Clock, Pencil, Server, Users } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import type { UpdateBotBody } from "@/types/api";
import { formatDate, formatNumber, formatUptime } from "@/lib/utils";
import { Avatar } from "@/components/ui/Avatar";
import { Button, buttonClass } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { PageHeader } from "@/components/ui/PageHeader";
import { StaleNotice } from "@/components/ui/QuerySection";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatCard } from "@/components/ui/StatCard";
import { BotActions } from "../BotActions";
import { activityTypes, BotForm, statusLabels } from "../BotForm";
import { BotState } from "../BotState";

export default function BotDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);

  const query = useQuery({
    queryKey: ["bot", id],
    queryFn: () => api.getBot(id),
    refetchInterval: 30_000,
  });
  const { data: bot, error, refetch } = query;

  const update = useMutation({
    mutationFn: (changes: UpdateBotBody) => api.updateBot(id, changes),
    onSuccess: () => {
      toast.success("Changes saved");
      setIsEditing(false);
      void queryClient.invalidateQueries({ queryKey: ["bots"] });
      return queryClient.invalidateQueries({ queryKey: ["bot", id] });
    },
  });

  const backLink = (
    <Link href="/dashboard/bots" className={buttonClass({ variant: "ghost", size: "sm" }) + " -ml-3"}>
      <ArrowLeft className="size-4" aria-hidden="true" />
      All bots
    </Link>
  );

  if (error instanceof ApiError && error.status === 404) {
    return (
      <EmptyState
        icon={Server}
        title="This bot does not exist"
        description="It may have been deleted."
        action={backLink}
      />
    );
  }
  if (!bot) {
    return (
      <div className="space-y-4">
        {backLink}
        {error ? (
          <ErrorState
            title="Could not load this bot"
            message={error.message}
            onRetry={() => refetch()}
          />
        ) : (
          <Skeleton className="h-96" />
        )}
      </div>
    );
  }

  const activityLabel = activityTypes.find(({ value }) => value === bot.activityType)?.label ?? "";
  const settings = [
    { label: "Name", value: bot.name },
    { label: "Client ID", value: bot.clientId },
    { label: "Command prefix", value: bot.prefix },
    { label: "Status", value: statusLabels[bot.status] ?? "-" },
    { label: "Activity", value: bot.activity ? `${activityLabel} ${bot.activity}`.trim() : "-" },
    { label: "Added", value: formatDate(bot.createdAt) },
  ];

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        {backLink}
        <PageHeader
          title={bot.name}
          actions={
            <BotActions bot={bot} onDeleted={() => router.replace("/dashboard/bots")} />
          }
        />
        <div className="flex items-center gap-3">
          <Avatar src={bot.avatar} name={bot.name} size={32} />
          <BotState bot={bot} />
        </div>
      </div>

      <StaleNotice query={query} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <StatCard
          label="Servers"
          value={formatNumber(bot.guildCount)}
          icon={Server}
          hint={`${formatNumber(bot.playerCount)} with a player`}
        />
        <StatCard label="Members" value={formatNumber(bot.userCount)} icon={Users} />
        <StatCard
          label="Uptime"
          value={bot.isOnline ? formatUptime(bot.uptime) : "-"}
          icon={Clock}
        />
        <StatCard
          label="Ping"
          value={bot.isOnline && bot.ping !== null && bot.ping >= 0 ? `${bot.ping} ms` : "-"}
          icon={Activity}
        />
      </div>

      <section
        aria-labelledby="bot-settings"
        className="rounded-xl border border-line bg-surface p-4 sm:p-5"
      >
        <div className="flex min-h-10 items-center justify-between gap-4">
          <h2 id="bot-settings" className="font-semibold text-ink">
            Settings
          </h2>
          {!isEditing && (
            <Button
              onClick={() => {
                update.reset();
                setIsEditing(true);
              }}
            >
              <Pencil className="size-4" aria-hidden="true" />
              Edit
            </Button>
          )}
        </div>

        <div className="mt-3">
          {isEditing ? (
            <div className="max-w-xl">
              <BotForm
                bot={bot}
                submitLabel={update.isPending ? "Saving" : "Save changes"}
                pending={update.isPending}
                error={update.error?.message}
                onCancel={() => setIsEditing(false)}
                onSubmit={(_, changed) => {
                  if (Object.keys(changed).length === 0) setIsEditing(false);
                  else update.mutate(changed);
                }}
              />
            </div>
          ) : (
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {settings.map(({ label, value }) => (
                <div key={label} className="min-w-0">
                  <dt className="text-sm text-ink-muted">{label}</dt>
                  <dd className="mt-0.5 break-words text-ink">{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </section>
    </div>
  );
}
