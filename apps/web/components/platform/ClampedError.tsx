"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** A job's last error cut to two lines. Show more appears only when something is actually hidden. */
export function ClampedError({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && !open) setCut(el.scrollHeight > el.clientHeight + 1);
  }, [text, open]);

  return (
    <div className="grid justify-items-start gap-1">
      <p ref={ref} className={cn("whitespace-pre-wrap break-words font-mono text-xs text-muted-foreground", !open && "line-clamp-2")}>{text}</p>
      {(cut || open) && (
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="rounded-sm text-xs font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
          {open ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}
