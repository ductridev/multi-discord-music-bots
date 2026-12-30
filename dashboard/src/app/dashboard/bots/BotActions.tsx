"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Power, PowerOff, RotateCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { Bot } from "@/types/api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

const actions = {
  start: { label: "Start", busy: "Starting", done: "started", icon: Power, run: api.startBot },
  restart: {
    label: "Restart",
    busy: "Restarting",
    done: "restarted",
    icon: RotateCw,
    run: api.restartBot,
    warning: "Music stops in every server until the bot is back.",
  },
  stop: {
    label: "Stop",
    busy: "Stopping",
    done: "stopped",
    icon: PowerOff,
    run: api.stopBot,
    warning: "Music stops in every server, and the bot stays offline until you start it again.",
  },
  delete: {
    label: "Delete",
    busy: "Deleting",
    done: "deleted",
    icon: Trash2,
    run: api.deleteBot,
    warning:
      "The bot goes offline and its server settings are removed. This cannot be undone, and adding it again needs the token.",
  },
};

type Action = keyof typeof actions;

interface BotActionsProps {
  bot: Bot;
  /** Only icons, for use in a list. */
  compact?: boolean;
  onDeleted?: () => void;
}

export function BotActions({ bot, compact = false, onDeleted }: BotActionsProps) {
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState<"restart" | "stop" | "delete" | null>(null);

  const { mutate, isPending, variables } = useMutation({
    mutationFn: (action: Action) => actions[action].run(bot.id),
    onSuccess: (_, action) => {
      toast.success(`${bot.name} was ${actions[action].done}`);
      if (action === "delete") onDeleted?.();
    },
    onError: (error, action) => {
      toast.error(`Could not ${action} ${bot.name}`, { description: error.message });
    },
    onSettled: (_, error, action) => {
      setAsking(null);
      void queryClient.invalidateQueries({ queryKey: ["bots"] });
      void queryClient.invalidateQueries({ queryKey: ["overview"] });
      void queryClient.invalidateQueries({
        queryKey: ["bot", bot.id],
        // A deleted bot would only answer "not found" while its page closes.
        refetchType: action === "delete" && !error ? "none" : "active",
      });
    },
  });

  const available: Action[] = [
    bot.isOnline ? "restart" : "start",
    // Also for a bot that failed to start, or it starts again together with the bot process.
    ...(bot.isOnline || bot.active ? (["stop"] as const) : []),
    "delete",
  ];

  return (
    <>
      {available.map((action) => {
        const { label, busy, icon } = actions[action];
        const isRunning = isPending && variables === action;
        const Icon = isRunning ? Loader2 : icon;
        const text = isRunning ? busy : label;
        return (
          <Button
            key={action}
            variant={compact ? "ghost" : "secondary"}
            className={cn(compact && "px-2.5", action === "delete" && "text-danger hover:text-danger")}
            disabled={isPending}
            title={compact ? text : undefined}
            aria-label={compact ? `${text} ${bot.name}` : undefined}
            onClick={() => (action === "start" ? mutate(action) : setAsking(action))}
          >
            <Icon className={cn("size-4", isRunning && "animate-spin")} aria-hidden="true" />
            {!compact && text}
          </Button>
        );
      })}

      <ConfirmDialog
        open={asking !== null}
        title={asking ? `${actions[asking].label} ${bot.name}?` : ""}
        description={asking ? actions[asking].warning : ""}
        confirmLabel={asking ? (isPending ? actions[asking].busy : actions[asking].label) : ""}
        destructive={asking !== "restart"}
        busy={isPending}
        onConfirm={() => asking && mutate(asking)}
        onCancel={() => setAsking(null)}
      />
    </>
  );
}
