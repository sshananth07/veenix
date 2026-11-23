import { describe, expect, it } from "vitest";
import { composeAddress, convertLeadInput, type AssistantCardInput } from "@veenix/shared";
import { Types } from "mongoose";
import "./tools.leads";
import { approve, undoToolCall, type Card } from "./pending";
import { executeTool } from "./tools";
import { AssistantToolCallModel, PendingActionModel } from "./models";
import { LeadModel } from "../leads/lead.model";
import { ProjectModel } from "../projects/project.model";
import { TaskModel } from "../tasks/task.model";
import { UserModel } from "../users/user.model";
import { asOrg, newId } from "../../test/ctx";

const org = newId(), user = newId();
const as = <T>(fn: () => Promise<T>) => asOrg(org, fn, { userId: user });

async function run(name: string, input: object) {
  const r = await as(() => executeTool({ conversationId: newId(), messageId: newId(), attachments: [] }, { id: String(newId()), name, input }));
  const action = r.isError ? null : await as(() => PendingActionModel.findOne().sort({ _id: -1 }).lean());
  return { r, id: action?._id as Types.ObjectId, card: action?.card as Card };
}
const lead = (over: object = {}) => ({
  name: "Puan Aisyah", phone: "012-345 6789", email: null, source: null, campaign: null, propertyType: "Terrace", budgetMinSen: null, budgetMaxSen: null,
  address: { addressLine1: "12 Jalan Mawar", addressLine2: null, addressLine3: null, postcode: "47300", city: "Petaling Jaya", state: "Selangor" }, ...over,
});
const convert = (leadId: string, address: object | null = null, projectName: string | null = "Aisyah Residence") =>
  run("propose_convert_lead", { leadId, projectName, nextStage: null, projectOwner: null, targetStart: null, targetHandover: null, address });
const inputs = (card: Card) => Object.fromEntries((card.inputs ?? []).map((i) => [i.key, i])) as Record<string, AssistantCardInput>;
const addLead = async (phone: string, over: object = {}) => {
  const { id } = await run("propose_create_lead", lead({ phone, ...over }));
  return String((await as(() => approve(id))).result.leadId);
};
const site = { addressLine1: "8 Jalan Melawati", addressLine2: null, addressLine3: null, postcode: "53100", city: "Kuala Lumpur", state: "Selangor" };

