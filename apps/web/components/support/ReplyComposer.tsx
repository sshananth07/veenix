"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { AlertCircle, Bold, Code, List, Paperclip, SquareCode, X } from "lucide-react";
import { replyToTicket } from "@/actions/tickets";
import { Button } from "@/components/ui/button";
import { uploadFile } from "@/lib/upload-client";
import { cn } from "@/lib/utils";

const MAX = 4000;
const MAX_FILES = 5;
const ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx";
const ALLOWED = /\.(pdf|png|jpe?g|webp|docx?|xlsx?)$/i;

/** A picture's own preview; other files show as a name. The object URL is released when the file is removed. */
function Attachment({ file, disabled, onRemove }: { file: File; disabled: boolean; onRemove: () => void }) {
  const url = useMemo(() => (file.type.startsWith("image/") ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const remove = (
    <button type="button" aria-label={`Remove ${file.name}`} disabled={disabled} onClick={onRemove} className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground">
      <X aria-hidden className="size-3" />
    </button>
  );
  return url ? (
    <li className="group relative size-16 overflow-hidden rounded-lg border bg-muted">
      {/* eslint-disable-next-line @next/next/no-img-element -- a local preview of a file not yet uploaded */}
      <img src={url} alt={file.name} className="size-full object-cover" />
      <span className="absolute right-0.5 top-0.5 rounded-full bg-background/90 shadow-xs">{remove}</span>
    </li>
  ) : (
    <li className="inline-flex max-w-full items-center gap-1.5 self-start rounded-md border bg-background py-1 pl-2 pr-1 text-xs">
      <Paperclip aria-hidden className="size-3 shrink-0 text-muted-foreground" />
      <span className="truncate">{file.name}</span>
      {remove}
    </li>
  );
}

/**
 * The box under the thread. Pictures can be pasted or dropped and show as thumbnails; the toolbar writes Markdown
 * that the thread renders. Replying to a resolved ticket reopens it.
 */
export function ReplyComposer({ id, resolved }: { id: string; resolved: boolean }) {
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pending, startTransition] = useTransition();
  const picker = useRef<HTMLInputElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const empty = body.trim() === "";

  const add = (more: File[]) => {
    const ok = more.filter((f) => ALLOWED.test(f.name));
    if (ok.length < more.length) setError("Only PDF, image, Word and Excel files can be attached.");
    else setError(null);
    setFiles((cur) => {
      const next = [...cur, ...ok];
      if (next.length > MAX_FILES) setError(`Attach up to ${MAX_FILES} files.`);
      return next.slice(0, MAX_FILES);
    });
  };

  /** Wraps the selection (or inserts the pair) and puts the caret back inside. */
  const wrap = (before: string, after = before) => {
    const el = text.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b } = el;
    setBody(body.slice(0, a) + before + body.slice(a, b) + after + body.slice(b));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + before.length, b + before.length); });
  };
  const bullet = () => {
    const el = text.current;
    if (!el) return;
    const a = body.lastIndexOf("\n", el.selectionStart - 1) + 1, end = el.selectionEnd;
    setBody(body.slice(0, a) + body.slice(a, end).split("\n").map((l) => `- ${l}`).join("\n") + body.slice(end));
    requestAnimationFrame(() => el.focus());
  };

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

  const tool = (label: string, Icon: typeof Bold, run: () => void) => (
    <button type="button" aria-label={label} title={label} disabled={pending} onClick={run} className="rounded-md p-1.5 text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30">
      <Icon aria-hidden className="size-4" />
    </button>
  );

  return (
    <form
      aria-label="Reply to the Veenix team"
      onSubmit={(e) => { e.preventDefault(); send(); }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
      onDrop={(e) => { e.preventDefault(); setDragging(false); add(Array.from(e.dataTransfer.files)); }}
      className={cn("relative rounded-xl border bg-card shadow-xs focus-within:border-ring/50 focus-within:ring-2 focus-within:ring-ring/15", dragging && "border-primary ring-2 ring-primary/20")}
    >
      {dragging && <div aria-hidden className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-card/90 text-sm font-medium text-primary">Drop to attach</div>}
      <label className="sr-only" htmlFor="ticket-reply">Your reply</label>
      <textarea
        ref={text}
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
        <ul className="flex flex-wrap items-start gap-2 px-4 pb-3">
          {files.map((f, i) => <Attachment key={`${f.name}-${i}`} file={f} disabled={pending} onRemove={() => setFiles(files.filter((_, j) => j !== i))} />)}
        </ul>
      )}
      {error && (
        <p role="alert" className="mx-4 mb-3 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />{error}
        </p>
      )}
      <div className="flex items-center gap-1 border-t px-3 py-2">
        <input ref={picker} type="file" multiple accept={ACCEPT} className="sr-only" tabIndex={-1} onChange={(e) => { add(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
        <button type="button" aria-label="Attach screenshot or file" title="Attach screenshot or file" disabled={pending || files.length >= MAX_FILES} onClick={() => picker.current?.click()} className="rounded-md p-1.5 text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-50">
          <Paperclip aria-hidden className="size-4" />
        </button>
        <span aria-hidden className="mx-1 h-4 w-px bg-border" />
        {tool("Bold", Bold, () => wrap("**"))}
        {tool("Inline code", Code, () => wrap("`"))}
        {tool("Code block", SquareCode, () => wrap("```\n", "\n```"))}
        {tool("Bulleted list", List, bullet)}
        <span className="ml-3 hidden text-xs text-muted-foreground @xl:inline">
          {body.length > MAX - 500 ? <span className="tabular-nums">{MAX - body.length} characters left</span> : "Ctrl or ⌘ + Enter to send"}
        </span>
        <Button type="submit" disabled={empty || pending} className="ml-auto">{pending ? "Sending..." : resolved ? "Reopen and send" : "Send reply"}</Button>
      </div>
    </form>
  );
}
