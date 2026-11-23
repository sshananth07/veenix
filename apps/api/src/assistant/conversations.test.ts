// The conversation set: real prompts from chat history, through the real turn pipeline, tools and Atlas Search.
// Only the model is scripted, so this runs free on every `pnpm test`. The same prompts run against OpenAI in
// evals/cases.json (`pnpm --filter api eval`), which checks the model picks these tools by itself.
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";
import "./tools.project";
import { createMessage } from "./llm";
import { runTurn } from "./turn";
import { AssistantConversationModel, AssistantMessageModel, AssistantToolCallModel } from "./models";
import { ensureSearchIndex, search } from "../search/search";
import { reindexOrg } from "../search/reindex";
import { LeadModel } from "../leads/lead.model";
import { ProjectModel } from "../projects/project.model";
import { asOrg, newId } from "../../test/ctx";

vi.mock("./llm", () => ({ createMessage: vi.fn() }));
const llm = vi.mocked(createMessage);

const org = newId(), user = newId();
const as = <T>(fn: () => Promise<T>) => asOrg(org, fn, { userId: user });

const usage = { input_tokens: 100, output_tokens: 10, input_tokens_details: { cached_tokens: 0 }, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 110 };
const say = (text: string) => ({ type: "message", id: "msg", role: "assistant", status: "completed", content: [{ type: "output_text", text, annotations: [] }] });
const call = (name: string, args: object) => {
  const id = randomUUID();
  return { type: "function_call", call_id: id, name, arguments: JSON.stringify(args), id: `fc_${id}`, status: "completed" };
};
const resp = (output: object[]) => ({ id: "r", status: "completed", output, output_text: "", usage }) as never;

/** A chat. Each message's model replies are scripted in order; it returns that message's tool results and context message. */
async function chat(channel: "app" | "whatsapp" = "app") {
  const [conv] = await as(() => AssistantConversationModel.create([{ userId: user, channel }]));
  return (text: string, ...replies: object[][]) => {
    for (const r of replies) llm.mockResolvedValueOnce(resp(r));
    return as(async () => {
      const [m] = await AssistantMessageModel.create([{ conversationId: conv._id, role: "user", text }]);
      await AssistantMessageModel.updateOne({ _id: m._id }, { $set: { turnOf: m._id } });
      await runTurn(conv._id, m._id);
      const calls = (await AssistantToolCallModel.find({ conversationId: conv._id, messageId: m._id }).sort({ _id: 1 }).lean()).map((c) => ({ tool: c.toolName, result: c.result, isError: c.isError }));
      const context = (await AssistantMessageModel.findOne({ turnOf: m._id, role: "context" }).lean())!.text;
      return { calls, context };
    });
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
    ]);
    await ProjectModel.create([{ _id: new Types.ObjectId(), code: "PRJ-2026-0008", name: "aisyah jalan rawang project", clientName: "Aisyah", stage: "COMPLETED" }]);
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

  it("aisyah jalan rawang project → finds the project by its informal name", async () => {
    const calls = await turn("what stage is the aisyah jalan rawang project in?", [call("search_records", { query: "aisyah jalan rawang" })], [say("Completed.")]);
    expect(calls[0].result).toContain("PRJ-2026-0008");
  });
});
