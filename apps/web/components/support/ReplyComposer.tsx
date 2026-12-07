"use client";

import { useRef, useState, useTransition } from "react";
import { AlertCircle, Paperclip, X } from "lucide-react";
import { replyToTicket } from "@/actions/tickets";
import { Button } from "@/components/ui/button";
import { uploadFile } from "@/lib/upload-client";

const MAX = 4000;
const MAX_FILES = 5;
const ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx";

/** The box under the thread. Pasting a screenshot attaches it. Replying to a resolved ticket reopens it. */
export function ReplyComposer({ id, resolved }: { id: string; resolved: boolean }) {
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const picker = useRef<HTMLInputElement>(null);
  const empty = body.trim() === "";

  const add = (more: File[]) => setFiles((cur) => [...cur, ...more].slice(0, MAX_FILES));

  const send = () => {
    if (empty || pending) return;
    startTransition(async () => {
      setError(null);
      try {
        const form = new FormData();
        form.set("body", body);
        for (const f of files) {
          const { key, name } = await uploadFile(f, "files");
          form.append("filesKey", key);
          form.append("filesName", name);
        }
        const r = await replyToTicket(id, form);
        if (r.ok) { setBody(""); setFiles([]); } else setError(r.error);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not send. Try again.");
      }
    });
  };

  return (
    <form
      aria-label="Reply to the Veenix team"
      onSubmit={(e) => { e.preventDefault(); send(); }}
      className="rounded-xl border bg-card shadow-xs focus-within:border-ring/50 focus-within:ring-2 focus-within:ring-ring/15"
    >
      <label className="sr-only" htmlFor="ticket-reply">Your reply</label>
      <textarea
        id="ticket-reply"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send(); }}
        onPaste={(e) => {
          const pasted = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith("image/"));
          if (pasted.length) { e.preventDefault(); add(pasted.map((f, i) => new File([f], f.name === "image.png" ? `screenshot-${Date.now()}-${i}.png` : f.name, { type: f.type }))); }
        }}
        maxLength={MAX}
        rows={4}
        placeholder={resolved ? "Still having trouble? Reply to reopen this ticket…" : "Write a reply, or paste a screenshot…"}
        className="block min-h-28 w-full resize-y rounded-t-xl bg-transparent px-4 py-3 text-sm leading-relaxed outline-none placeholder:text-muted-foreground"
      />
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-2 px-4 pb-3">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="inline-flex max-w-full items-center gap-1.5 rounded-md border bg-background py-1 pl-2 pr-1 text-xs">
              <Paperclip aria-hidden className="size-3 shrink-0 text-muted-foreground" />
              <span className="truncate">{f.name}</span>
              <button type="button" aria-label={`Remove ${f.name}`} disabled={pending} onClick={() => setFiles(files.filter((_, j) => j !== i))} className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground">
                <X aria-hidden className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="mx-4 mb-3 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />{error}
        </p>
      )}
      <div className="flex items-center gap-3 border-t px-4 py-2.5">
        <input ref={picker} type="file" multiple accept={ACCEPT} className="sr-only" tabIndex={-1} onChange={(e) => { add(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
        <Button type="button" variant="ghost" size="sm" disabled={pending || files.length >= MAX_FILES} onClick={() => picker.current?.click()} className="gap-1.5">
          <Paperclip aria-hidden className="size-4" />Attach screenshot or file
        </Button>
        <span className="text-xs text-muted-foreground">{body.length > MAX - 500 ? <span className="tabular-nums">{MAX - body.length} characters left</span> : "Ctrl or ⌘ + Enter to send"}</span>
        <Button type="submit" size="sm" disabled={empty || pending} className="ml-auto">{pending ? "Sending..." : resolved ? "Reopen and send" : "Send reply"}</Button>
      </div>
    </form>
  );
}
