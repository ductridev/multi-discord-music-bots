import type { Bot } from "@/types/api";
import { cn } from "@/lib/utils";

function botState(bot: Bot) {
  if (bot.isOnline) return { label: "Online", dot: "bg-success", text: "text-ink-muted" };
  if (!bot.active) return { label: "Stopped", dot: "bg-ink-muted", text: "text-ink-muted" };
  return { label: "Offline", dot: "bg-danger", text: "font-medium text-danger" };
}

export function BotState({ bot }: { bot: Bot }) {
  const state = botState(bot);
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-sm", state.text)}>
      <span className={cn("size-2 shrink-0 rounded-full", state.dot)} aria-hidden="true" />
      {state.label}
    </span>
  );
}
