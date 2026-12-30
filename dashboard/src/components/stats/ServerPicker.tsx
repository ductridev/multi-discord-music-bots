"use client";

import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronsUpDown } from "lucide-react";
import { api } from "@/lib/api";
import { cn, formatNumber } from "@/lib/utils";
import { inputClass } from "@/components/ui/Field";

const ALL_SERVERS = "All servers";

/** Lets "nhac" find "Nhạc" and "do" find "Đỏ". */
function searchable(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll("đ", "d");
}

interface ServerPickerProps {
  id: string;
  /** Undefined means all servers. */
  value?: string;
  onChange: (guildId?: string) => void;
}

export function ServerPicker({ id, value, onChange }: ServerPickerProps) {
  const listId = useId();
  // Null while the list is closed.
  const [search, setSearch] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const open = search !== null;

  const servers = useQuery({ queryKey: ["stats", "servers"], queryFn: () => api.getServers() });

  const selectedName = !value
    ? ALL_SERVERS
    : (servers.data?.find((server) => server.guildId === value)?.guildName ?? `Server ${value}`);

  const needle = searchable((search ?? "").trim());
  const options = [
    { guildId: undefined, name: ALL_SERVERS, members: undefined },
    ...(servers.data ?? []).map(({ guildId, guildName, memberCount }) => ({
      guildId,
      name: guildName,
      members: memberCount,
    })),
  ].filter((option) => searchable(option.name).includes(needle));

  const optionId = (index: number) => `${listId}-${index}`;
  const activeId = open && options[activeIndex] ? optionId(activeIndex) : undefined;

  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
  }, [activeId]);

  const openList = () => {
    if (open) return;
    if (servers.isError) servers.refetch();
    setSearch("");
    setActiveIndex(
      value ? (servers.data ?? []).findIndex((server) => server.guildId === value) + 1 : 0
    );
  };

  const close = () => setSearch(null);

  const choose = (index: number) => {
    const option = options[index];
    if (!option) return;
    close();
    if (option.guildId !== value) onChange(option.guildId);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Vietnamese and other input methods use these keys while composing a letter.
    if (event.nativeEvent.isComposing) return;
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp": {
        event.preventDefault();
        if (!open) return openList();
        const move = event.key === "ArrowDown" ? 1 : -1;
        if (options.length > 0) {
          setActiveIndex((activeIndex + move + options.length) % options.length);
        }
        return;
      }
      case "Enter":
        if (!open) return;
        event.preventDefault();
        return choose(activeIndex);
      case "Escape":
        return close();
      default:
        // The closed field shows the current server. Typing starts a new search instead of adding to it.
        if (!open && event.key.length === 1 && !event.ctrlKey && !event.metaKey) openList();
    }
  };

  return (
    <div className="relative">
      <input
        id={id}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={activeId}
        autoComplete="off"
        spellCheck={false}
        value={search ?? selectedName}
        placeholder={`Search, now: ${selectedName}`}
        onClick={openList}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => {
          setSearch(event.target.value);
          setActiveIndex(0);
        }}
        onKeyDown={handleKeyDown}
        onBlur={close}
        className={cn(inputClass, "truncate pr-9")}
      />
      <ChevronsUpDown
        className="pointer-events-none absolute top-3 right-3 size-4 text-ink-muted"
        aria-hidden="true"
      />

      <div
        hidden={!open}
        // Keeps the focus, and with it the open list, in the input.
        onMouseDown={(event) => event.preventDefault()}
        className="absolute inset-x-0 top-full z-10 mt-1 max-h-72 overflow-y-auto rounded-lg border border-line bg-surface p-1 shadow-lg"
      >
        <ul id={listId} role="listbox" aria-label="Servers">
          {open &&
            options.map((option, index) => (
              <li
                key={option.guildId ?? "all"}
                id={optionId(index)}
                role="option"
                aria-selected={option.guildId === value}
                onClick={() => choose(index)}
                onMouseMove={() => setActiveIndex(index)}
                className={cn(
                  "flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-md px-2 text-sm",
                  index === activeIndex && "bg-surface-muted",
                  option.guildId === value ? "font-medium text-ink" : "text-ink-muted"
                )}
              >
                <span className="min-w-0 truncate" title={option.name}>
                  {option.name}
                </span>
                {option.members !== undefined && (
                  <span className="shrink-0 text-xs font-normal text-ink-muted">
                    {formatNumber(option.members)} members
                  </span>
                )}
              </li>
            ))}
        </ul>
        <div role="status" className="text-sm text-ink-muted">
          {servers.isPending && <p className="px-2 py-2.5">Loading servers</p>}
          {servers.data && options.length === 0 && (
            <p className="px-2 py-2.5">No server has that name</p>
          )}
          {servers.isError && !servers.data && (
            <p className="px-2 py-2.5 text-danger">
              Could not load the servers. Open this list again to retry.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