describe("lead and project approvals", () => {
  it("adds a lead, then turns it into a project, and says what was made", async () => {
    const proposed = await run("propose_create_lead", lead());
    expect(composeAddress(inputs(proposed.card).address.prefill!)).toContain("47300 Petaling Jaya");
    expect(await as(() => LeadModel.countDocuments())).toBe(0); // nothing until approved
    const added = await as(() => approve(proposed.id));
    expect(added.result.done).toMatch(/^Lead L-\S+ added for Puan Aisyah\.$/);
    expect(added.result.next).toEqual({ label: "Make it a project", prompt: expect.stringMatching(/^Convert lead L-\S+ \(Puan Aisyah\) into a project$/) });

    expect((await run("propose_create_lead", lead({ name: "Someone else" }))).r).toMatchObject({ isError: true, content: expect.stringContaining("already has this phone number") });

    const c = await convert(String(added.result.leadId));
    expect(c.card).toMatchObject({ title: expect.stringMatching(/^Create project from Puan Aisyah \(L-\S+\)$/), missing: [] });
    const made = await as(() => approve(c.id));
    expect(made.result.done).toMatch(/^Project PRJ-\S+ created: Aisyah Residence\.$/);
    const project = await as(() => ProjectModel.findById(made.result.projectId).lean());
    expect(project).toMatchObject({ clientName: "Puan Aisyah", stage: "SITE_VISIT" });
    expect((await as(() => PendingActionModel.findById(c.id).lean()))!.card).toMatchObject({ link: `/projects/${project!._id}` });

    expect((await convert(String(added.result.leadId))).r).toMatchObject({ isError: true, content: expect.stringContaining("already a project") });
  });

  it("a lead without a site address gets it filled in on the card, or from the chat", async () => {
    const noAddress = { address: null };
    const addLead = async (phone: string) => { const { id } = await run("propose_create_lead", lead({ phone, ...noAddress })); return as(() => approve(id)); };
    const first = await addLead("019-000 0000");
    const c = await convert(String(first.result.leadId));
    expect(c.card.missing).toEqual(["Site address"]);
    expect(inputs(c.card).address).toMatchObject({ kind: "address" });
    await expect(as(() => approve(c.id))).rejects.toThrow("Fill in: Site address");
    await expect(as(() => approve(c.id, { address: { ...site, postcode: "531" } }))).rejects.toThrow("5 digits");
    const made = await as(() => approve(c.id, { address: site }));
    expect(made.result.siteAddress).toContain("53100 Kuala Lumpur");
    expect(await as(() => LeadModel.findById(first.result.leadId).lean())).toMatchObject({ status: "CONVERTED", postcode: "53100" });

    // An address the user stated in chat makes the card complete.
    const second = await addLead("019-111 1111");
    const complete = (await convert(String(second.result.leadId), site)).card;
    expect(complete.missing).toEqual([]);
    expect(inputs(complete).address).toBeUndefined();
  });

  it("shows the card at once: the name left empty with its hint, two stages, extras folded, a partial address pre-filled", async () => {
    const leadId = await addLead("019-222 2222", { address: { addressLine1: "3 Jalan Tan", addressLine2: null, addressLine3: null, postcode: "47300", city: null, state: null } });
    const c = await convert(leadId, null, null);
    expect(c.card.missing).toEqual(["Project name", "Site address"]);
    const i = inputs(c.card);
    expect(i.projectName).toMatchObject({ kind: "text", value: null, hint: "e.g. Rahman Residence, Full Fit-out" });
    expect(i.projectName.optional).toBeFalsy();
    expect(i.nextStage).toMatchObject({ kind: "choice", options: ["SITE_VISIT", "QUOTING"], optionLabels: ["Site Visit", "Quoting"], value: "SITE_VISIT" });
    for (const k of ["projectOwner", "targetStart", "targetHandover"]) expect(i[k]).toMatchObject({ optional: true });
    expect(i.address).toMatchObject({ kind: "address", from: "lead", prefill: { addressLine1: "3 Jalan Tan", postcode: "47300" } });

    await expect(as(() => approve(c.id, { address: site }))).rejects.toThrow("Fill in: Project name");
    const made = await as(() => approve(c.id, { projectName: "Tan Condo Refresh", nextStage: "QUOTING", projectOwner: null, targetStart: null, targetHandover: null, address: site }));
    expect(await as(() => ProjectModel.findById(made.result.projectId).lean())).toMatchObject({ name: "Tan Condo Refresh", stage: "QUOTING" });
  });

  it("marks what came from the user's message", async () => {
    const leadId = await addLead("019-333 3333");
    const i = inputs((await convert(leadId, null, "Tan Condo Refresh")).card);
    expect(i.projectName).toMatchObject({ value: "Tan Condo Refresh", from: "your message" });
  });

  it("refuses any stage but site visit or quoting, in the tool and the shared schema", async () => {
    const leadId = await addLead("019-444 4444");
    const r = await run("propose_convert_lead", { leadId, projectName: "X", nextStage: "HANDOVER", projectOwner: null, targetStart: null, targetHandover: null, address: null });
    expect(r.r.isError).toBe(true);
    expect(convertLeadInput.safeParse({ projectName: "X", nextStage: "HANDOVER" }).success).toBe(false);
    expect(convertLeadInput.safeParse({ projectName: "X", nextStage: "QUOTING" }).success).toBe(true);
  });

  it("new lead card: name and phone from the message, source from the app's list defaulting to Facebook Ads, the rest folded", async () => {
    const c = await run("propose_create_lead", lead({ name: "Mr Tan", phone: null, address: null, propertyType: null }));
    expect(c.card.missing).toEqual(["Phone"]);
    const i = inputs(c.card);
    expect(i.name).toMatchObject({ value: "Mr Tan", from: "your message" });
    expect(i.phone).toMatchObject({ value: null, hint: "e.g. +60 12-345 6789" });
    expect(i.source).toMatchObject({ kind: "choice", options: ["Facebook Ads", "Google Ads", "Instagram", "Referral", "Walk-in", "Other"], value: "Facebook Ads" });
    for (const k of ["campaign", "email", "propertyType", "budgetMinSen", "budgetMaxSen", "address"]) expect(i[k]).toMatchObject({ optional: true });
    await expect(as(() => approve(c.id))).rejects.toThrow("Fill in: Phone");
  });

  it("a source outside the list goes in the campaign, and the user picks the source", async () => {
    expect((await run("propose_create_lead", lead({ phone: "012 888 1234", source: "Raya roadshow" }))).r.isError).toBe(true);
    const c = await run("propose_create_lead", lead({ name: "Mr Lee", phone: "012 999 0000", source: null, campaign: "Raya roadshow" }));
    const made = await as(() => approve(c.id, { source: "Walk-in" }));
    expect(await as(() => LeadModel.findById(made.result.leadId).lean())).toMatchObject({ source: "Walk-in", campaign: "Raya roadshow" });
  });
});

