"use client";

import { useRef, useState, useTransition } from "react";
import { AlertCircle, UploadCloud } from "lucide-react";
import { uploadProjectFiles } from "@/actions/files";
import { uploadFormFiles } from "@/lib/upload-client";
import { cn } from "@/lib/utils";

export const FILE_ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx";

// Every file dropped or picked is uploaded in one call to the server action.
export function useFileUpload(projectId: string) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function upload(files: FileList | File[]) {
    const list = Array.from(files);
    if (list.length === 0) return;
    const formData = new FormData();
    list.forEach((f) => formData.append("files", f));
    setError(null);
    startTransition(async () => {
      try {
        const result = await uploadProjectFiles(projectId, await uploadFormFiles(formData, "files"));
        if (!result.ok) setError(result.error);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not upload the file");
      }
      if (inputRef.current) inputRef.current.value = "";
    });
  }

  return { inputRef, error, pending, upload };
}

export function UploadError({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      {error}
    </p>
  );
}

// The empty state's click-to-browse and drag-and-drop area.
export function FileUploadDropzone({ projectId }: { projectId: string }) {
  const { inputRef, error, pending, upload } = useFileUpload(projectId);
  const [dragging, setDragging] = useState(false);

  return (
    <div className="grid gap-2">
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          upload(e.dataTransfer.files);
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors",
          dragging ? "border-primary bg-primary/5" : "border-border bg-muted/20 hover:border-primary/50 hover:bg-muted/30",
          pending && "pointer-events-none opacity-60"
        )}
      >
        <UploadCloud className="h-8 w-8 text-muted-foreground" />
        <div className="text-sm">
          <span className="font-medium text-primary">{pending ? "Uploading..." : "Click to browse"}</span>
          <span className="text-muted-foreground"> or drag and drop files here</span>
        </div>
        <p className="text-xs text-muted-foreground">PDF, JPG, PNG, DOC, XLS (max 10 MB each)</p>
        <input ref={inputRef} type="file" multiple className="hidden" accept={FILE_ACCEPT} onChange={(e) => e.target.files && upload(e.target.files)} />
      </div>
      <UploadError error={error} />
    </div>
  );
}
