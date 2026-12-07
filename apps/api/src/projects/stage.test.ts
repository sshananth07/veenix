import { describe, expect, it } from "vitest";
import { QuotationsService } from "../quotations/quotations.service";
import { QuotationModel } from "../quotations/quotation.model";
import { OrgModel } from "../orgs/org.model";
import { ProjectsService } from "./projects.service";
import { ProjectModel } from "./project.model";
import { newProjectInput } from "@veenix/shared";
import { asOrg, newId } from "../../test/ctx";

const quotations = new QuotationsService();
const projects = new ProjectsService();
const org = newId();
const run = <T>(fn: () => Promise<T>) => asOrg(org, fn);
let seq = 0;
const bom = [{ seq: 1, workPackage: "Tiling", qty: 1, unit: "lot", unitCost: 50_000, estTotal: 50_000, performedBy: "SELF" }];
const job = async (stage = "SITE_VISIT") =>
  (await run(() => ProjectModel.create([{ code: `PRJ-2026-${++seq}`, name: "Job", clientName: "C", siteAddress: "x", stage, workItems: [{ seq: 1, name: "Kitchen" }], bomItems: [] }])))[0];
const read = (id: unknown) => run(() => ProjectModel.findById(id).lean());

async function priced(stage?: string) {
  const p = await job(stage);
  await run(() => ProjectModel.updateOne({ _id: p._id }, { $set: { bomItems: [{ ...bom[0], workItemId: p.workItems[0]._id }] } }));
  return p;
}

describe("stage moves forward on its own", () => {
  it("building the first draft moves a Site visit job to Quoting, and Undo puts it back", async () => {
    await OrgModel.create([{ _id: org, companyName: "T", createdBy: newId() }]);
    const p = await priced();
    await run(() => quotations.build(p._id, { markupPct: 40 }));
    expect((await read(p._id))!).toMatchObject({ stage: "QUOTING", stageAuto: { from: "SITE_VISIT", to: "QUOTING", cause: "the first quotation draft was built" } });
    await run(() => projects.undoAutoStage(p._id));
    expect((await read(p._id))!).toMatchObject({ stage: "SITE_VISIT", stageAuto: null });
    await expect(run(() => projects.undoAutoStage(p._id))).rejects.toThrow("nothing to undo");
  });

  it("signing moves the job to Work in progress, and never pulls a later job back", async () => {
    const p = await priced("QUOTING");
    const [q] = await run(() => QuotationModel.create([{ code: `QT-${newId()}`, revision: 2, sstBps: 800, projectId: p._id, status: "SENT", terms: [{ seq: 1, name: "All", pct: 100 }] }]));
    await run(() => quotations.accept(q._id, { signedBy: null }));
    expect((await read(p._id))!).toMatchObject({ stage: "WORK_IN_PROGRESS", stageAuto: { cause: "Rev 2 was signed" } });

    const done = await priced("COMPLETED");
    await run(() => quotations.build(done._id, { markupPct: 40 }));
    expect((await read(done._id))!.stage).toBe("COMPLETED");
  });

  it("Undo refuses once the stage has moved on since", async () => {
    const p = await priced();
    await run(() => quotations.build(p._id, { markupPct: 40 }));
    await run(() => projects.setStage(p._id, "WORK_IN_PROGRESS", null));
    await expect(run(() => projects.undoAutoStage(p._id))).rejects.toThrow("nothing to undo");
  });

  it("cancelling needs a reason on every path, records who, and Reopen goes back", async () => {
    const p = await priced("QUOTING");
    await expect(run(() => projects.setStage(p._id, "CANCELLED", null))).rejects.toThrow("Give a reason");
    const form = { ...(await read(p._id))!, stage: "CANCELLED" as const, cancelReason: null, photo: null } as never;
    await expect(run(() => projects.update(p._id, form))).rejects.toThrow("Give a reason");
    await run(() => projects.setStage(p._id, "CANCELLED", "Client moved overseas"));
    expect((await read(p._id))!).toMatchObject({ stage: "CANCELLED", cancelReason: "Client moved overseas", stageBeforeCancel: "QUOTING", cancelledAt: expect.any(Date) });
    await run(() => projects.reopen(p._id));
    expect((await read(p._id))!).toMatchObject({ stage: "QUOTING", cancelReason: null, cancelledAt: null });
    await expect(run(() => projects.reopen(p._id))).rejects.toThrow("Only a cancelled job");
  });

  it("Mark handed over completes the job and dates the retention from the defects period", async () => {
    const p = await priced("WORK_IN_PROGRESS");
    await run(() => ProjectModel.updateOne({ _id: p._id }, { $set: { milestones: [
      { seq: 1, name: "Handover & keys", trigger: "Handover", amount: 10_000, status: "NOT_YET_DUE" },
      { seq: 2, name: "Retention release", trigger: "6 months after handover (DLP)", amount: 5_000, status: "NOT_YET_DUE", retention: true },
      { seq: 3, name: "Ceiling done", amount: 5_000, status: "NOT_YET_DUE" },
    ] } }));
    await run(() => QuotationModel.create([{ code: "QT-2026-0777", revision: 1, sstBps: 800, projectId: p._id, status: "ACCEPTED", acceptedAt: new Date("2026-02-01") }]));
    await expect(run(() => projects.handover(p._id, { handoverAt: new Date(Date.now() + 2 * 86_400_000), defectsMonths: 6 }))).rejects.toThrow("can't be in the future");
    await expect(run(() => projects.handover(p._id, { handoverAt: new Date("2026-01-15"), defectsMonths: 6 }))).rejects.toThrow("can't be before the client signed");
    await run(() => projects.handover(p._id, { handoverAt: new Date("2026-03-01"), defectsMonths: 6 }));
    const after = (await read(p._id))!;
    expect(after).toMatchObject({ stage: "COMPLETED", handoverAt: new Date("2026-03-01"), defectsMonths: 6 });
    expect(after.milestones.map((m) => [m.status, m.dueDate])).toEqual([
      ["AWAITING_PAYMENT", null],
      ["NOT_YET_DUE", new Date("2026-09-01")],
      ["NOT_YET_DUE", null],
    ]);
  });
});

describe("new project without a lead", () => {
  const input = newProjectInput.parse({
    projectName: "Tan Residence", clientName: "Mr Tan", clientPhone: "+60123456789",
    addressLine1: "12 Jalan SS2/24", postcode: "47300", city: "Petaling Jaya", state: "Selangor",
  });

  it("starts at Site visit with the client and address, and no lead", async () => {
    const { projectId } = await run(() => projects.create(input));
    const p = (await read(projectId))!;
    expect(p).toMatchObject({ name: "Tan Residence", clientName: "Mr Tan", stage: "SITE_VISIT", leadId: null, city: "Petaling Jaya", assignees: [] });
    expect(p.code).toMatch(/^PRJ-\d{4}-\d{4}$/);
    expect(p.siteAddress).toContain("47300 Petaling Jaya");
  });

  it("assigns a project manager who only sees their own projects to the one they create", async () => {
    const userId = newId();
    const { projectId } = await asOrg(org, () => projects.create(input), { userId, role: "project_manager" });
    expect((await read(projectId))!.assignees).toEqual([{ userId, role: "project_manager" }]);
  });

  it("refuses a project without the site address", () => {
    expect(newProjectInput.safeParse({ ...input, city: "" }).success).toBe(false);
  });
});
