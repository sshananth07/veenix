import type { PlatformFirmDto } from "@veenix/shared";
import { FIRM_STATE } from "@/lib/platform";
import { cn } from "@/lib/utils";

/** A firm's state as a pill with a dot, the same on every platform page. */
export function StatePill({ state }: { state: PlatformFirmDto["state"] }) {
  const s = FIRM_STATE[state];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-[3px] text-xs font-medium", s.pill)}>
      <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", s.dot)} />{s.label}
    </span>
  );
}
