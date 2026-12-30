"use client";

import { ExternalLink } from "lucide-react";
import { useDashboardStore } from "@/store/dashboard";
import { formatDate } from "@/lib/utils";
import { Avatar } from "@/components/ui/Avatar";
import { buttonClass } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";

export default function ProfilePage() {
  const user = useDashboardStore((state) => state.user);
  if (!user) return null; // the layout shows its own loading state

  const facts = [
    { label: "Username", value: user.username },
    { label: "Discord ID", value: user.discordId },
    { label: "Role", value: <span className="capitalize">{user.role}</span> },
    { label: "First sign in", value: formatDate(user.createdAt) },
    { label: "Last sign in", value: formatDate(user.lastLogin) },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profile"
        description="Your name and picture come from Discord and can only be changed there."
        actions={
          <a
            href={`https://discord.com/users/${user.discordId}`}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass({ variant: "secondary" })}
          >
            <ExternalLink className="size-4" aria-hidden="true" />
            Open in Discord
          </a>
        }
      />
      <div className="flex flex-wrap items-start gap-6 rounded-xl border border-line bg-surface p-4 sm:p-5">
        <Avatar
          src={
            user.avatar &&
            `https://cdn.discordapp.com/avatars/${user.discordId}/${user.avatar}.png?size=128`
          }
          name={user.username}
          size={80}
        />
        <dl className="grid min-w-0 flex-1 basis-64 gap-4 sm:grid-cols-2">
          {facts.map(({ label, value }) => (
            <div key={label} className="min-w-0">
              <dt className="text-sm text-ink-muted">{label}</dt>
              <dd className="mt-0.5 break-words text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
