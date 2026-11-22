import { cn, initials } from "@/lib/utils";

/** A profile photo when there is one, otherwise the person's initials. */
export function Avatar({ name, src, className }: { name: string; src?: string | null; className?: string }) {
  return (
    <span
      className={cn("inline-flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary text-xs font-semibold text-primary-foreground", className)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- short-lived storage URLs */}
      {src ? <img src={src} alt="" className="size-full object-cover" /> : initials(name)}
    </span>
  );
}
