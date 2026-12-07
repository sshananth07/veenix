import Link from "next/link";

/** The white bar atop every platform page. It bleeds to the content's edges, so it undoes the layout's padding. */
export function PageHeader({ title, count, meta, crumbs = [], lead, badge, subtitle, children }: {
  title: string; count?: number; meta?: React.ReactNode; children?: React.ReactNode;
  /** Pages between Platform and this one, e.g. Firms above a single firm. */
  crumbs?: { label: string; href: string }[];
  /** A tile before the title, e.g. a firm's initials. */
  lead?: React.ReactNode;
  badge?: React.ReactNode;
  subtitle?: React.ReactNode;
}) {
  const link = "rounded-sm hover:text-foreground";
  return (
    <header className="-mx-8 -mt-6 mb-2 flex min-h-[72px] flex-wrap items-center gap-x-4 gap-y-2 border-b bg-card px-8 py-3">
      {lead}
      <div className="flex flex-col gap-0.5">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Link href="/platform" className={link}>Platform</Link>
          {crumbs.map((c) => (
            <span key={c.href} className="flex items-center gap-1.5">
              <span aria-hidden>/</span>
              <Link href={c.href} className={link}>{c.label}</Link>
            </span>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-semibold tracking-tight">
            {title}
            {count !== undefined && <span className="ml-2 text-sm font-medium tabular-nums text-muted-foreground">{count}</span>}
          </h1>
          {badge}
        </div>
        {subtitle && <p className="text-[13px] text-muted-foreground">{subtitle}</p>}
      </div>
      {(meta || children) && (
        <div className="ml-auto flex items-center gap-3">
          {meta && <span className="text-[13px] text-muted-foreground">{meta}</span>}
          {children}
        </div>
      )}
    </header>
  );
}
