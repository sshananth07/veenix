"use client";

import { useRef, useState } from "react";
import { Loader2, Plus, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCan } from "@/components/RoleGate";
import { FILE_ACCEPT, UploadError, useFileUpload } from "@/components/projects/FileUploadDropzone";

// The Files tab as one card. The whole card takes a dropped file; the button is for people who would rather browse.
export function FilesCard({ projectId, count, children }: { projectId: string; count: number; children: React.ReactNode }) {
  const canUpload = useCan("file:write");
  const { inputRef, error, pending, upload } = useFileUpload(projectId);
  const [dragging, setDragging] = useState(false);
  // dragenter and dragleave also fire for every child the pointer crosses, so count them.
  const depth = useRef(0);
  const carriesFiles = (e: React.DragEvent) => canUpload && e.dataTransfer.types.includes("Files");

  return (
    <section
      className="relative overflow-hidden rounded-xl border bg-card p-6 shadow-xs"
      onDragEnter={(e) => {
        if (!carriesFiles(e)) return;
        depth.current += 1;
        setDragging(true);
      }}
      onDragOver={(e) => carriesFiles(e) && e.preventDefault()}
      onDragLeave={(e) => {
        if (!carriesFiles(e)) return;
        depth.current -= 1;
        if (depth.current <= 0) setDragging(false);
      }}
      onDrop={(e) => {
        if (!carriesFiles(e)) return;
        e.preventDefault();
        depth.current = 0;
        setDragging(false);
        upload(e.dataTransfer.files);
      }}
    >
      <header className="-mx-6 flex items-center justify-between gap-6 border-b px-6 pb-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold tracking-tight">Files</h2>
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">{count}</span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            PDF, JPG, PNG, DOC, XLS, up to 10 MB each.{canUpload && " Drop files anywhere on this card."}
          </p>
        </div>
        {canUpload && (
          <>
            <Button onClick={() => inputRef.current?.click()} disabled={pending} className="shrink-0">
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              {pending ? "Uploading..." : "Upload file"}
            </Button>
            <input ref={inputRef} type="file" multiple className="hidden" accept={FILE_ACCEPT} onChange={(e) => e.target.files && upload(e.target.files)} />
          </>
        )}
      </header>

      {error && (
        <div className="mt-4">
          <UploadError error={error} />
        </div>
      )}

      {children}

      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary bg-card/90 text-primary">
          <UploadCloud className="h-8 w-8" />
          <p className="text-sm font-medium">Drop files here to upload</p>
        </div>
      )}
    </section>
  );
}
