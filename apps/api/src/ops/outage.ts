import { Logger } from "@nestjs/common";
import type { AssistantOutageDto } from "@veenix/shared";
import { ctx } from "../common/context";
import { env } from "../config/env";
import { redis } from "../common/redis";
import { onGiveUpAny } from "../jobs/jobs";
import { changed } from "../live/live";
import { queueMail } from "../mail/mail";
import { accountRefused } from "../assistant/limits";
import { whatsappRefused } from "../whatsapp/client";
import { OrgModel } from "../orgs/org.model";

type Cause = AssistantOutageDto["cause"];

const log = new Logger("Outage");
const DAY_S = 86_400;
const CAUSES: Cause[] = ["whatsapp", "ai"];

// What every member sees in the VeenBot panel, and what whoever runs the install is told to fix.
const BANNER: Record<Cause, string> = {
  whatsapp: "VeenBot can't send WhatsApp replies right now. Messages you send there may go unanswered, so use VeenBot here until it's fixed.",
  ai: "VeenBot is unavailable right now, in Veenix and on WhatsApp.",
};
const OPS: Record<Cause, { subject: string; text: string }> = {
  whatsapp: {
    subject: "VeenBot can't send WhatsApp replies",
    text: "Meta rejected Veenix's WhatsApp access token or permissions, so VeenBot's WhatsApp replies, reminders and summaries aren't being delivered. Update WHATSAPP_ACCESS_TOKEN (a permanent system-user token) and check the app's WhatsApp permissions in Meta's App Dashboard.",
  },
  ai: {
    subject: "VeenBot is unavailable",
    text: "OpenAI refused Veenix's account (no credit left, a rejected key, or no key set), so VeenBot can't reply in Veenix or on WhatsApp. Add credit at platform.openai.com/settings/organization/billing, or check OPENAI_API_KEY.",
  },
};

const keyFor = (orgId: unknown, cause: Cause) => `outage:${orgId}:${cause}`;
const key = (cause: Cause) => keyFor(ctx().orgId, cause);

/** The outage a failure shows, or null for a failure a retry can fix. */
export function outageCause(e: unknown): Cause | null {
  if (whatsappRefused(e)) return "whatsapp";
  if (accountRefused(e)) return "ai";
  return null;
}

/**
 * Shows the banner to this organisation. The WhatsApp token and the OpenAI account are the install's, not the
 * organisation's, so the fix goes to OPS_ALERT_EMAIL: at most once a day per cause, however many organisations hit it.
 */
export async function reportOutage(cause: Cause) {
  const fresh = await redis.set(key(cause), new Date().toISOString(), "EX", DAY_S, "NX");
  if (!fresh) return;
  changed({ kind: "org" });
  if (!(await redis.set(`outage-mailed:${cause}`, "1", "EX", DAY_S, "NX"))) return;
  const to = env.OPS_ALERT_EMAIL.split(",").map((s) => s.trim()).filter(Boolean);
  if (!to.length) return log.error(`${OPS[cause].subject}. Set OPS_ALERT_EMAIL to be emailed about this. ${OPS[cause].text}`);
  for (const address of to) await queueMail({ to: address, ...OPS[cause] });
}

/** A call of this kind just worked, so the banner goes. Never throws: it runs after every successful call. */
export async function clearOutage(cause: Cause) {
  try {
    if (await redis.del(key(cause))) changed({ kind: "org" });
  } catch (e) {
    log.warn(`Couldn't clear the ${cause} outage: ${e instanceof Error ? e.message : e}`);
  }
}

export async function activeOutages(): Promise<AssistantOutageDto[]> {
  const since = await redis.mget(...CAUSES.map(key));
  return CAUSES.flatMap((cause, i) => (since[i] ? [{ cause, since: since[i]!, text: BANNER[cause] }] : []));
}

/**
 * When any firm first saw this outage, or null. The WhatsApp token and OpenAI account are Veenix's own, so one firm's
 * refusal means every firm's: the platform health page reads it across firms.
 */
export async function outageSince(cause: Cause): Promise<string | null> {
  const orgs = await OrgModel.find().select("_id").lean();
  if (!orgs.length) return null;
  const since = (await redis.mget(...orgs.map((o) => keyFor(o._id, cause)))).filter((s): s is string => !!s);
  return since.sort()[0] ?? null;
}

onGiveUpAny(async (e) => {
  const cause = outageCause(e);
  if (cause) await reportOutage(cause);
});
