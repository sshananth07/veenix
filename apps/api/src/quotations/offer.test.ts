import { describe, expect, it } from "vitest";
import { QuotationsService } from "./quotations.service";
import { QuotationModel } from "./quotation.model";
import { OrgModel } from "../orgs/org.model";
import { ProjectModel } from "../projects/project.model";
import { asOrg, newId } from "../../test/ctx";

const quotations = new QuotationsService();
const org = newId();
const run = <T>(fn: () => Promise<T>) => asOrg(org, fn);

describe("quotation discount and validity", () => {
  it("takes the discount off before SST, all the way to the signed contract value", async () => {
    await OrgModel.create([{ _id: org, companyName: "T", createdBy: newId() }]);
    const [p] = await run(() => ProjectModel.create([{ code: "PRJ-2026-0001", name: "Job", clientName: "C", siteAddress: "x" }]));
    const [q] = await run(() => QuotationModel.create([{
      code: "QT-2026-0001", revision: 1, projectId: p._id, status: "DRAFT", sstBps: 800,
      lineItems: [{ workPackage: "Tiling", bomCost: 700_000, markupPct: 40, clientPrice: 1_000_000 }],
      terms: [{ seq: 1, name: "All", pct: 100 }],
    }]));
    await expect(run(() => quotations.setOffer(q._id, { discount: 1_000_001, validUntil: null }))).rejects.toThrow("more than the quotation's subtotal");
    await run(() => quotations.setOffer(q._id, { discount: 200_000, validUntil: new Date("2026-12-31") }));
    await run(() => QuotationModel.updateOne({ _id: q._id }, { status: "SENT" }));
    await run(() => quotations.accept(q._id, { signedBy: null }));
    const after = (await run(() => ProjectModel.findById(p._id).lean()))!;
    expect([after.contractValue, after.milestones[0].amount]).toEqual([864_000, 864_000]);
    await expect(run(() => quotations.setOffer(q._id, { discount: 0, validUntil: null }))).rejects.toThrow("Only a draft");
  });
});
