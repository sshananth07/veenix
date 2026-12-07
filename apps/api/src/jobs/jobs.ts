import { Logger } from "@nestjs/common";
import type { Types } from "mongoose";
import { waitUntil } from "@vercel/functions";
import { ctx, runWithCtx, systemCtx } from "../common/context";
import { afterCommit } from "../common/tx";
import { JobModel } from "./job.model";

export type JobType = "mail.send" | "document.snapshot" | "einvoice.submit" | "einvoice.poll" | "assistant.turn" | "whatsapp.inbound" | "assistant.morning" | "assistant.reminder" | "concept.generate" | "concept.render" | "firm.export";

type JobOpts<P> = {
  lockMs?: number;
  retryDelayMs?: (attempts: number) => number;
  maxAttempts?: number;
  /** An error no retry can fix (a refused request, an account with no credit): the job gives up at once. */
  final?: (error: unknown) => boolean;
  /** Runs once, after the last attempt fails. `cause` is the error thrown. */
  onGiveUp?: (payload: P, error: string, cause: unknown) => Promise<void>;
};
type Registered = Required<Omit<JobOpts<never>, "onGiveUp" | "final">> & Pick<JobOpts<never>, "onGiveUp" | "final"> & { handler: (payload: never) => Promise<void> };

const log = new Logger("Jobs");
const handlers = new Map<JobType, Registered>();
const giveUpWatchers: ((cause: unknown) => Promise<void>)[] = [];

/** Called, in the job's organisation, whenever any job gives up: for problems that aren't one job's own (an outage). */
export function onGiveUpAny(watch: (cause: unknown) => Promise<void>) {
  giveUpWatchers.push(watch);
}

export function registerJob<P>(type: JobType, handler: (payload: P) => Promise<void>, opts: JobOpts<P> = {}) {
  handlers.set(type, {
    handler: handler as (payload: never) => Promise<void>,
    lockMs: opts.lockMs ?? 120_000,
    retryDelayMs: opts.retryDelayMs ?? ((attempts) => 2 ** attempts * 60_000),
    maxAttempts: opts.maxAttempts ?? 8,
    final: opts.final,
    onGiveUp: opts.onGiveUp as Registered["onGiveUp"],
  });
}

/** Adds a job inside the caller's transaction. It only exists if that transaction commits. Jobs in one lane run one at a time, in order. */
export async function enqueue(type: JobType, payload: object, runAt = new Date(), lane: string | null = null) {
  await JobModel.create([{ orgId: ctx().orgId, type, payload, runAt, lane }]);
  afterCommit(kick);
}

/** Runs due jobs without holding up the response. */
export function kick() {
  const work = runDue().catch((e) => log.error(e instanceof Error ? e.stack : String(e)));
  try {
    waitUntil(work);
  } catch {
    // not running on Vercel; the promise still runs
  }
}

let lastSweep = 0;
// ponytail: on the Hobby plan, cron only runs daily, so traffic drives retries. A failed job waits for the next request after its backoff. Use a per-minute Vercel Cron on Pro.
export function sweepIfIdle() {
  if (Date.now() - lastSweep < 60_000) return;
  lastSweep = Date.now();
  kick();
}

const due = (now: Date) => ({ $or: [{ status: "pending", runAt: { $lte: now } }, { status: "running", lockedUntil: { $lt: now } }] });

/** Claims the oldest due job. A lane with an older unfinished job, or a job already running, is skipped without spending attempts. */
async function claimNext(skipLanes: Set<string>) {
  for (;;) {
    const now = new Date();
    let job = await JobModel.findOne({ ...due(now), lane: { $nin: [...skipLanes] } }).sort({ runAt: 1, _id: 1 }).lean();
    if (!job) return null;
    if (job.lane) {
      // The lane's oldest pending job goes first; if it isn't due yet, the whole lane waits.
      const oldest = await JobModel.findOne({ lane: job.lane, _id: { $lt: job._id }, status: "pending" }).sort({ _id: 1 }).lean();
      if (oldest && oldest.runAt > now) {
        skipLanes.add(job.lane);
        continue;
      }
      if (oldest) job = oldest;
    }
    const lockMs = handlers.get(job.type as JobType)?.lockMs ?? 120_000;
    try {
      const claimed = await JobModel.findOneAndUpdate(
        { _id: job._id, ...due(now) },
        { $set: { status: "running", lockedUntil: new Date(now.getTime() + lockMs) }, $inc: { attempts: 1 } },
        { new: true, lean: true },
      );
      if (claimed) return claimed;
    } catch (e) {
      if ((e as { code?: number }).code !== 11000 || !job.lane) throw e;
      skipLanes.add(job.lane); // another job in this lane is running
    }
  }
}

// One runner at a time per instance: each call queues behind the one in progress, so a caller
// that awaits runDue() sees every job it kicked finished. Other instances still claim atomically.
// ponytail: one runner per instance, so a slow assistant turn delays mail on that instance; run assistant jobs on their own kick if this shows up.
let running: Promise<unknown> = Promise.resolve();

export function runDue(max = 20): Promise<number> {
  const run = running.then(() => runBatch(max));
  running = run.catch(() => undefined);
  return run;
}

async function runBatch(max: number): Promise<number> {
  let ran = 0;
  const skipLanes = new Set<string>();
  for (; ran < max; ran++) {
    const job = await claimNext(skipLanes);
    if (!job) break;
    const reg = handlers.get(job.type as JobType);
    try {
      if (!reg) throw new Error(`No handler for ${job.type}`);
      await runWithCtx(systemCtx(job.orgId), () => reg.handler(job.payload as never));
      await JobModel.updateOne({ _id: job._id }, { $set: { status: "done", doneAt: new Date(), lastError: null } });
    } catch (e) {
      const message = (e instanceof Error ? e.message : String(e)).slice(0, 2000);
      const giveUp = job.attempts >= (reg?.maxAttempts ?? 8) || !!reg?.final?.(e);
      const delay = reg ? reg.retryDelayMs(job.attempts) : 2 ** job.attempts * 60_000;
      await JobModel.updateOne({ _id: job._id }, { $set: { status: giveUp ? "failed" : "pending", runAt: new Date(Date.now() + delay), lastError: message } });
      log.warn(`${job.type} ${job._id} attempt ${job.attempts} failed: ${message}`);
      if (giveUp) {
        const after = (fn: () => Promise<void>) => runWithCtx(systemCtx(job.orgId), fn).catch((err) => log.error(err instanceof Error ? err.stack : String(err)));
        if (reg?.onGiveUp) await after(() => reg.onGiveUp!(job.payload as never, message, e));
        for (const watch of giveUpWatchers) await after(() => watch(e));
      }
    }
  }
  return ran;
}

/**
 * Runs a failed job once more, now. Its attempts are raised to one short of its type's limit (never lowered), so the
 * runner's usual give-up rule ends it after this one attempt. Returns "not_found" or "not_failed" when it can't.
 */
export async function retryFailed(id: Types.ObjectId, orgId: Types.ObjectId): Promise<"retried" | "not_found" | "not_failed"> {
  const job = await JobModel.findOne({ _id: id, orgId }).select("type status attempts").lean();
  if (!job) return "not_found";
  const max = handlers.get(job.type as JobType)?.maxAttempts ?? 8;
  const r = await JobModel.updateOne(
    { _id: id, orgId, status: "failed" },
    { $set: { status: "pending", runAt: new Date(), lockedUntil: null, attempts: Math.max(job.attempts, max - 1) } },
  );
  if (!r.modifiedCount) return "not_failed";
  kick();
  return "retried";
}