describe("get_lead", () => {
  const read = (leadId: unknown, over = {}) =>
    asOrg(org, () => executeTool({ conversationId: newId(), messageId: newId(), attachments: [] }, { id: String(newId()), name: "get_lead", input: { leadId: String(leadId) } }), { userId: user, ...over });
  const seed = () => as(async () => {
    const activities = Array.from({ length: 12 }, (_, i) => ({ note: `Note ${i + 1}`, author: "Hafiz", createdAt: new Date(Date.UTC(2026, 10, 1 + i)) }));
    const [l] = await LeadModel.create([{ code: `L-${String(newId()).slice(-6)}`, name: "Puan Aisyah Rahman", phone: "0129990000", source: "Referral", status: "CONTACTED", surveyAt: new Date("2026-09-16T23:30:00Z"), activities }]);
    await TaskModel.create([
      { title: "Send the quote", leadId: l._id, createdBy: user, assigneeId: user },
      { title: "Done already", leadId: l._id, createdBy: user, status: "done", doneAt: new Date() },
      { title: "Someone else's", leadId: l._id, createdBy: newId(), assigneeId: newId(), projectId: newId() },
    ]);
    return l;
  });

  it("reads what the lead page shows: survey day in Malaysia time, newest notes first, open tasks", async () => {
    const l = await seed();
    const r = await read(l._id);
    expect(r.isError).toBe(false);
    const got = JSON.parse(r.content);
    expect(got).toMatchObject({ code: l.code, name: "Puan Aisyah Rahman", status: "CONTACTED", siteSurvey: "17 Sept 2026", olderNotes: 2, project: null });
    expect(got.notes).toHaveLength(10);
    expect(got.notes[0]).toMatchObject({ note: "Note 12", by: "Hafiz" });
    expect(got).not.toHaveProperty("activities");
    expect(got.openTasks.map((t: { title: string }) => t.title)).toEqual(["Send the quote", "Someone else's"]);
  });

  it("shows a scoped member only the tasks they may see", async () => {
    const l = await seed();
    const got = JSON.parse((await read(l._id, { role: "sales", projectScope: [] })).content);
    expect(got.openTasks.map((t: { title: string }) => t.title)).toEqual(["Send the quote"]);
  });

  it("gives nothing to a member without lead access", async () => {
    const l = await seed();
    expect(await read(l._id, { role: "site_staff", projectScope: [] })).toMatchObject({ isError: true, content: "You don't have permission to do that." });
  });
});

describe("add_lead_note", () => {
  const note = (leadId: unknown, text: string, over = {}) =>
    asOrg(org, () => executeTool({ conversationId: newId(), messageId: newId(), attachments: [] }, { id: String(newId()), name: "add_lead_note", input: { leadId: String(leadId), note: text } }), { userId: user, ...over });
  const newLead = () => as(async () => (await LeadModel.create([{ code: `L-${String(newId()).slice(-6)}`, name: "Tan Siew Kim", phone: "0128887777", activities: [{ note: "Lead created", author: "System" }] }]))[0]);
  const lastCall = () => as(async () => (await AssistantToolCallModel.findOne({ toolName: "add_lead_note" }).sort({ _id: -1 }).lean())!);
  const notes = async (id: unknown) => (await as(() => LeadModel.findById(id).lean()))!.activities.map((a) => a.note);

  it("adds the note under the user's name, and undo takes back only that note", async () => {
    await UserModel.updateOne({ _id: user }, { $set: { name: "Hafiz", authSubject: `t-${user}`, email: `${user}@test.my` } }, { upsert: true });
    const l = await newLead();
    const r = await note(l._id, "Wants the quote by Friday");
    expect(r).toMatchObject({ isError: false, content: `Added a note to Tan Siew Kim (${l.code}).` });
    const saved = (await as(() => LeadModel.findById(l._id).lean()))!.activities.at(-1)!;
    expect(saved).toMatchObject({ note: "Wants the quote by Friday", author: "Hafiz", authorId: user });

    const first = await lastCall();
    await note(l._id, "Prefers WhatsApp");
    await as(() => undoToolCall(first._id));
    expect(await notes(l._id)).toEqual(["Lead created", "Prefers WhatsApp"]);
  });

  it("says so when the note is already gone", async () => {
    const l = await newLead();
    await note(l._id, "Call back after 5");
    const call = await lastCall();
    await as(() => LeadModel.updateOne({ _id: l._id }, { $pull: { activities: { note: "Call back after 5" } } }));
    await expect(as(() => undoToolCall(call._id))).rejects.toThrow("This has changed since");
  });

  it("needs lead access", async () => {
    const l = await newLead();
    expect(await note(l._id, "x", { role: "site_staff", projectScope: [] })).toMatchObject({ isError: true });
    expect(await notes(l._id)).toEqual(["Lead created"]);
  });
});

