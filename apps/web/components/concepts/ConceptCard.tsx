"use client";
import { useState, useTransition } from "react";
import { Bookmark, BookmarkCheck, Loader2, Palette } from "lucide-react";
import type { ConceptDto } from "@veenix/shared";
import { updateConcept } from "@/actions/concepts";
import { Button } from "@/components/ui/button";

export const NOT_TO_SCALE = "AI concept, not to scale";

/** A room concept inside the chat: generating, failed, or the before/after preview with its actions. */
export function ConceptCard({ concept, onTryAnother, onChange }: { concept: ConceptDto; onTryAnother: (text: string) => void; onChange: () => void }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (concept.status === "generating" || concept.renderStatus === "generating") {
    return (
      <div className="flex aspect-[4/3] flex-col items-center justify-center gap-2 rounded-xl border bg-muted/40 text-sm text-muted-foreground" role="status">
        <Loader2 className="size-5 animate-spin" aria-hidden />
        Designing your room…
        <span className="text-xs">A couple of minutes. You can keep chatting.</span>
      </div>
    );
  }
  if (concept.status === "failed" || !concept.imageUrl) {
    return <p className="rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{concept.error ?? "The room concept didn't work. Please try again."}</p>;
  }
  // The chat shows only the dollhouse render; the photo, 3D and full-screen view stay out of it while they're tested.
  // The render's white background multiplies away into the chat. The restyled image is the fallback when there's no render.
  return (
    <div className="space-y-2">
      {/* eslint-disable-next-line @next/next/no-img-element -- short-lived storage URLs */}
      <img
        src={concept.renderUrl ?? concept.imageUrl}
        alt={concept.renderUrl ? `Dollhouse view of ${concept.name}` : concept.name}
        className={concept.renderUrl ? "w-full mix-blend-multiply" : "aspect-[4/3] w-full rounded-xl object-cover"}
      />
      <div className="flex items-baseline justify-between gap-2">
        <p className="truncate text-sm font-medium">{concept.name}</p>
        <span className="shrink-0 text-[11px] text-muted-foreground">{NOT_TO_SCALE}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="outline" onClick={() => onTryAnother(`Try another style for "${concept.name}": `)}>
          <Palette className="size-3.5" aria-hidden /> Try another style
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          aria-pressed={concept.saved}
          onClick={() =>
            start(async () => {
              const r = await updateConcept(concept.id, { saved: !concept.saved });
              setError(r.ok ? null : r.error);
              onChange();
            })
          }
        >
          {concept.saved ? <BookmarkCheck className="size-3.5" aria-hidden /> : <Bookmark className="size-3.5" aria-hidden />}
          {concept.saved ? "Saved" : "Save"}
        </Button>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
