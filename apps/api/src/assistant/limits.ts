import { Logger } from "@nestjs/common";
import { Types } from "mongoose";
import type OpenAI from "openai";
import { mytMonth, mytStartOfMonth, noticeEmail } from "@veenix/shared";
import { ctx } from "../common/context";
import { redis } from "../common/redis";
import { env } from "../config/env";
import { mailOps, queueMail } from "../mail/mail";
import { platformSettings } from "../ops/platform-settings.model";
import { MembershipModel } from "../orgs/membership.model";
import { OrgModel } from "../orgs/org.model";
import { UserModel } from "../users/user.model";
import { AiUsageModel } from "./models";

const log = new Logger("Spend");

export const MAX_LOOP_TURNS = 8; // model responses per message
export const MAX_TOOL_CALLS = 10; // per message
export const INBOUND_PER_MINUTE = 20; // per sender
export const MAX_OUTPUT_TOKENS = 2_000; // per response, reasoning included
export const HISTORY_EXCHANGES = 5; // earlier messages the model sees, counted in user messages
export const DAILY_SPEND_CAP_MICROS = 5_000_000; // US$5 per organisation per day
export const OVER_CAP = "Today's AI budget for this organisation is used up. Try again tomorrow.";
export const OVER_ALLOWANCE = "This month's VeenBot allowance for your organisation is used up. It starts again on the 1st, or ask the Veenix team to raise it.";
export const LIMIT_MESSAGE = { day: OVER_CAP, month: OVER_ALLOWANCE } as const;
const WARN_AT = 0.8;
const MONTH_KEY_TTL = 40 * 86_400;

// ponytail: priced for gpt-6.1-sol (US$ per 1M tokens: 2 in, 0.10 cached, 2.50 cache write, 10 out). Update with OPENAI_MODEL.
export function costMicros(u: OpenAI.Responses.ResponseUsage): number {
  const cached = u.input_tokens_details?.cached_tokens ?? 0;
  const written = u.input_tokens_details?.cache_write_tokens ?? 0;
  return Math.ceil((u.input_tokens - cached - written) * 2 + cached * 0.1 + written * 2.5 + u.output_tokens * 10);
}

// ponytail: priced for gpt-image-2 from third-party listings (US$ per 1M tokens: 5 text in, 8 image in, 30 out). ⚠ Verify on OpenAI's pricing page; update with IMAGE_MODEL.
export function imageCostMicros(u: OpenAI.ImagesResponse.Usage): number {
  return Math.ceil(u.input_tokens_details.text_tokens * 5 + u.input_tokens_details.image_tokens * 8 + u.output_tokens * 30);
}

// ponytail: priced for gpt-transcribe at gpt-4o-transcribe's rates (US$ per 1M tokens: 6 audio in, 2.50 text in, 10 out; US$0.006 a minute
// when billed by duration). ⚠ Verify on OpenAI's pricing page; update with STT_MODEL. Missing token splits count as audio, so it errs high.
export function sttCostMicros(u: OpenAI.Audio.Transcription.Tokens | OpenAI.Audio.Transcription.Duration): number {
  if (u.type === "duration") return Math.ceil(u.seconds * 100);
  const text = u.input_token_details?.text_tokens ?? 0;
  const audio = u.input_token_details?.audio_tokens ?? u.input_tokens - text;
  return Math.ceil(audio * 6 + text * 2.5 + u.output_tokens * 10);
}

export const spendKey =(orgId: string) => `llm:spend:${orgId}:${new Date().toISOString().slice(0, 10)}`;
/** The Malaysia-time month's spend, for enforcing the allowance. Shown figures come from ai_usage rows instead. */
export const monthKey = (orgId: string) => `llm:spend:${orgId}:m:${mytMonth()}`;

const allowanceOf = async (orgId: string) => (await OrgModel.findById(orgId).select("aiAllowanceMicros").lean())?.aiAllowanceMicros ?? 20_000_000;

/**
 * Counts a paid call towards today's cap and the month's allowance, and keeps a row of it. The call is already paid for,
 * so a failed row or warning mail is only logged: throwing would retry the job and pay again.
 */
export async function addSpend(orgId: string, micros: number, model: string, usage: object) {
  const key = spendKey(orgId), month = monthKey(orgId);
  await redis.incrby(key, micros);
  await redis.expire(key, 2 * 86_400);
  const total = await redis.incrby(month, micros);
  await redis.expire(month, MONTH_KEY_TTL);
  await AiUsageModel.create([{ orgId: new Types.ObjectId(orgId), model, micros, usage }]).catch((e) => log.warn(`Usage row not saved: ${e instanceof Error ? e.message : e}`));
  await warnOwners(orgId, total).catch((e) => log.warn(`Allowance warning not sent: ${e instanceof Error ? e.message : e}`));
  await warnBudget(micros).catch((e) => log.warn(`Budget warning not sent: ${e instanceof Error ? e.message : e}`));
}

