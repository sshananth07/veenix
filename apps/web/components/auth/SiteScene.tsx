"use client";

import { useEffect, useState } from "react";
import { Bot } from "lucide-react";
import { cn } from "@/lib/utils";
import s from "./SiteScene.module.css";

// Illustrative job story for the auth pages. One clock drives headline, message and illustration.
// Illustrations: Storyset (Pana), recoloured; credited on /credits, sources in each SVG.
const STAGES = [
  {
    label: "Lead",
    art: "lead",
    headline: "Every lead, followed up.",
    message: "New lead from Taman Desa: kitchen and two bathrooms. Shall I draft the quotation?",
  },
  {
    label: "Quotation",
    art: "quotation",
    headline: "Quotations with SST to the sen, signed online.",
    message: "The client signed the quotation, SST included. Shall I book the site start?",
  },
  {
    label: "Site work",
    art: "site-work",
    headline: "Site updates straight from WhatsApp.",
    message: "Logged today's site update: level 2 wall tiling done, photos attached.",
  },
  {
    label: "Invoice",
    art: "invoice",
    headline: "Invoice the moment the work is done.",
    message: "The progress invoice is ready. Approve it and I'll send it to the client.",
  },
];
const STEP_MS = 6500;

export function SiteScene() {
  const [stage, setStage] = useState(0);

  // Re-armed on every change, so a clicked stage also gets its full time.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setTimeout(() => setStage((n) => (n + 1) % STAGES.length), STEP_MS);
    return () => clearTimeout(id);
  }, [stage]);

  return (
    <section className={cn(s.panel, "sticky top-0 hidden h-dvh flex-col gap-8 overflow-hidden p-12 text-white lg:flex xl:p-16")}>
      <div>
        <div className="grid max-w-xl">
          {STAGES.map((st, n) => (
            <p
              key={st.label}
              className={cn(s.headline, "text-4xl font-semibold leading-[1.1] tracking-tight text-balance xl:text-5xl")}
              data-active={stage === n}
              aria-hidden={stage !== n}
            >
              {st.headline}
            </p>
          ))}
        </div>
        <div className="mt-8 flex gap-2" role="group" aria-label="Job stages">
          {STAGES.map((st, n) => (
            <button
              key={st.label}
              type="button"
              onClick={() => setStage(n)}
              aria-pressed={stage === n}
              className={cn(s.stage, "relative flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white")}
              data-active={stage === n}
            >
              <span className={cn(s.dot, "size-2 rounded-full")} />
              {st.label}
              {stage === n && <span key={stage} className={s.progress} aria-hidden />}
            </button>
          ))}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 items-end justify-center" aria-hidden>
        <div className="relative h-full max-h-[38rem] max-w-full pl-10 pt-6 xl:pl-14">
          <div className="grid aspect-[3/2] h-full max-w-full overflow-hidden rounded-3xl bg-white shadow-[0_30px_60px_-24px_rgb(5_10_40/0.6)]">
            {STAGES.map((st, n) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={st.art}
                src={`/illustrations/auth/${st.art}.svg`}
                alt=""
                decoding="async"
                className={cn(s.art, "size-full object-contain p-6")}
                data-active={stage === n}
              />
            ))}
          </div>
          <div className="absolute top-0 left-0 w-[min(46%,22rem)] rounded-2xl rounded-bl-sm bg-white p-4 text-slate-800 shadow-[0_16px_40px_-8px_rgb(10_15_50/0.45)] ring-1 ring-slate-900/5">
            <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-primary">
              <span className="grid size-5 place-items-center rounded-full bg-primary text-white">
                <Bot className="size-3" />
              </span>
              VeenBot
            </p>
            <div className="grid text-sm leading-snug">
              {STAGES.map((st, n) => (
                <p key={st.label} className={s.message} data-active={stage === n}>
                  {st.message}
                </p>
              ))}
            </div>
          </div>
        </div>
      </div>

    </section>
  );
}
