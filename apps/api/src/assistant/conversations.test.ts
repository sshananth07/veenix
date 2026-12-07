// The conversation set: real prompts from chat history, through the real turn pipeline, tools and Atlas Search.
// Only the model is scripted, so this runs free on every `pnpm test`. The same prompts run against OpenAI in
// evals/cases.json (`pnpm --filter api eval`), which checks the model picks these tools by itself.
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";
import type { AssistantPageInput } from "@veenix/shared";
import type { RequestContext } from "../common/context";
import "./tools.project";
import "./tools.leads";
import type { Card } from "./pending";
import { createMessage } from "./llm";
import { runTurn } from "./turn";
import { AssistantConversationModel, AssistantMessageModel, AssistantToolCallModel, PendingActionModel } from "./models";
import { ensureSearchIndex, search } from "../search/search";
import { reindexOrg } from "../search/reindex";
import { LeadModel } from "../leads/lead.model";
import { ProjectModel } from "../projects/project.model";
import { asOrg, newId } from "../../test/ctx";
import { newKey, putObject } from "../storage/storage";
import { SiteUpdateModel } from "../updates/site-update.model";
import { TaskModel } from "../tasks/task.model";
import { remember } from "./proactive";

vi.mock("./llm", () => ({ createMessage: vi.fn() }));
const llm = vi.mocked(createMessage);

const org = newId(), user = newId();
const as = <T>(fn: () => Promise<T>, over: Partial<RequestContext> = {}) => asOrg(org, fn, { userId: user, ...over });

const usage = { input_tokens: 100, output_tokens: 10, input_tokens_details: { cached_tokens: 0 }, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 110 };
const say = (text: string) => ({ type: "message", id: "msg", role: "assistant", status: "completed", content: [{ type: "output_text", text, annotations: [] }] });
const call = (name: string, args: object) => {
  const id = randomUUID();
  return { type: "function_call", call_id: id, name, arguments: JSON.stringify(args), id: `fc_${id}`, status: "completed" };
};
const resp = (output: object[]) => ({ id: "r", status: "completed", output, output_text: "", usage }) as never;

/** A chat. Each message's model replies are scripted in order; it returns that message's tool results and context message. */
async function chat(channel: "app" | "whatsapp" = "app", over: Partial<RequestContext> = {}) {
  const [conv] = await as(() => AssistantConversationModel.create([{ userId: user, channel }]));
  type Said = { text: string; page?: AssistantPageInput; photos?: string[] };
  return (said: string | Said, ...replies: object[][]) => {
    const { text, page = null, photos = [] }: Said = typeof said === "string" ? { text: said } : said;
    const attachments = photos.map((key, i) => ({ key, name: `photo${i + 1}.jpg`, kind: "photo" as const }));
    for (const r of replies) llm.mockResolvedValueOnce(resp(r));
    return as(async () => {
      const [m] = await AssistantMessageModel.create([{ conversationId: conv._id, role: "user", text, page, attachments }]);
      await AssistantMessageModel.updateOne({ _id: m._id }, { $set: { turnOf: m._id } });
      await runTurn(conv._id, m._id);
      const calls = (await AssistantToolCallModel.find({ conversationId: conv._id, messageId: m._id }).sort({ _id: 1 }).lean()).map((c) => ({ tool: c.toolName, result: c.result, isError: c.isError }));
      const context = (await AssistantMessageModel.findOne({ turnOf: m._id, role: "context" }).lean())!.text;
      return { calls, context };
    }, over);
  };
}
const turn = async (text: string, ...replies: object[][]) => (await (await chat())(text, ...replies)).calls;

beforeAll(async () => {
  await ensureSearchIndex(true);
  // Seeded straight into the collections, like data from a migration, then reindexed: the path search:rebuild takes.
  await as(async () => {
    await LeadModel.create([
      { code: "L-2026-0196", name: "naveen", phone: "0111222333", source: "Other" },
      { code: "L-2026-0194", name: "Suresh Pillai", phone: "0123334444", source: "Referral" },
      { code: "L-2026-0190", name: "Ismail Bakar", phone: "0125556666", source: "Walk-in" },
    ]);
    await ProjectModel.create([
      { _id: new Types.ObjectId(), code: "PRJ-2026-0008", name: "aisyah jalan rawang project", clientName: "Aisyah", stage: "COMPLETED" },
      { _id: new Types.ObjectId(), code: "PRJ-2026-045", name: "Devi Residence, Kitchen and Hall Renovation", clientName: "Devi", stage: "QUOTING" },
    ]);
    await reindexOrg();
  });
  const end = Date.now() + 60_000; // Atlas Search sees new entries about a second after they're written
  while ((await as(() => search("naveen"))).length === 0 && Date.now() < end) await new Promise((r) => setTimeout(r, 1000));
}, 180_000);

