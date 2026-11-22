"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { AlertCircle, Camera, CheckCircle2, Loader2, Trash2 } from "lucide-react";
import { UPLOAD_RULES } from "@veenix/shared";
import { changePassword, emailResetLink, setAvatar, updateName } from "@/actions/profile";
import type { ActionResult } from "@/lib/actionResult";
import { uploadFile } from "@/lib/upload-client";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

type State = (ActionResult & { at: number }) | null;
const run = (action: (f: FormData) => Promise<ActionResult>) => async (_: State, f: FormData): Promise<State> => ({ ...(await action(f)), at: Date.now() });

function Status({ state, success }: { state: State; success: string }) {
  if (!state) return null;
  return state.ok ? (
    <p role="status" className="flex items-center gap-1.5 text-sm text-emerald-700">
      <CheckCircle2 className="size-4 shrink-0" /> {success}
    </p>
  ) : (
    <p role="alert" className="flex items-start gap-1.5 text-sm text-red-700">
      <AlertCircle className="mt-0.5 size-4 shrink-0" /> {state.error}
    </p>
  );
}

/** The profile photo: picking a file uploads and saves it at once. */
export function PhotoPicker({ name, avatarUrl }: { name: string; avatarUrl: string | null }) {
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const shown = preview ?? avatarUrl;

  const pick = (file: File | undefined) => {
    if (!file) return;
    const ext = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
    if (!UPLOAD_RULES.avatars.exts.includes(ext)) return setError(UPLOAD_RULES.avatars.label);
    setError(null);
    setPreview(URL.createObjectURL(file));
    start(async () => {
      try {
        const r = await setAvatar(await uploadFile(file, "avatars"));
        if (!r.ok) {
          setError(r.error);
          setPreview(null);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not upload the photo. Try again.");
        setPreview(null);
      }
    });
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={pending}
        aria-label={shown ? "Change your photo" : "Add a photo"}
        className="group relative rounded-full focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <Avatar name={name} src={shown} className="size-28 text-3xl" />
        <span
          className={`absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white transition-opacity duration-150 ${pending ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"}`}
        >
          {pending ? <Loader2 className="size-6 animate-spin" /> : <Camera className="size-6" />}
        </span>
      </button>
      <input ref={input} type="file" accept={UPLOAD_RULES.avatars.exts.join(",")} className="sr-only" tabIndex={-1} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      <div className="flex gap-1">
        <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => input.current?.click()}>
          <Camera className="size-3.5" /> {shown ? "Change photo" : "Add photo"}
        </Button>
        {shown && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={pending}
            aria-label="Remove photo"
            className="text-muted-foreground hover:bg-red-50 hover:text-red-600"
            onClick={() => start(async () => {
              const r = await setAvatar(null);
              if (r.ok) setPreview(null);
              else setError(r.error);
            })}
          >
            <Trash2 className="size-3.5" />
          </Button>
        )}
      </div>
      {error ? <p role="alert" className="max-w-56 text-center text-xs text-red-700">{error}</p> : <p className="text-xs text-muted-foreground">PNG, JPG or WEBP, up to 10 MB</p>}
    </div>
  );
}

export function NameForm({ name }: { name: string }) {
  const [state, action, pending] = useActionState(run(updateName), null);
  const [value, setValue] = useState(name);
  return (
    <form action={action} className="grid gap-3">
      <Field label="Name" htmlFor="name" hint="Shown to your team on tasks, updates and in VeenBot.">
        <div className="flex gap-2">
          <Input id="name" name="name" value={value} onChange={(e) => setValue(e.target.value)} maxLength={80} autoComplete="name" required className="max-w-sm" />
          <Button type="submit" disabled={pending || value.trim() === name || !value.trim()}>
            {pending ? "Saving..." : "Save"}
          </Button>
        </div>
      </Field>
      <Status state={state} success="Name saved." />
    </form>
  );
}

export function PasswordForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState(run(changePassword), null);
  const [reset, sendReset, sending] = useActionState(run(() => emailResetLink()), null);
  return (
    <div className="grid gap-4">
      {/* React clears the fields after each try, so a password never lingers on screen. */}
      <form action={action} className="grid max-w-sm gap-3">
        <Field label="Current password" htmlFor="currentPassword">
          <Input id="currentPassword" name="currentPassword" type="password" autoComplete="current-password" required />
        </Field>
        <Field label="New password" htmlFor="newPassword" hint="At least 12 characters.">
          <Input id="newPassword" name="newPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
        </Field>
        <Field label="Confirm new password" htmlFor="confirmPassword">
          <Input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
        </Field>
        <Button type="submit" className="w-fit" disabled={pending}>
          {pending ? "Changing..." : "Change password"}
        </Button>
        <Status state={state} success="Password changed. You've been signed out on your other devices." />
      </form>
      <form action={sendReset} className="grid gap-1.5 border-t pt-4">
        <p className="text-sm text-muted-foreground">Forgot your current password? We'll email a reset link to {email}.</p>
        <Button type="submit" variant="outline" size="sm" className="w-fit" disabled={sending || reset?.ok}>
          {sending ? "Sending..." : reset?.ok ? "Link sent" : "Email me a reset link"}
        </Button>
        <Status state={reset} success="Check your inbox. The link expires in 1 hour." />
      </form>
    </div>
  );
}
