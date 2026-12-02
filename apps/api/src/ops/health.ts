import mongoose from "mongoose";
import type { ServiceHealthDto } from "@veenix/shared";
import { redis } from "../common/redis";
import { JobModel } from "../jobs/job.model";
import { mailReady } from "../mail/mail";
import { storageReady } from "../storage/storage";
import { outageSince } from "./outage";

/** What public /health answers for: without these the app can't serve anyone. Widen once false alarms are known. */
export const REQUIRED = ["mongo", "valkey", "storage"] as const;

const TIMEOUT_MS = 2_000;
const HOUR = 3_600_000;
const CRON_STALE_HOURS = 26; // the cron is daily; a little slack before calling it down
const firstLine = (e: unknown) => (e instanceof Error ? e.message : String(e)).split("\n")[0].slice(0, 200);
const ago = (ms: number) => { const h = Math.floor(ms / HOUR); return h < 1 ? "less than an hour ago" : `${h} hour${h === 1 ? "" : "s"} ago`; };

type Check = () => Promise<{ up: boolean; detail: string }>;
const ok = (detail = "Answering") => ({ up: true, detail });

const refused = (cause: "ai" | "whatsapp", name: string): Check => async () => {
  const since = await outageSince(cause);
  return since ? { up: false, detail: `${name} refused the account since ${new Date(since).toISOString().slice(0, 16).replace("T", " ")} UTC` } : ok("No refusals");
};

// In display order. Each runs on its own, so a slow one can't hold up the rest.
const CHECKS: [string, Check][] = [
  ["mongo", async () => { await mongoose.connection.db!.admin().ping(); return ok(); }],
  ["valkey", async () => { await redis.ping(); return ok(); }],
  ["storage", async () => { await storageReady(); return ok("Bucket reachable"); }],
  ["mail", async () => { await mailReady(); return ok("Server accepts connections"); }],
  ["jobs", async () => {
    const [pending, failed] = await Promise.all([
      JobModel.countDocuments({ status: "pending" }),
      JobModel.countDocuments({ status: "failed", updatedAt: { $gt: new Date(Date.now() - 24 * HOUR) } }),
    ]);
    return ok(`${pending} pending, ${failed} failed in the last 24 hours`);
  }],
  ["cron", async () => {
    const last = await redis.get("cron:last");
    if (!last) return { up: false, detail: "Never ran" };
    const age = Date.now() - new Date(last).getTime();
    return { up: age < CRON_STALE_HOURS * HOUR, detail: `Last ran ${ago(age)}` };
  }],
  ["search", async () => {
    // Read-only: ensureSearchReady would repair, and a health check mustn't change anything.
    const [idx] = (await mongoose.connection.collection("search_entries").listSearchIndexes("search_entries").toArray()) as { status?: string; queryable?: boolean }[];
    if (!idx) return { up: false, detail: "Search index missing" };
    return { up: !!idx.queryable, detail: `Index ${(idx.status ?? "unknown").toLowerCase()}` };
  }],
  ["openai", refused("ai", "OpenAI")],
  ["whatsapp", refused("whatsapp", "WhatsApp")],
];

function withTimeout(check: Check): Promise<{ up: boolean; detail: string }> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<{ up: boolean; detail: string }>((resolve) => { timer = setTimeout(() => resolve({ up: false, detail: `No answer in ${TIMEOUT_MS / 1000}s` }), TIMEOUT_MS); });
  return Promise.race([check().catch((e) => ({ up: false, detail: firstLine(e) })), timeout]).finally(() => clearTimeout(timer));
}

/** Every service's state now. Feeds both the platform health page and public /health (AD-7). */
export async function checkServices(): Promise<ServiceHealthDto[]> {
  const results = await Promise.all(CHECKS.map(([, check]) => withTimeout(check)));
  return CHECKS.map(([service], i) => ({ service, ...results[i], required: (REQUIRED as readonly string[]).includes(service) }));
}
