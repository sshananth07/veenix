import { cn } from "@/lib/utils";

/** Solid for what's spent, hatched for where the month is heading, against a whole (a budget or an allowance). */
export function SpendMeter({ spent, projected, whole, className }: { spent: number; projected?: number; whole: number; className?: string }) {
  const at = (v: number) => Math.min(100, (v / Math.max(whole, 1)) * 100);
  const s = at(spent), p = projected === undefined ? s : Math.max(at(projected), s);
  return (
    <span aria-hidden className={cn("relative block h-1.5 overflow-hidden rounded-full bg-muted", className)}>
      <span className="absolute inset-y-0 bg-[repeating-linear-gradient(90deg,#A9B1E3_0_4px,transparent_4px_6px)]" style={{ left: `${s}%`, width: `${p - s}%` }} />
      <span className="absolute inset-y-0 left-0 rounded-full bg-primary" style={{ width: `${s}%` }} />
    </span>
  );
}
