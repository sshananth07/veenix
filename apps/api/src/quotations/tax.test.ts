import { describe, expect, it } from "vitest";
import { QuotationsService } from "./quotations.service";
import { QuotationModel } from "./quotation.model";
import { createDraft } from "./draft";
import { SettingsService } from "../orgs/settings.service";
import { OrgModel } from "../orgs/org.model";
import { ProjectModel, loadProject } from "../projects/project.model";
import { asOrg, newId } from "../../test/ctx";

const quotations = new QuotationsService();
const org = newId();
const run = <T>(fn: () => Promise<T>) => asOrg(org, fn);
let seq = 0;
const project = async () => (await run(() => ProjectModel.create([{ code: `PRJ-2026-${++seq}`, name: "Job", clientName: "C", siteAddress: "x" }])))[0];
const quote = (projectId: unknown, status: string, revision: number, sstBps = 800) =>
  run(() => QuotationModel.create([{ code: `QT-${newId()}`, revision, projectId, status, sstBps }]));
const rateOf = async (projectId: unknown, status: string) => (await run(() => QuotationModel.findOne({ projectId, status }).lean()))!.sstBps;

describe("job tax setting", () => {
  it("reprices the open draft only; sent versions keep their rate; null follows the firm", async () => {
    await OrgModel.create([{ _id: org, companyName: "T", createdBy: newId(), sstBps: 800 }]);
    const p = await project();
    await quote(p._id, "SENT", 1);
    await quote(p._id, "DRAFT", 2);
    await run(() => quotations.setTax(p._id, { sstBps: 600 }));
    expect([await rateOf(p._id, "SENT"), await rateOf(p._id, "DRAFT")]).toEqual([800, 600]);
    await run(() => quotations.setTax(p._id, { sstBps: null }));
    expect(await rateOf(p._id, "DRAFT")).toBe(800);
  });

  it("prices a new draft at the job's rate", async () => {
    const p = await project();
    await run(() => quotations.setTax(p._id, { sstBps: 600 }));
    const draft = await run(async () => createDraft(await loadProject(p._id), null, 40));
    expect(draft.sstBps).toBe(600);
  });

  it("a firm rate change reprices drafts on jobs that follow it, not on jobs with their own", async () => {
    const follows = await project();
    const fixed = await project();
    await run(() => quotations.setTax(fixed._id, { sstBps: 800 }));
    await quote(follows._id, "DRAFT", 1);
    await quote(fixed._id, "DRAFT", 1);
    await quote(follows._id, "SENT", 2);
    await run(() => new SettingsService().tax({ sstBps: 600 }));
    expect([await rateOf(follows._id, "DRAFT"), await rateOf(fixed._id, "DRAFT"), await rateOf(follows._id, "SENT")]).toEqual([600, 800, 800]);
  });

  it("refuses once a quotation is signed", async () => {
    const p = await project();
    await quote(p._id, "ACCEPTED", 1);
    await expect(run(() => quotations.setTax(p._id, { sstBps: 600 }))).rejects.toThrow("signed");
  });
});
