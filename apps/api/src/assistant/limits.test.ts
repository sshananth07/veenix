import { describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";
import { mytMonth, mytStartOfMonth } from "@veenix/shared";
import { redis } from "../common/redis";
import { env } from "../config/env";
import { JobModel } from "../jobs/job.model";
import { MembershipModel } from "../orgs/membership.model";
import { OrgModel } from "../orgs/org.model";
import { PlatformSettingsModel } from "../ops/platform-settings.model";
import { UserModel } from "../users/user.model";
import { asOrg, newId } from "../../test/ctx";
import { accountRefused, addSpend, DAILY_SPEND_CAP_MICROS, LIMIT_MESSAGE, monthKey, monthUsagePct, OVER_ALLOWANCE, OVER_CAP, spendKey, spendLimit, sttCostMicros } from "./limits";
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

describe("monthly allowance", () => {
  const usage = { input_tokens: 1, output_tokens: 1 };
  const firm = async (over: object = {}) => {
    const org = newId();
    await OrgModel.create({ _id: org, companyName: "Seri Reka", createdBy: newId(), ...over });
    return org;
  };
  const ownerMails = (org: Types.ObjectId) => JobModel.find({ orgId: org, type: "mail.send", "payload.subject": /80%/ }).lean();

  it("a new firm gets US$20 a month", async () => {
    expect((await OrgModel.findById(await firm()).lean())!.aiAllowanceMicros).toBe(20_000_000);
  });

  it("counts spend in the Malaysia-time month, with an expiry", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T16:30:00Z") }); // 1 Dec, 00:30 in Malaysia
    try {
      const org = await firm();
      await asOrg(org, () => addSpend(String(org), 700, "gpt-test", usage));
      expect(monthKey(String(org))).toBe(`llm:spend:${org}:m:2026-12`);
      expect(Number(await redis.get(monthKey(String(org))))).toBe(700);
      const ttl = await redis.ttl(monthKey(String(org)));
      expect(ttl).toBeGreaterThan(35 * 86_400);
      expect(ttl).toBeLessThanOrEqual(40 * 86_400);
    } finally { vi.useRealTimers(); }
  });

  it("stops at the allowance with its own message, starts again when raised, and keeps the daily cap", async () => {
    const org = await firm({ aiAllowanceMicros: 1_000 });
    await asOrg(org, () => addSpend(String(org), 999, "gpt-test", usage));
    expect(await asOrg(org, () => spendLimit(String(org)))).toBeNull();
    await asOrg(org, () => addSpend(String(org), 1, "gpt-test", usage));
    expect(await asOrg(org, () => spendLimit(String(org)))).toBe("month");
    expect(LIMIT_MESSAGE.month).toBe(OVER_ALLOWANCE);
    expect(OVER_ALLOWANCE).not.toBe(OVER_CAP);
    await OrgModel.updateOne({ _id: org }, { $set: { aiAllowanceMicros: 5_000 } });
    expect(await asOrg(org, () => spendLimit(String(org)))).toBeNull();
    await redis.set(spendKey(String(org)), DAILY_SPEND_CAP_MICROS);
    expect(await asOrg(org, () => spendLimit(String(org)))).toBe("day");
  });

  it("emails the firm's owners once at 80%, and nobody else", async () => {
    const org = await firm({ aiAllowanceMicros: 1_000 });
    const owner = newId(), owner2 = newId(), staff = newId(), gone = newId();
    await UserModel.create([
      { _id: owner, authSubject: "o1", email: "boss@firm.my", name: "Boss" }, { _id: owner2, authSubject: "o2", email: "boss2@firm.my", name: "Boss 2" },
      { _id: staff, authSubject: "s1", email: "staff@firm.my", name: "Staff" }, { _id: gone, authSubject: "g1", email: "gone@firm.my", name: "Gone" },
    ]);
    await MembershipModel.create([
      { orgId: org, userId: owner, role: "owner" }, { orgId: org, userId: owner2, role: "owner" },
      { orgId: org, userId: staff, role: "site_staff" }, { orgId: org, userId: gone, role: "owner", status: "removed" },
    ]);
    await asOrg(org, () => addSpend(String(org), 790, "gpt-test", usage));
    expect(await ownerMails(org)).toHaveLength(0);
    await asOrg(org, () => addSpend(String(org), 20, "gpt-test", usage));
    await asOrg(org, () => addSpend(String(org), 100, "gpt-test", usage));
    const mails = await ownerMails(org);
    expect(mails.map((m) => (m.payload as { to: string }).to).sort()).toEqual(["boss2@firm.my", "boss@firm.my"]);
    const text = (mails[0].payload as { text: string }).text;
    expect(text).toContain("used 81% of this month's VeenBot allowance");
    expect(text).not.toMatch(/US\$|\bRM\s?\d|token/i); // firms see a share, never money
  });

  it("the meter is this Malaysia month's usage rows as a whole percent of the allowance", async () => {
    const org = await firm(), other = newId();
    await asOrg(org, () => AiUsageModel.create([{ model: "m", micros: 10_000_000, usage }]));
    await asOrg(org, () => AiUsageModel.create([{ model: "m", micros: 5_000_000, usage, createdAt: new Date(mytStartOfMonth().getTime() - 60_000) }], { timestamps: false }));
    await asOrg(other, () => AiUsageModel.create([{ model: "m", micros: 9_000_000, usage }]));
    expect(await asOrg(org, () => monthUsagePct())).toBe(50);
    const small = await firm();
    await asOrg(small, () => AiUsageModel.create([{ model: "m", micros: 999_999, usage }]));
    expect(await asOrg(small, () => monthUsagePct())).toBe(4);
  });
});

describe("OpenAI budget warning", () => {
  const usage = { input_tokens: 1, output_tokens: 1 };
  const opsMails = () => JobModel.find({ type: "mail.send", "payload.subject": /OpenAI budget/ }).lean();

  it("tells ops once a month when tracked spend reaches 80% of the budget, and not without a budget", async () => {
    env.OPS_ALERT_EMAIL = "ops@veenix.my";
    await redis.del(`openai:spend:${mytMonth()}`, `openai:warned:${mytMonth()}`);
    const org = newId();
    await OrgModel.create({ _id: org, companyName: "Budget Reno", createdBy: newId() });
    await PlatformSettingsModel.deleteMany({});
    await asOrg(org, () => addSpend(String(org), 90_000_000, "gpt-test", usage));
    expect(await opsMails()).toHaveLength(0); // no budget set

    await redis.del(`openai:spend:${mytMonth()}`);
    await PlatformSettingsModel.create({ key: "global", openaiMonthlyBudgetMicros: 100_000_000 });
    await asOrg(org, () => addSpend(String(org), 79_000_000, "gpt-test", usage));
    expect(await opsMails()).toHaveLength(0);
    await asOrg(org, () => addSpend(String(org), 1_000_000, "gpt-test", usage));
    await asOrg(org, () => addSpend(String(org), 5_000_000, "gpt-test", usage));
    const mails = await opsMails();
    expect(mails).toHaveLength(1);
    expect((mails[0].payload as { text: string }).text).toContain("80%");
  });
});
