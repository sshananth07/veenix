import { describe, expect, it } from "vitest";
import { Types } from "mongoose";
import { runWithCtx, setUser } from "../common/context";
import { JobModel } from "../jobs/job.model";
import { registerJob, runDue } from "../jobs/jobs";
import { OrgModel } from "../orgs/org.model";
import { newId } from "../../test/ctx";
import { PlatformJobsController } from "./jobs.controller";

const operator = { id: newId(), email: "op@veenix.my", name: "Op", platformRole: "superadmin" as const };
const asOperator = <T>(fn: () => Promise<T>) => runWithCtx(undefined as never, async () => { setUser(operator); return fn(); });
const jobs = new PlatformJobsController();

// A stand-in job whose next run succeeds or fails as the test says.
let works = false;
registerJob("document.snapshot", async () => { if (!works) throw new Error("still broken"); });

const a = newId(), b = newId();
const failed = (orgId: Types.ObjectId, over: object = {}) =>
  JobModel.create({ orgId, type: "document.snapshot", status: "failed", attempts: 8, lastError: "boom", ...over });

describe("platform failed jobs", () => {
  it("lists failed jobs across firms, newest first, with the firm's name", async () => {
    await OrgModel.create([{ _id: a, companyName: "Alpha Reno", createdBy: operator.id }, { _id: b, companyName: "Beta Build", createdBy: operator.id }]);
    await JobModel.create([
      { orgId: a, type: "mail.send", status: "failed", attempts: 8, lastError: "SMTP down", updatedAt: new Date(Date.now() - 60_000) },
      { orgId: b, type: "einvoice.submit", status: "failed", attempts: 3, lastError: "LHDN 500", updatedAt: new Date() },
      { orgId: a, type: "mail.send", status: "pending" },
      { orgId: a, type: "mail.send", status: "done" },
    ], { timestamps: false });
    const list = await asOperator(() => jobs.failed());
    expect(list.map((j) => [j.companyName, j.type, j.attempts, j.lastError])).toEqual([
      ["Beta Build", "einvoice.submit", 3, "LHDN 500"],
      ["Alpha Reno", "mail.send", 8, "SMTP down"],
    ]);
    expect(list[0]).toMatchObject({ orgId: String(b), failedAt: expect.any(Date), id: expect.any(String) });
    await JobModel.deleteMany({});
  });

  it("a retry that works runs the job and takes it off the list", async () => {
    const j = await failed(a);
    works = true;
    await asOperator(() => jobs.retry(a, j._id));
    await runDue();
    expect(await JobModel.findById(j._id).lean()).toMatchObject({ status: "done", attempts: 9, lastError: null });
    expect((await asOperator(() => jobs.failed())).map((x) => x.id)).not.toContain(String(j._id));
  });

  it("a retry that fails runs once more and fails again with the new error", async () => {
    works = false;
    const spent = await failed(a);
    await asOperator(() => jobs.retry(a, spent._id));
    await runDue();
    expect(await JobModel.findById(spent._id).lean()).toMatchObject({ status: "failed", attempts: 9, lastError: "still broken" });

    // Gave up at once on a final error: still only one more attempt, not the type's remaining seven.
    const early = await failed(a, { attempts: 1 });
    await asOperator(() => jobs.retry(a, early._id));
    await runDue();
    expect(await JobModel.findById(early._id).lean()).toMatchObject({ status: "failed", attempts: 8 });
  });

  it("refuses another firm's job and a job that isn't failed", async () => {
    const j = await failed(a);
    await expect(asOperator(() => jobs.retry(b, j._id))).rejects.toThrow("Job not found");
    const pending = await JobModel.create({ orgId: a, type: "document.snapshot", status: "pending", runAt: new Date(Date.now() + 86_400_000) });
    await expect(asOperator(() => jobs.retry(a, pending._id))).rejects.toThrow("Only a failed job can be retried");
  });
});
