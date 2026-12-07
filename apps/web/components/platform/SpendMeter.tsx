import { cn } from "@/lib/utils";

/**
 * Solid for what's spent, hatched for where the month is heading, against a whole (a budget or an allowance).
 * With `allowance`, the solid part turns amber from 80% of the whole and red from 100%.
 */
export function SpendMeter({ spent, projected, whole, allowance = false, className }: { spent: number; projected?: number; whole: number; allowance?: boolean; className?: string }) {
  const ratio = spent / Math.max(whole, 1);
  const at = (v: number) => Math.min(100, (v / Math.max(whole, 1)) * 100);
  const s = at(spent), p = projected === undefined ? s : Math.max(at(projected), s);
  const solid = allowance && ratio >= 1 ? "bg-red-600" : allowance && ratio >= 0.8 ? "bg-amber-500" : "bg-primary";
  return (
    <span aria-hidden className={cn("relative block h-1.5 overflow-hidden rounded-full bg-muted", className)}>
      <span className="absolute inset-y-0 bg-[repeating-linear-gradient(90deg,#A9B1E3_0_4px,transparent_4px_6px)]" style={{ left: `${s}%`, width: `${p - s}%` }} />
      <span className={cn("absolute inset-y-0 left-0 rounded-full", solid)} style={{ width: `${s}%` }} />
    </span>
  );
}
