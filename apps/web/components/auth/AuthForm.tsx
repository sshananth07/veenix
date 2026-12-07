"use client";

import { useState, useTransition } from "react";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { authCard, cascade } from "./card";

export function AuthForm({ title, subtitle, submitLabel, onSubmit, children, footer, links }: {
  title: string;
  subtitle?: string;
  submitLabel: string;
  onSubmit: (form: FormData) => Promise<string | null>; // resolves to an error message, or null
  children: React.ReactNode;
  footer?: React.ReactNode; // small in-card action, e.g. "Use a backup code"
  links?: React.ReactNode; // AuthLinkCards stacked under the card
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      <form className={`${authCard} ${cascade} space-y-5`} action={(form) => start(async () => setError(await onSubmit(form)))}>
        <div className="mb-7">
          <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-2 text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        {children}
        {error && (
          <p role="alert" className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </p>
        )}
        <Button type="submit" className="h-11 w-full text-base" disabled={pending}>{pending ? "Please wait..." : submitLabel}</Button>
        {footer && <div className="text-center text-sm text-muted-foreground [&_a]:font-medium [&_a]:text-primary [&_button]:font-medium [&_button]:text-primary [&_button]:underline-offset-4 [&_button:hover]:underline">{footer}</div>}
      </form>
      {links}
    </div>
  );
}
