import { Megaphone } from "lucide-react";
import type { AnnouncementDto } from "@veenix/shared";

/** Messages from the Veenix team, shown on every page until they clear them. Plain text only. */
export function AnnouncementBanner({ items }: { items: AnnouncementDto[] }) {
  if (!items.length) return null;
  return (
    <div role="status" className="border-b border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
      <ul className="mx-auto max-w-[1400px] space-y-1 px-6 py-2">
        {items.map((a) => (
          <li key={a.id} className="flex items-start gap-2 text-sm">
            <Megaphone className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span className="whitespace-pre-wrap">{a.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
