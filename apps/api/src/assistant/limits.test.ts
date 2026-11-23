import { describe, expect, it, vi } from "vitest";
import { redis } from "../common/redis";
import { asOrg, newId } from "../../test/ctx";
import { accountRefused, addSpend, spendKey, sttCostMicros } from "./limits";
import { AiUsageModel } from "./models";

// The shapes OpenAI's SDK throws (APIError carries status, type and code).
const apiError = (status: number, type: string | undefined, code: string | null) => Object.assign(new Error(`${status} error`), { status, type, code });

describe("accountRefused", () => {
  it("is true when OpenAI won't serve the account: no credit, no quota, bad key", () => {
    expect(accountRefused(apiError(429, "insufficient_quota", "credit_balance_exhausted"))).toBe(true);
    expect(accountRefused(apiError(429, "insufficient_quota", "insufficient_quota"))).toBe(true);
    expect(accountRefused(apiError(401, "invalid_request_error", "invalid_api_key"))).toBe(true);
  });

  it("is false for errors a retry can fix: rate limits, server errors, timeouts", () => {
    expect(accountRefused(apiError(429, "requests", "rate_limit_exceeded"))).toBe(false);
    expect(accountRefused(apiError(500, "server_error", null))).toBe(false);
    expect(accountRefused(apiError(503, undefined, null))).toBe(false);
    expect(accountRefused(new Error("Request timed out."))).toBe(false);
    expect(accountRefused(null)).toBe(false);
    expect(accountRefused(undefined)).toBe(false);
    expect(accountRefused("boom")).toBe(false);
  });
});

describe("sttCostMicros", () => {
  // US$ per 1M tokens: 6 audio in, 2.50 text in (the prompt), 10 out; or US$0.006 a minute when billed by duration.
  it("prices audio, prompt and transcript tokens", () => {
    expect(sttCostMicros({ type: "tokens", input_tokens: 1100, output_tokens: 50, total_tokens: 1150, input_token_details: { audio_tokens: 1000, text_tokens: 100 } })).toBe(1000 * 6 + 100 * 2.5 + 50 * 10);
  });

  it("counts every input token as audio when the split is missing, so the estimate errs high", () => {
    expect(sttCostMicros({ type: "tokens", input_tokens: 1000, output_tokens: 50, total_tokens: 1050 })).toBe(1000 * 6 + 50 * 10);
  });

  it("prices a duration by the second, rounding up", () => {
    expect(sttCostMicros({ type: "duration", seconds: 12.5 })).toBe(1250);
    expect(sttCostMicros({ type: "duration", seconds: 0.001 })).toBe(1);
  });
});

describe("addSpend", () => {
  const usage = { input_tokens: 100, output_tokens: 10 };

  it("adds to today's spend and keeps a usage row with the model and tokens", async () => {
    const org = newId();
    await asOrg(org, () => addSpend(String(org), 1234, "gpt-test", usage));
    expect(Number(await redis.get(spendKey(String(org))))).toBe(1234);
    const rows = await asOrg(org, () => AiUsageModel.find().lean());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ orgId: org, model: "gpt-test", micros: 1234, usage });
    expect(rows[0].createdAt).toBeInstanceOf(Date);
  });

  it("a usage row that can't be saved doesn't fail the call, which was already paid for", async () => {
    const org = newId();
    const create = vi.spyOn(AiUsageModel, "create").mockRejectedValueOnce(new Error("mongo down"));
    await expect(asOrg(org, () => addSpend(String(org), 50, "gpt-test", usage))).resolves.toBeUndefined();
    expect(Number(await redis.get(spendKey(String(org))))).toBe(50); // the daily cap still counts it
    create.mockRestore();
  });
});