/**
 * Once a month, at 80% of the OpenAI budget the operator set, tells ops. OpenAI has no API for the account's balance,
 * so this compares Veenix's own estimates across every firm.
 */
async function warnBudget(micros: number) {
  const month = mytMonth(), key = `openai:spend:${month}`;
  const total = await redis.incrby(key, micros);
  await redis.expire(key, MONTH_KEY_TTL);
  const budget = (await platformSettings())?.openaiMonthlyBudgetMicros;
  if (!budget || total < budget * WARN_AT) return;
  if (!(await redis.set(`openai:warned:${month}`, "1", "EX", MONTH_KEY_TTL, "NX"))) return;
  const usd = (n: number) => `US$${(n / 1e6).toFixed(2)}`;
  const pct = Math.floor((total / budget) * 100);
  await mailOps(
    `OpenAI budget ${pct}% used this month`,
    `Estimated AI spend this month is ${usd(total)}, ${pct}% of the ${usd(budget)} budget. Top up the OpenAI account before it runs out.\n\nSee usage: ${env.WEB_ORIGIN}/platform/usage`,
  );
}

/** Once a month, at 80%, tells the firm's owners. The NX key makes it once, whichever call crosses the line. */
async function warnOwners(orgId: string, total: number) {
  const allowance = await allowanceOf(orgId);
  if (total < allowance * WARN_AT) return;
  if (!(await redis.set(`llm:warned:${orgId}:${mytMonth()}`, "1", "EX", MONTH_KEY_TTL, "NX"))) return;
  const owners = await MembershipModel.find({ orgId: ctx().orgId, role: "owner", status: "active" }).select("userId").lean();
  const users = await UserModel.find({ _id: { $in: owners.map((o) => o.userId) } }).select("email").lean();
  const pct = Math.floor((total / Math.max(allowance, 1)) * 100);
  for (const u of users) {
    await queueMail({
      to: u.email,
      ...noticeEmail({
        subject: "VeenBot has used 80% of this month's allowance",
        title: `VeenBot is at ${pct}% of this month's allowance`,
        body: `Your organisation has used ${pct}% of this month's VeenBot allowance. At 100%, VeenBot stops until the 1st of next month, or until the Veenix team raises it.`,
        button: { href: `${env.WEB_ORIGIN}/settings#ai-usage`, label: "See usage in Settings" },
      }),
    });
  }
}

/** OpenAI won't serve the account at all (no credit left, bad key): no retry helps until someone fixes the account. A rate limit (also 429) is retried. */
export function accountRefused(e: unknown) {
  const x = e as { status?: number; code?: string | null; type?: string } | null | undefined;
  if (!x || typeof x !== "object") return false;
  return x.status === 401 || x.type === "insufficient_quota" || x.code === "insufficient_quota" || x.code === "credit_balance_exhausted";
}
// What users see then; the real reason (Veenix's own AI account) is in the job's lastError and the log.
export const UNAVAILABLE = "VeenBot is unavailable right now. Please try again later.";

/** Checked before every paid call. The month comes first: it lasts longer, so its message is the useful one. */
export async function spendLimit(orgId: string): Promise<keyof typeof LIMIT_MESSAGE | null> {
  const [day, month, allowance] = await Promise.all([redis.get(spendKey(orgId)), redis.get(monthKey(orgId)), allowanceOf(orgId)]);
  if (Number(month ?? 0) >= allowance) return "month";
  if (Number(day ?? 0) >= DAILY_SPEND_CAP_MICROS) return "day";
  return null;
}

/** This Malaysia month's AI use as a whole percent of the firm's allowance, from the usage rows (AD-6). */
export async function monthUsagePct(): Promise<number> {
  const orgId = ctx().orgId;
  const [[row], allowance] = await Promise.all([
    AiUsageModel.aggregate<{ micros: number }>([{ $match: { createdAt: { $gte: mytStartOfMonth() } } }, { $group: { _id: null, micros: { $sum: "$micros" } } }]),
    allowanceOf(String(orgId)),
  ]);
  return Math.floor(((row?.micros ?? 0) / Math.max(allowance, 1)) * 100);
}
