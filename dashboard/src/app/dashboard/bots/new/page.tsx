"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { CreateBotBody } from "@/types/api";
import { buttonClass } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { BotForm } from "../BotForm";

export default function NewBotPage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const create = useMutation({
    mutationFn: (body: CreateBotBody) => api.createBot(body),
    gcTime: 0, // the token must not stay in the mutation cache
    onSuccess: (bot) => {
      if (bot.isOnline) toast.success(`${bot.name} was added and is online`);
      else toast.warning(`${bot.name} was added, but it could not start`);
      void queryClient.invalidateQueries({ queryKey: ["bots"] });
      void queryClient.invalidateQueries({ queryKey: ["overview"] });
      router.push("/dashboard/bots");
    },
  });

  return (
    <div className="max-w-xl space-y-6">
      <div className="space-y-2">
        <Link
          href="/dashboard/bots"
          className={buttonClass({ variant: "ghost", size: "sm" }) + " -ml-3"}
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          All bots
        </Link>
        <PageHeader title="Add bot" />
        <p className="text-sm text-ink-muted">
          Create the application in the{" "}
          <a
            href="https://discord.com/developers/applications"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-accent underline"
          >
            Discord Developer Portal
          </a>
          , turn on the Message Content intent there, and copy the bot token. The bot starts as soon
          as it is added, which can take up to half a minute.
        </p>
      </div>

      <div className="rounded-xl border border-line bg-surface p-4 sm:p-5">
        <BotForm
          submitLabel={create.isPending ? "Adding" : "Add bot"}
          pending={create.isPending}
          error={create.error?.message}
          onCancel={() => router.push("/dashboard/bots")}
          onSubmit={({ token, prefix, name, status, activity, activityType }) =>
            create.mutate({
              token,
              prefix,
              status,
              activityType,
              name: name || undefined,
              activity: activity || undefined,
            })
          }
        />
      </div>
    </div>
  );
}
