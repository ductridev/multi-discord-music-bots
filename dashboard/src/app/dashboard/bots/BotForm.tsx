"use client";

import { useState, type FormEvent } from "react";
import type { Bot, BotStatus } from "@/types/api";
import { Button } from "@/components/ui/Button";
import { Field, inputClass } from "@/components/ui/Field";

export interface BotFormValues {
  token: string;
  name: string;
  prefix: string;
  status: BotStatus;
  activity: string;
  activityType: number;
}

// Discord's activity type numbers. Streaming (1) is left out: without a stream link Discord shows it as Playing.
export const activityTypes = [
  { value: 0, label: "Playing" },
  { value: 2, label: "Listening to" },
  { value: 3, label: "Watching" },
  { value: 5, label: "Competing in" },
];

export const statusLabels: Record<BotStatus, string> = {
  online: "Online",
  idle: "Idle",
  dnd: "Do Not Disturb",
  invisible: "Invisible",
};

interface BotFormProps {
  /** The bot to edit. Without it the form is for a new bot and asks for a token. */
  bot?: Bot;
  submitLabel: string;
  pending: boolean;
  error?: string;
  /** `changed` holds only the fields that differ from the start. */
  onSubmit: (values: BotFormValues, changed: Partial<BotFormValues>) => void;
  onCancel: () => void;
}

export function BotForm({ bot, submitLabel, pending, error, onSubmit, onCancel }: BotFormProps) {
  // Read once, so that a background refresh of the bot does not overwrite what the user types.
  const [initial] = useState<BotFormValues>(() => ({
    token: "",
    name: bot?.name ?? "",
    prefix: bot?.prefix ?? "!",
    status: bot?.status ?? "online",
    activity: bot?.activity ?? "",
    activityType: bot?.activityType ?? 0,
  }));
  const [values, setValues] = useState(initial);

  const set = (change: Partial<BotFormValues>) =>
    setValues((current) => ({ ...current, ...change }));

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = {
      ...values,
      token: values.token.trim(),
      name: values.name.trim(),
      activity: values.activity.trim(),
    };
    const changed = Object.fromEntries(
      Object.entries(trimmed).filter(
        ([key]) => values[key as keyof BotFormValues] !== initial[key as keyof BotFormValues]
      )
    ) as Partial<BotFormValues>;
    onSubmit(trimmed, changed);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {!bot && (
        <Field label="Bot token" hint="Keep it secret. It is stored on the server and never shown again.">
          {(id, describedBy) => (
            <input
              id={id}
              aria-describedby={describedBy}
              type="password"
              autoComplete="off"
              required
              pattern=".*\S.*"
              className={`${inputClass} font-mono`}
              value={values.token}
              onChange={(event) => set({ token: event.target.value })}
            />
          )}
        </Field>
      )}

      <Field
        label="Name"
        hint={
          bot
            ? "The name in this dashboard. It does not change the name in Discord."
            : "Leave empty to use the name from Discord."
        }
      >
        {(id, describedBy) => (
          <input
            id={id}
            aria-describedby={describedBy}
            type="text"
            autoComplete="off"
            required={Boolean(bot)}
            maxLength={100}
            pattern=".*\S.*"
            className={inputClass}
            value={values.name}
            onChange={(event) => set({ name: event.target.value })}
          />
        )}
      </Field>

      <Field label="Command prefix" hint="For example ! for !play. Servers can set their own.">
        {(id, describedBy) => (
          <input
            id={id}
            aria-describedby={describedBy}
            type="text"
            autoComplete="off"
            required
            maxLength={10}
            pattern=".*\S.*"
            className={`${inputClass} font-mono`}
            value={values.prefix}
            onChange={(event) => set({ prefix: event.target.value })}
          />
        )}
      </Field>

      <Field label="Status">
        {(id) => (
          <select
            id={id}
            className={inputClass}
            value={values.status}
            onChange={(event) => set({ status: event.target.value as BotStatus })}
          >
            {Object.entries(statusLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        )}
      </Field>

      <div className="grid gap-5 sm:grid-cols-[12rem_1fr]">
        <Field label="Activity type">
          {(id) => (
            <select
              id={id}
              className={inputClass}
              value={values.activityType}
              onChange={(event) => set({ activityType: Number(event.target.value) })}
            >
              {!activityTypes.some(({ value }) => value === values.activityType) && (
                <option value={values.activityType}>Other ({values.activityType})</option>
              )}
              {activityTypes.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>

        <Field label="Activity text" hint="Shown under the name of the bot in Discord.">
          {(id, describedBy) => (
            <input
              id={id}
              aria-describedby={describedBy}
              type="text"
              autoComplete="off"
              maxLength={128}
              className={inputClass}
              value={values.activity}
              onChange={(event) => set({ activity: event.target.value })}
            />
          )}
        </Field>
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm break-words text-danger">
          {error}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" disabled={pending} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