describe("update_lead", () => {
  const blank = { name: null, phone: null, email: null, source: null, campaign: null, propertyType: null, builtUpArea: null, budgetMinSen: null, budgetMaxSen: null, assignedTo: null, targetStart: null, surveyOn: null, status: null, address: null };
  const stored = (over: object = {}) => as(async () => (await LeadModel.create([{
    code: `L-${String(newId()).slice(-6)}`, name: "Tan Siew Kim", phone: "0128887777", email: "tan@mail.my", source: "Referral", campaign: "Raya", status: "CONTACTED",
    budgetMin: 5_000_000, budgetMax: 8_000_000, addressLine1: "3 Jalan Kenari", postcode: "47100", city: "Puchong", state: "Selangor", assignedTo: "Hafiz", ...over,
  }]))[0]);
  const update = (leadId: unknown, change: object) => run("propose_update_lead", { ...blank, leadId: String(leadId), ...change });

  it("books a survey: shows only what changes, moves a contacted lead to Site survey, and keeps everything else", async () => {
    const l = await stored();
    const { r, id, card } = await update(l._id, { surveyOn: "2026-11-26" });
    expect(r.isError).toBe(false);
    expect(card.changes).toEqual([
      { label: "Status", before: "Contacted", after: "Site Survey" },
      { label: "Site survey date", before: "Not set", after: "Thu 26 Nov 2026" },
    ]);
    expect(card.link).toBe(`/leads/${l._id}?edit=1`);
    await as(() => approve(id));
    const after = (await as(() => LeadModel.findById(l._id).lean()))!;
    expect(after).toMatchObject({
      status: "SITE_SURVEY", phone: "0128887777", email: "tan@mail.my", source: "Referral", campaign: "Raya",
      budgetMin: 5_000_000, budgetMax: 8_000_000, addressLine1: "3 Jalan Kenari", city: "Puchong", assignedTo: "Hafiz",
    });
    expect(after.surveyAt?.toISOString().slice(0, 10)).toBe("2026-11-26");
  });

  it("leaves a later status alone, and a stated status wins", async () => {
    const quoted = await stored({ status: "QUOTED" });
    expect((await update(quoted._id, { surveyOn: "2026-11-26" })).card.changes.map((c) => c.label)).toEqual(["Site survey date"]);
    const fresh = await stored({ status: "NEW" });
    expect((await update(fresh._id, { surveyOn: "2026-11-26", status: "LOST" })).card.changes[0]).toEqual({ label: "Status", before: "New", after: "Lost" });
  });

  it("checks budgets with the lead form's rule, and refuses a change that changes nothing", async () => {
    const l = await stored();
    const budget = await update(l._id, { budgetMinSen: 8_000_000, budgetMaxSen: 12_000_000 });
    expect(budget.card.changes).toEqual([
      { label: "Budget minimum", before: "RM 50,000.00", after: "RM 80,000.00" },
      { label: "Budget maximum", before: "RM 80,000.00", after: "RM 120,000.00" },
    ]);
    expect((await update(l._id, { budgetMinSen: 15_000_000, budgetMaxSen: 10_000_000 })).r).toMatchObject({ isError: true, content: "Max budget must be greater than min budget" });
    expect((await update(l._id, { phone: "0128887777" })).r).toMatchObject({ isError: true, content: expect.stringContaining("Nothing to change") });
  });
});
