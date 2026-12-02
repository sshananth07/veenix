import Link from "next/link";

/** The white bar atop every platform page. It bleeds to the content's edges, so it undoes the layout's padding. */
export function PageHeader({ title, count, meta, children }: { title: string; count?: number; meta?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="-mx-8 -mt-6 mb-2 flex min-h-[72px] flex-wrap items-center gap-x-4 gap-y-2 border-b bg-card px-8 py-3">
      <div className="flex flex-col gap-0.5">
        <nav aria-label="Breadcrumb" className="text-xs text-muted-foreground">
          <Link href="/platform" className="rounded-sm hover:text-foreground">Platform</Link>
        </nav>
        <h1 className="text-xl font-semibold tracking-tight">
          {title}
          {count !== undefined && <span className="ml-2 text-sm font-medium tabular-nums text-muted-foreground">{count}</span>}
        </h1>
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
