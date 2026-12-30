import { Avatar } from "@/components/ui/Avatar";

export interface RankedItem {
  key: string;
  label: string;
  note?: string;
  /** Opens in a new tab. Anything but http(s) is shown as plain text. */
  href?: string;
  /** Undefined hides the picture, null shows the first letter. */
  avatar?: string | null;
  value: string;
  detail?: string;
}

export function RankedList({ items }: { items: RankedItem[] }) {
  return (
    <ol className="divide-y divide-line">
      {items.map(({ key, label, note, href, avatar, value, detail }, index) => {
        const text = (
          <>
            <span className="line-clamp-2 text-sm break-words text-ink sm:line-clamp-1" title={label}>
              {label}
            </span>
            {note && <span className="block truncate text-xs text-ink-muted">{note}</span>}
          </>
        );
        const isLink = href !== undefined && /^https?:\/\//i.test(href);

        return (
          <li key={key} className="flex min-h-12 items-center gap-3">
            <span className="w-5 shrink-0 text-right text-sm text-ink-muted tabular-nums" aria-hidden="true">
              {index + 1}
            </span>
            {avatar !== undefined && <Avatar src={avatar} name={label} size={28} />}
            {isLink ? (
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                className="block min-w-0 flex-1 rounded py-2.5 decoration-ink-muted underline-offset-2 hover:underline"
              >
                {text}
              </a>
            ) : (
              <span className="block min-w-0 flex-1 py-2.5">{text}</span>
            )}
            <span className="shrink-0 py-2.5 text-right tabular-nums">
              <span className="block text-sm font-medium text-ink">{value}</span>
              {detail && <span className="block text-xs text-ink-muted">{detail}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
