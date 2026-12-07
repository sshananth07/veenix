"use client";

import { useState, useTransition } from "react";
import { ExternalLink } from "lucide-react";
import { startViewAs } from "@/actions/platform";

/** The page the member was on, opened inside their firm as a read-only one-hour view. */
export function OpenInFirm({ orgId, path }: { orgId: string; path: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const open = () =>
    startTransition(async () => {
      setError(null);
      const result = await startViewAs(orgId, path); // redirects on success
      if (result && !result.ok) setError(result.error);
    });

  return (
    <div className="grid justify-items-end gap-1">
      <button
        type="button"
        onClick={open}
        disabled={pending}
        title="Opens this page in the firm's app, read-only for one hour"
        className="inline-flex max-w-full items-center gap-1.5 rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground hover:bg-muted/70 hover:text-primary focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60"
      >
        <span className="break-all text-left">{path}</span>
        <ExternalLink aria-hidden className="h-3 w-3 shrink-0" />
      </button>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
