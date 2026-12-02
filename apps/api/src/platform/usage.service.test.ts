import { afterEach, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";
import { mytStartOfMonth } from "@veenix/shared";
import { runWithCtx, setUser } from "../common/context";
import { AiUsageModel } from "../assistant/models";
import { OrgModel } from "../orgs/org.model";
import { PlatformSettingsModel } from "../ops/platform-settings.model";
import { asOrg, newId } from "../../test/ctx";
import { UsageService } from "./usage.service";

const operator = { id: newId(), email: "op@veenix.my", name: "Op", platformRole: "superadmin" as const };
const asOperator = <T>(fn: () => Promise<T>) => runWithCtx(undefined as never, async () => { setUser(operator); return fn(); });
const usage = new UsageService();
const chat = (input: number, cached: number, output: number) => ({ input_tokens: input, output_tokens: output, input_tokens_details: { cached_tokens: cached } });
const firm = async (companyName: string) => {
  const _id = newId();
  await OrgModel.create({ _id, companyName, createdBy: operator.id });
  return _id;
};
const rows = (org: Types.ObjectId, docs: object[], timestamps = true) => asOrg(org, () => AiUsageModel.create(docs, { timestamps }));

afterEach(() => vi.useRealTimers());

describe("UsageService", () => {
  it("sums this Malaysia month per firm, by day and by model, and the total is the firms' sum", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-11T04:00:00Z") }); // 11 Dec, noon in Malaysia
    const a = await firm("Alpha Reno"), b = await firm("Beta Build");
    await rows(a, [
      { model: "gpt-chat", micros: 3_000_000, usage: chat(1000, 200, 50), createdAt: new Date("2026-12-01T01:00:00Z") },
      { model: "gpt-chat", micros: 2_000_000, usage: chat(500, 0, 20), createdAt: new Date("2026-12-10T20:00:00Z") }, // 11 Dec in Malaysia
      { model: "gpt-image", micros: 1_000_000, usage: { input_tokens: 10, output_tokens: 300, input_tokens_details: { text_tokens: 10, image_tokens: 0 } }, createdAt: new Date("2026-12-11T01:00:00Z") },
      { model: "gpt-transcribe", micros: 100, usage: { type: "duration", seconds: 1 }, createdAt: new Date("2026-12-11T01:00:00Z") },
      { model: "gpt-chat", micros: 9_000_000, usage: chat(9, 9, 9), createdAt: new Date(mytStartOfMonth().getTime() - 1) }, // November
    ], false);
    await rows(b, [{ model: "gpt-chat", micros: 4_000_000, usage: chat(100, 0, 10), createdAt: new Date("2026-12-05T01:00:00Z") }], false);

    const r = await asOperator(() => usage.report());
    const alpha = r.firms.find((f) => f.orgId === String(a))!, beta = r.firms.find((f) => f.orgId === String(b))!;
    expect(r.month).toBe("2026-12");
    expect(alpha).toMatchObject({ companyName: "Alpha Reno", micros: 6_000_100, input: 1510, cached: 200, output: 370, allowanceMicros: 20_000_000, allowancePct: 30 });
    expect(alpha.byDay).toEqual([{ day: "2026-12-01", micros: 3_000_000 }, { day: "2026-12-11", micros: 3_000_100 }]);
    expect(alpha.byModel.find((m) => m.model === "gpt-chat")).toEqual({ model: "gpt-chat", micros: 5_000_000, input: 1500, cached: 200, output: 70 });
    expect(alpha.byModel.find((m) => m.model === "gpt-transcribe")).toMatchObject({ input: 0, cached: 0, output: 0 });
    expect(beta.micros).toBe(4_000_000);
    expect(r.total.micros).toBe(r.firms.reduce((s, f) => s + f.micros, 0));
    expect(r.total.input).toBe(r.firms.reduce((s, f) => s + f.input, 0));
    expect(r.firms[0].micros).toBeGreaterThanOrEqual(r.firms.at(-1)!.micros); // biggest spender first
  });

  it("projects the month from the share of it that has passed", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-10T16:00:00Z") }); // exactly 10 of 31 Malaysian days
    const r = await asOperator(() => usage.report());
    const spent = r.total.micros;
    expect(r.projectedMicros).toBe(Math.round((spent * 31) / 10));
  });

  it("sets a firm's allowance; refuses an unknown firm", async () => {
    const a = await firm("Allowance Reno");
    await asOperator(() => usage.setAllowance(a, 50_000_000));
    expect((await OrgModel.findById(a).lean())!.aiAllowanceMicros).toBe(50_000_000);
    await expect(asOperator(() => usage.setAllowance(newId(), 1))).rejects.toThrow("Firm not found");
  });

  it("stores the OpenAI budget and reports the share of it used; null clears it", async () => {
    await asOperator(() => usage.setBudget(100_000_000));
    expect((await PlatformSettingsModel.findOne({ key: "global" }).lean())!.openaiMonthlyBudgetMicros).toBe(100_000_000);
    const r = await asOperator(() => usage.report());
    expect(r.budgetMicros).toBe(100_000_000);
    expect(r.budgetPct).toBe(Math.floor((r.total.micros / 100_000_000) * 100));
    await asOperator(() => usage.setBudget(null));
    expect((await asOperator(() => usage.report())).budgetPct).toBeNull();
  });
});
