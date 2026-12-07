import Link from "next/link";
import { ArrowRight, type LucideIcon } from "lucide-react";

export const authCard =
  "rounded-2xl border border-slate-200 bg-white p-8 shadow-[0_1px_2px_rgb(15_23_42/0.04),0_12px_32px_-16px_rgb(15_23_42/0.18)]";

// Cards rise in one after another; off when the user asks for less motion.
export const cascade =
  "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-500 motion-safe:fill-mode-both";

export function AuthLinkCard({ href, icon: Icon, title, hint, index = 0 }: {
  href: string;
  icon: LucideIcon;
  title: string;
  hint: string;
  index?: number; // position in the cascade
}) {
  return (
    <Link
      href={href}
      style={{ animationDelay: `${120 + index * 90}ms` }}
      className={`${cascade} group flex items-center gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-[0_1px_2px_rgb(15_23_42/0.04)] transition-[border-color,box-shadow,translate] duration-200 hover:-translate-y-px hover:border-primary/30 hover:shadow-[0_8px_20px_-12px_rgb(33_48_130/0.35)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary`}
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/8 text-primary">
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-slate-900">{title}</span>
        <span className="block text-sm text-muted-foreground">{hint}</span>
      </span>
      <ArrowRight className="size-4 shrink-0 text-slate-400 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden />
    </Link>
  );
}
