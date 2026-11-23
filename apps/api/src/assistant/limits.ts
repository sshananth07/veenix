import { Logger } from "@nestjs/common";
import { Types } from "mongoose";
import type OpenAI from "openai";
import { redis } from "../common/redis";
import { AiUsageModel } from "./models";

const log = new Logger("Spend");

export const MAX_LOOP_TURNS = 8; // model responses per message
export const MAX_TOOL_CALLS = 10; // per message
export const INBOUND_PER_MINUTE = 20; // per sender
export const MAX_OUTPUT_TOKENS = 2_000; // per response, reasoning included
export const HISTORY_EXCHANGES = 5; // earlier messages the model sees, counted in user messages
export const DAILY_SPEND_CAP_MICROS = 5_000_000; // US$5 per organisation per day
export const OVER_CAP = "Today's AI budget for this organisation is used up. Try again tomorrow.";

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

/** Counts a paid call towards today's cap and keeps a row of it. The call is already paid for, so a failed row is only logged: throwing would retry the job and pay again. */
export async function addSpend(orgId: string, micros: number, model: string, usage: object) {
  const key = spendKey(orgId);
  await redis.incrby(key, micros);
  await redis.expire(key, 2 * 86_400);
  await AiUsageModel.create([{ orgId: new Types.ObjectId(orgId), model, micros, usage }]).catch((e) => log.warn(`Usage row not saved: ${e instanceof Error ? e.message : e}`));
}

/** OpenAI won't serve the account at all (no credit left, bad key): no retry helps until someone fixes the account. A rate limit (also 429) is retried. */
export function accountRefused(e: unknown) {
  const x = e as { status?: number; code?: string | null; type?: string } | null | undefined;
  if (!x || typeof x !== "object") return false;
  return x.status === 401 || x.type === "insufficient_quota" || x.code === "insufficient_quota" || x.code === "credit_balance_exhausted";
}
// What users see then; the real reason (Veenix's own AI account) is in the job's lastError and the log.
export const UNAVAILABLE = "VeenBot is unavailable right now. Please try again later.";

export async function overSpendCap(orgId: string) {
  return Number((await redis.get(spendKey(orgId))) ?? 0) >= DAILY_SPEND_CAP_MICROS;
}
