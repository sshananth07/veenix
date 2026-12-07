"use client";

import { useRef, useState, useTransition } from "react";
import { AlertCircle, Lock, Paperclip, X } from "lucide-react";
import { addTicketNote, presignPlatformUpload, replyAsPlatform } from "@/actions/platform";
import { Button } from "@/components/ui/button";
import { uploadFile } from "@/lib/upload-client";
import { cn } from "@/lib/utils";

const MAX = 4000;
const MAX_FILES = 5;
const ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx";

type Mode = "reply" | "note";

/**
 * The box under the thread. A public reply is emailed to the raiser and shown on their Support page:
 * Send reply hands the ticket to the firm, Send and resolve closes it. An internal note is for operators only.
 */
export function TicketComposer({ orgId, id, raiser }: { orgId: string; id: string; raiser: string }) {
  const [mode, setMode] = useState<Mode>("reply");
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState<"waiting" | "resolved" | "note" | null>(null);
  const [pending, startTransition] = useTransition();
  const picker = useRef<HTMLInputElement>(null);
  const empty = body.trim() === "";
  const note = mode === "note";

  const send = (what: "waiting" | "resolved" | "note") =>
    startTransition(async () => {
      setError(null);
      setSending(what);
      try {
        const form = new FormData();
        form.set("body", body);
        if (what !== "note") form.set("status", what);
        for (const f of files) {
          const { key, name } = await uploadFile(f, "files", (input) => presignPlatformUpload(orgId, input));
          form.append("filesKey", key);
          form.append("filesName", name);
        }
        const result = await (what === "note" ? addTicketNote : replyAsPlatform)(orgId, id, form);
        if (result.ok) { setBody(""); setFiles([]); } else setError(result.error);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not send. Try again.");
      }
      setSending(null);
    });

  const submit = () => { if (!empty && !pending) send(note ? "note" : "waiting"); };

  const tab = (m: Mode, label: string, icon?: React.ReactNode) => (
    <button
      type="button"
      role="tab"
      aria-selected={mode === m}
      onClick={() => setMode(m)}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[13px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/30",
        mode === m ? (m === "note" ? "bg-amber-100 text-amber-900" : "bg-muted text-foreground") : "text-muted-foreground hover:text-foreground",
      )}
    >
      {icon}{label}
    </button>
  );

  return (
    <form
      aria-label={note ? "Add an internal note" : "Reply to the firm"}
      onSubmit={(e) => { e.preventDefault(); submit(); }}
      className={cn("rounded-xl border shadow-xs focus-within:border-ring/50 focus-within:ring-2 focus-within:ring-ring/15", note ? "border-amber-200 bg-amber-50/50" : "bg-card")}
    >
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <div role="tablist" aria-label="Message type" className="flex gap-1">
          {tab("reply", "Public reply")}
          {tab("note", "Internal note", <Lock aria-hidden className="h-3 w-3" />)}
        </div>
        <span className="ml-1 text-xs text-muted-foreground">
          {note ? "Only operators see this. No email is sent." : `Emailed to ${raiser} and shown on their Support page`}
        </span>
      </div>
      <label className="sr-only" htmlFor="ticket-reply">{note ? "Note" : "Message"}</label>
      <textarea
        id="ticket-reply"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit(); }}
        maxLength={MAX}
        rows={5}
        placeholder={note ? "Write a note for the team…" : "Write a reply…"}
        className="block min-h-32 w-full resize-y bg-transparent px-4 py-3 text-sm leading-relaxed outline-none placeholder:text-muted-foreground"
      />
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-2 px-4 pb-3">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="inline-flex max-w-full items-center gap-1.5 rounded-md border bg-background py-1 pl-2 pr-1 text-xs">
              <Paperclip aria-hidden className="h-3 w-3 shrink-0 text-muted-foreground" />
              <span className="truncate">{f.name}</span>
              <button type="button" aria-label={`Remove ${f.name}`} disabled={pending} onClick={() => setFiles(files.filter((_, j) => j !== i))} className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground">
                <X aria-hidden className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="mx-4 mb-3 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      )}
      <div className="flex items-center gap-3 border-t px-4 py-2.5">
        <input
          ref={picker}
          type="file"
          multiple
          accept={ACCEPT}
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => { setFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, MAX_FILES)); e.target.value = ""; }}
        />
        <Button type="button" variant="ghost" size="sm" disabled={pending || files.length >= MAX_FILES} onClick={() => picker.current?.click()} className="gap-1.5">
          <Paperclip aria-hidden className="h-4 w-4" />Attach
        </Button>
        <span className="text-xs text-muted-foreground">
          {body.length > MAX - 500 ? <span className="tabular-nums">{MAX - body.length} characters left</span> : "Ctrl or ⌘ + Enter to send"}
        </span>
        <div className="ml-auto flex items-center gap-2">
          {!note && (
            <Button type="button" variant="outline" size="sm" disabled={empty || pending} onClick={() => send("resolved")}>
              {sending === "resolved" ? "Sending..." : "Send and resolve"}
            </Button>
          )}
          <Button type="submit" size="sm" disabled={empty || pending}>
            {note ? (sending === "note" ? "Saving..." : "Add note") : sending === "waiting" ? "Sending..." : "Send reply"}
          </Button>
        </div>
      </div>
    </form>
  );
}
