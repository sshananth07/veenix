import { Injectable } from "@nestjs/common";
import type { Types } from "mongoose";
import { MY_TZ, mytMonth, mytStartOfMonth, type PlatformUsageDto, type UsageTotals } from "@veenix/shared";
import { AiUsageModel } from "../assistant/models";
import { notFound } from "../common/errors";
import { platformSettings, PlatformSettingsModel } from "../ops/platform-settings.model";
import { OrgModel } from "../orgs/org.model";
import { asPlatform } from "./platform-ctx";

type Row = UsageTotals & { _id: { day: string; model: string } };
const DEFAULT_ALLOWANCE = 20_000_000;
const zero = (): UsageTotals => ({ micros: 0, input: 0, cached: 0, output: 0 });
const add = (into: UsageTotals, r: UsageTotals) => {
  into.micros += r.micros; into.input += r.input; into.cached += r.cached; into.output += r.output;
  return into;
};
export const pct = (part: number, whole: number) => Math.floor((part / Math.max(whole, 1)) * 100);

/** AI spend as Veenix's own price table estimates it, read from ai_usage one firm at a time (AD-2, AD-6). */
@Injectable()
export class UsageService {
  // ponytail: one aggregate per firm, fine up to ~50 firms.
  async report(): Promise<PlatformUsageDto> {
    const start = mytStartOfMonth(), now = new Date();
    const [orgs, settings] = await Promise.all([OrgModel.find().select("companyName aiAllowanceMicros").lean(), platformSettings()]);
    const firms = await Promise.all(orgs.map(async (o) => {
      const rows = await asPlatform(o._id, () => AiUsageModel.aggregate<Row>([
        { $match: { createdAt: { $gte: start } } },
        {
          $group: {
            _id: { day: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: MY_TZ } }, model: "$model" },
            micros: { $sum: "$micros" },
            // Token fields as OpenAI reports them; duration-billed audio has none and counts 0.
            input: { $sum: { $ifNull: ["$usage.input_tokens", 0] } },
            cached: { $sum: { $ifNull: ["$usage.input_tokens_details.cached_tokens", 0] } },
            output: { $sum: { $ifNull: ["$usage.output_tokens", 0] } },
          },
        },
      ]));
      const days = new Map<string, number>(), models = new Map<string, UsageTotals>();
      for (const r of rows) {
        days.set(r._id.day, (days.get(r._id.day) ?? 0) + r.micros);
        models.set(r._id.model, add(models.get(r._id.model) ?? zero(), r));
      }
      const totals = rows.reduce(add, zero());
      const allowanceMicros = o.aiAllowanceMicros ?? DEFAULT_ALLOWANCE;
      return {
        ...totals, orgId: String(o._id), companyName: o.companyName, allowanceMicros, allowancePct: pct(totals.micros, allowanceMicros),
        byDay: [...days].sort(([a], [b]) => a.localeCompare(b)).map(([day, micros]) => ({ day, micros })),
        byModel: [...models].map(([model, t]) => ({ model, ...t })).sort((a, b) => b.micros - a.micros),
      };
    }));
    firms.sort((a, b) => b.micros - a.micros);
    const total = firms.reduce(add, zero());
    // The month's length in Malaysian days, so a projection on the 10th of December is spend × 31 ÷ 10.
    const next = mytStartOfMonth(new Date(start.getTime() + 32 * 86_400_000));
    const elapsed = Math.max(now.getTime() - start.getTime(), 1);
    const budgetMicros = settings?.openaiMonthlyBudgetMicros ?? null;
    return {
      month: mytMonth(), total: { micros: total.micros, input: total.input, cached: total.cached, output: total.output },
      projectedMicros: Math.round((total.micros * (next.getTime() - start.getTime())) / elapsed),
      budgetMicros, budgetPct: budgetMicros ? pct(total.micros, budgetMicros) : null, firms,
    };
  }

  /** Takes effect at the firm's next paid call: the spend check reads it fresh. */
  async setAllowance(orgId: Types.ObjectId, allowanceMicros: number) {
    const r = await OrgModel.updateOne({ _id: orgId }, { $set: { aiAllowanceMicros: allowanceMicros } });
    if (!r.matchedCount) throw notFound("Firm");
  }

  async setBudget(openaiMonthlyBudgetMicros: number | null) {
    await PlatformSettingsModel.updateOne({ key: "global" }, { $set: { openaiMonthlyBudgetMicros } }, { upsert: true });
  }
}