describe("conversation set", () => {
  it("can we open a new project for naveen? → finds the lead by name", async () => {
    const calls = await turn("can we open a new project for naveen?", [call("search_records", { query: "naveen" })], [say("Found naveen.")]);
    expect(calls).toEqual([expect.objectContaining({ tool: "search_records", isError: false })]);
    expect(calls[0].result).toContain("L-2026-0196");
  });

  it("suresh pillai is an existing lead → found with the full name", async () => {
    const calls = await turn("suresh pillai is an existing lead, can we create a project based on him?", [call("search_records", { query: "suresh pillai" })], [say("Found him.")]);
    expect(calls[0].result).toContain("L-2026-0194");
  });

  it.each(["app", "whatsapp"] as const)("%s: a lead found early is still known six messages later (CAP-2)", async (channel) => {
    if (channel === "whatsapp") await as(() => AssistantConversationModel.deleteMany({ userId: user, channel: "whatsapp" })); // one thread per user
    const send = await chat(channel);
    await send("find Suresh Pillai's lead", [call("search_records", { query: "Suresh Pillai" })], [say("L-2026-0194.")]);
    for (const text of ["what are my tasks", "hello", "which projects are in quoting", "ok", "thanks", "cool"]) await send(text, [say("Sure.")]);
    const { context } = await send("convert that lead into a project", [say("Which name?")]);
    const suresh = await as(() => LeadModel.findOne({ code: "L-2026-0194" }).lean());
    expect(context).toContain(`lead Suresh Pillai (L-2026-0194), id ${suresh!._id}`);
  });

  describe("page context (CAP-3)", () => {
    const lead = (code: string) => as(async () => (await LeadModel.findOne({ code }).lean())!);
    const project = (code: string) => as(async () => (await ProjectModel.findOne({ code }).lean())!);

    it("make this a project, on a lead's page → that lead is the subject; moving to a project changes it", async () => {
      const ismail = await lead("L-2026-0190"), devi = await project("PRJ-2026-045");
      const send = await chat();
      const first = await send({ text: "make this a project", page: { path: `/leads/${ismail._id}`, record: { kind: "lead", id: String(ismail._id) }, rows: [] } }, [say("Sure.")]);
      expect(first.context).toContain(`On screen: lead Ismail Bakar (L-2026-0190), id ${ismail._id}.`);
      const next = await send({ text: "what stage is this in?", page: { path: `/projects/${devi._id}`, record: { kind: "project", id: String(devi._id) }, rows: [] } }, [say("Quoting.")]);
      expect(next.context).toContain(`On screen: project Devi Residence, Kitchen and Hall Renovation (PRJ-2026-045), id ${devi._id}.`);
      expect(next.context).not.toContain("On screen: lead");
    });

    it("open the second one, on the leads list → the second row, top to bottom", async () => {
      const rows = await Promise.all(["L-2026-0196", "L-2026-0194", "L-2026-0190"].map(lead));
      const send = await chat();
      const { context } = await send({ text: "open the second one", page: { path: "/leads", record: null, rows: rows.map((l) => ({ kind: "lead" as const, id: String(l._id) })) } }, [say("Suresh.")]);
      expect(context).toContain(`2. lead Suresh Pillai (L-2026-0194), id ${rows[1]._id}`);
    });

    it("a record the member can't see is dropped without a word about it", async () => {
      const devi = await project("PRJ-2026-045"), ismail = await lead("L-2026-0190");
      const send = await chat("app", { role: "site_staff", projectScope: [] });
      const { context } = await send({ text: "what's this?", page: { path: `/projects/${devi._id}`, record: { kind: "project", id: String(devi._id) }, rows: [{ kind: "lead", id: String(ismail._id) }] } }, [say("Hmm.")]);
      expect(context).not.toContain("Devi");
      expect(context).not.toContain("Ismail");
      expect(context).toContain(`They're on the page /projects/${devi._id}`);
    });
  });

  it("photos first, instruction later → the update gets those photos, without asking to resend (CAP-10)", async () => {
    const devi = await as(async () => (await ProjectModel.findOne({ code: "PRJ-2026-045" }).lean())!);
    const keys = await as(() => Promise.all([1, 2].map(async (b) => {
      const key = newKey("photos", ".jpg");
      await putObject(key, Buffer.from([0xff, 0xd8, 0xff, 0xe0, b]), "image/jpeg");
      return key;
    })));
    const update = (text: string) => call("add_project_update", { projectId: String(devi._id), kind: "progress", text, attachPhotos: true });

    const send = await chat();
    await send({ text: "", photos: keys }, [say("Got the photos. Which project?")]);
    await send("it's Devi's kitchen", [say("Noted.")]);
    const { calls, context } = await send("add a progress update with them: cabinets installed", [update("cabinets installed")], [say("Added.")]);
    expect(calls[0]).toMatchObject({ tool: "add_project_update", isError: false });
    expect(context).toContain("Tools that use photos get the 2 sent earlier in this chat.");
    const saved = await as(() => SiteUpdateModel.findOne({ text: "cabinets installed" }).lean());
    expect(saved!.photos).toHaveLength(2);

    // Another chat never sees them.
    const other = await chat();
    const elsewhere = await other("add a progress update with the photos: tiling", [update("tiling")], [say("Added.")]);
    expect(elsewhere.context).not.toContain("sent earlier");
    expect((await as(() => SiteUpdateModel.findOne({ text: "tiling" }).lean()))!.photos).toHaveLength(0);
  });

  it("convert naveen's lead → the card comes straight away and asks for the name itself (CAP-4)", async () => {
    const naveen = await as(async () => (await LeadModel.findOne({ code: "L-2026-0196" }).lean())!);
    const blank = { projectName: null, nextStage: null, projectOwner: null, targetStart: null, targetHandover: null, address: null };
    const { calls } = await (await chat())("convert naveen's lead into a project", [call("search_records", { query: "naveen" })], [call("propose_convert_lead", { leadId: String(naveen._id), ...blank })], [say("Fill in the card.")]);
    expect(calls.map((c) => [c.tool, c.isError])).toEqual([["search_records", false], ["propose_convert_lead", false]]);
    const card = (await as(() => PendingActionModel.findOne({ toolName: "convert_lead" }).sort({ _id: -1 }).lean()))!.card as Card;
    expect(card.missing).toEqual(["Project name", "Site address"]);
  });

  it("WhatsApp: convert naveen's lead → one question for the name and address, then the Approve card (CAP-5)", async () => {
    await as(() => AssistantConversationModel.deleteMany({ userId: user, channel: "whatsapp" })); // one thread per user
    const naveen = await as(async () => (await LeadModel.findOne({ code: "L-2026-0196" }).lean())!);
    const base = { leadId: String(naveen._id), nextStage: null, projectOwner: null, targetStart: null, targetHandover: null };
    const cards = () => as(() => PendingActionModel.countDocuments({ toolName: "convert_lead", status: "pending" }));
    const before = await cards();
    const send = await chat("whatsapp");

    const asked = await send("convert naveen's lead", [call("propose_convert_lead", { ...base, projectName: null, address: null })], [say("What's the project name and the site address?")]);
    expect(asked.calls[0].result).toContain("ask for all of these in one message: Project name, Site address");
    expect(await cards()).toBe(before); // nothing sent that can't be approved on WhatsApp

    const address = { addressLine1: "8 Jalan Melawati", addressLine2: null, addressLine3: null, postcode: "53100", city: "Kuala Lumpur", state: "Selangor" };
    const answered = await send("Naveen Residence, 8 Jalan Melawati, 53100 Kuala Lumpur, Selangor", [call("propose_convert_lead", { ...base, projectName: "Naveen Residence", address })], [say("Ready to approve.")]);
    expect(answered.calls[0].result).toContain("Not applied");
    expect(await cards()).toBe(before + 1);
  });

  it("WhatsApp: \"done\" after a reminder completes that task without asking which (CAP-6, CAP-7)", async () => {
    await as(() => AssistantConversationModel.deleteMany({ userId: user, channel: "whatsapp" })); // one thread per user
    const [task] = await as(() => TaskModel.create([{ title: "Call Tan", createdBy: user, assigneeId: user }]));
    // What the reminder job keeps after sending (proactive.test checks the job does this).
    await as(() => remember(user, 'Reminder: "Call Tan" is due at 3:00 pm.', `VeenBot sent a WhatsApp reminder for "Call Tan" (task id ${task._id}), due at 3:00 pm. A reply like "done" means this task.`));
    const conv = (await as(() => AssistantConversationModel.findOne({ userId: user, channel: "whatsapp" }).lean()))!;

    llm.mockResolvedValueOnce(resp([call("complete_task", { taskId: String(task._id) })])).mockResolvedValueOnce(resp([say("Marked done.")]));
    const context = await as(async () => {
      const [m] = await AssistantMessageModel.create([{ conversationId: conv._id, role: "user", text: "done" }]);
      await AssistantMessageModel.updateOne({ _id: m._id }, { $set: { turnOf: m._id } });
      await runTurn(conv._id, m._id);
      return (await AssistantMessageModel.findOne({ turnOf: m._id, role: "context" }).lean())!.text;
    });
    expect(context).toContain(`"Call Tan" (task id ${task._id})`);
    expect(JSON.stringify(llm.mock.calls.at(-2)![0].input)).toContain('Reminder: \\"Call Tan\\" is due at 3:00 pm.'); // the reminder is in the history the model sees
    expect(await as(() => TaskModel.findById(task._id).lean())).toMatchObject({ status: "done" });
  });

  it("aisyah jalan rawang project → finds the project by its informal name", async () => {
    const calls = await turn("what stage is the aisyah jalan rawang project in?", [call("search_records", { query: "aisyah jalan rawang" })], [say("Completed.")]);
    expect(calls[0].result).toContain("PRJ-2026-0008");
  });
});
