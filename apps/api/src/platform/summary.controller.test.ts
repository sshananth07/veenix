import { describe, expect, it, vi } from "vitest";
import { runWithCtx, setUser } from "../common/context";
import { JobModel } from "../jobs/job.model";
import { PlatformSettingsModel } from "../ops/platform-settings.model";
import { OrgModel } from "../orgs/org.model";
import { TicketModel } from "../tickets/ticket.model";
import { newId } from "../../test/ctx";
import { asPlatform } from "./platform-ctx";
import { PlatformSummaryController } from "./summary.controller";
import { UsageService } from "./usage.service";

const services = vi.hoisted(() => ({ list: [] as { service: string; up: boolean; required: boolean; detail: string }[] }));
vi.mock("../ops/health", () => ({ checkServices: async () => services.list }));

const operator = { id: newId(), email: "op@veenix.my", name: "Op", platformRole: "superadmin" as const };
const asOperator = <T>(fn: () => Promise<T>) => runWithCtx(undefined as never, async () => { setUser(operator); return fn(); });
const summary = new PlatformSummaryController(new UsageService());
const svc = (service: string, up: boolean, required: boolean) => ({ service, up, required, detail: "" });

describe("platform summary", () => {
  it("counts firms, open tickets across firms, failed jobs and down services", async () => {
    const a = newId(), b = newId();
    await OrgModel.create([{ _id: a, companyName: "Alpha Reno", createdBy: operator.id }, { _id: b, companyName: "Beta Build", createdBy: operator.id }]);
    const ticket = (status: string, n: string) => ({ number: n, raisedBy: operator.id, source: "app", status });
    await asOperator(() => asPlatform(a, () => TicketModel.create([ticket("open", "TKT-0001"), ticket("waiting", "TKT-0002")])));
    await asOperator(() => asPlatform(b, () => TicketModel.create([ticket("open", "TKT-0001"), ticket("resolved", "TKT-0002")])));
    await JobModel.create([
      { orgId: a, type: "mail.send", status: "failed" },
      { orgId: b, type: "mail.send", status: "failed" },
      { orgId: a, type: "mail.send", status: "pending" },
    ]);
    services.list = [svc("mongo", true, true), svc("storage", false, true), svc("mail", false, false), svc("cron", true, false)];

    expect(await asOperator(() => summary.summary())).toEqual({
      firms: 2, openTickets: 2, failedJobs: 2, budgetPct: null, projectedPct: null,
      servicesDown: { required: 1, optional: 1 },
    });
  });

  it("gives budget percentages once a budget is set", async () => {
    await PlatformSettingsModel.updateOne({ key: "global" }, { $set: { openaiMonthlyBudgetMicros: 100_000_000 } }, { upsert: true });
    expect(await asOperator(() => summary.summary())).toMatchObject({ budgetPct: 0, projectedPct: 0 });
  });
});
