import { describe, expect, it } from "vitest";
import { Types } from "mongoose";
import { AssistantConversationModel } from "./models";
import { refsFromCall, touch, workingSetText } from "./working-set";
import { LeadModel } from "../leads/lead.model";
import { ProjectModel } from "../projects/project.model";
import { asOrg, newId } from "../../test/ctx";

const org = newId(), user = newId();
const as = <T>(fn: () => Promise<T>, over = {}) => asOrg(org, fn, { userId: user, ...over });
const conversation = () => as(async () => (await AssistantConversationModel.create([{ userId: user, channel: "app" }]))[0]._id);
const kinds = async (id: Types.ObjectId) => (await as(() => AssistantConversationModel.findById(id).lean()))!.workingSet.map((r) => `${r.kind}:${r.id}`);

describe("refsFromCall", () => {
  it("takes the top search results and any record id in a tool's input", () => {
    const a = String(newId()), b = String(newId()), c = String(newId()), d = String(newId());
    const found = JSON.stringify([{ kind: "lead", refId: a }, { kind: "project", refId: b }, { kind: "vendor", refId: c }, { kind: "lead", refId: d }]);
    expect(refsFromCall("search_records", { query: "x" }, found)).toEqual([{ kind: "lead", id: a }, { kind: "project", id: b }, { kind: "vendor", id: c }]);
    expect(refsFromCall("propose_convert_lead", { leadId: a, projectName: "X" }, "Shown")).toEqual([{ kind: "lead", id: a }]);
    expect(refsFromCall("add_project_update", { projectId: b, text: "tiling" }, "Added")).toEqual([{ kind: "project", id: b }]);
    expect(refsFromCall("list_my_tasks", {}, "[]")).toEqual([]);
  });
});

describe("touch", () => {
  it("puts records first, without repeats, keeping the 10 most recent", async () => {
    const conv = await conversation();
    const ids = Array.from({ length: 12 }, () => String(newId()));
    for (const id of ids) await as(() => touch(conv, [{ kind: "lead", id }]));
    expect(await kinds(conv)).toEqual(ids.slice(2).reverse().map((id) => `lead:${id}`));
    await as(() => touch(conv, [{ kind: "lead", id: ids[5] }]));
    const after = await kinds(conv);
    expect(after[0]).toBe(`lead:${ids[5]}`);
    expect(after).toHaveLength(10);
    expect(new Set(after).size).toBe(10);
  });
});

describe("workingSetText", () => {
  it("names the records the member can still see, and forgets ones unused for 7 days", async () => {
    const [mine, other] = await as(() => ProjectModel.create([{ code: "PRJ-1", name: "Taman Desa", clientName: "A" }, { code: "PRJ-2", name: "Bangsar", clientName: "B" }]));
    const [lead] = await as(() => LeadModel.create([{ code: "L-1", name: "Suresh Pillai", phone: "0123", source: "Referral" }]));
    const [old] = await as(() => LeadModel.create([{ code: "L-0", name: "Old Lead", phone: "0999", source: "Other" }]));
    const conv = await conversation();
    await as(() => touch(conv, [{ kind: "project", id: String(other._id) }, { kind: "project", id: String(mine._id) }, { kind: "lead", id: String(lead._id) }]));
    await as(() => AssistantConversationModel.updateOne({ _id: conv }, { $push: { workingSet: { kind: "lead", id: old._id, usedAt: new Date(Date.now() - 8 * 86_400_000) } } }));
    const c = (await as(() => AssistantConversationModel.findById(conv).lean()))!;

    const owner = await as(() => workingSetText(c));
    expect(owner).toContain(`lead Suresh Pillai (L-1), id ${lead._id}`);
    expect(owner).toContain("Taman Desa (PRJ-1)");
    expect(owner).not.toContain("Old Lead");

    // A site worker assigned only to Taman Desa: no leads, no other projects.
    const staff = await as(() => workingSetText(c), { role: "site_staff", projectScope: [mine._id] });
    expect(staff).toContain("Taman Desa (PRJ-1)");
    expect(staff).not.toContain("Bangsar");
    expect(staff).not.toContain("Suresh");
  });

  it("is null when nothing is remembered", async () => {
    const conv = await conversation();
    expect(await as(async () => workingSetText((await AssistantConversationModel.findById(conv).lean())!))).toBeNull();
  });
});
