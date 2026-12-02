import { Types } from "mongoose";
import { z } from "zod";
import { can, type AssistantCardInput, type Permission, type Role } from "@veenix/shared";
import { ctx } from "../common/context";
import { forbidden, notFound, rule } from "../common/errors";
import { tx } from "../common/tx";
import { changed } from "../live/live";
import { AssistantConversationModel, AssistantMessageModel, AssistantToolCallModel, PendingActionModel } from "./models";
import { addConversationNote } from "./turn";
import { defineTool, getTool, setHold, type ToolContext, type ToolDef, type ToolResult } from "./tools";
import { refsFromCall, refsFromResult, touch } from "./working-set";

export type Card = {
  title: string;
  lines: { label: string; value: string }[];
  changes: { label: string; before: string; after: string }[];
  missing: string[];
  /** Fields the user may fill in on the card. key is a path into the action's input, e.g. "lines.0.totalSen". */
  inputs?: AssistantCardInput[];
  link?: string;
};

/** Applies card edits by path. Only keys the card offered can be edited. */
function withEdits(input: unknown, card: Card, edits: Record<string, unknown>) {
  const out = structuredClone(input) as Record<string, unknown>;
  for (const [key, value] of Object.entries(edits)) {
    if (!card.inputs?.some((i) => i.key === key)) throw rule(`${key} can't be edited here`);
    const path = key.split(".");
    const parent = path.slice(0, -1).reduce<Record<string, unknown>>((o, k) => o[k] as Record<string, unknown>, out);
    parent[path.at(-1)!] = value;
  }
  return out;
}

/** done: what was made. link: where it is now. next: a follow-up the user can start with one tap (the prompt is sent as their message). */
export type ActionResult = { done?: string; link?: string; next?: { label: string; prompt: string }; [key: string]: unknown };

interface ApprovalAction<I> {
  name: string;
  description: string;
  input: z.ZodType<I>;
  /** What the model may fill in, when narrower than input. The fields it leaves out come from their defaults and the card. */
  proposal?: z.ZodType;
  permission: Permission | null; // null = any member (a held complete_task)
  deferred?: boolean;
  /** Builds the card from current data. Runs at proposal and again at approval. */
  validate(input: I): Promise<Card>;
  /** Calls the existing service method. Runs only after the tap. done, link and next, if returned, are shown to the user. from is the chat turn that proposed it. */
  apply(input: I, from: { conversationId: Types.ObjectId; messageId: Types.ObjectId }): Promise<ActionResult>;
}

const DAY = 86_400_000;
const actions = new Map<string, ApprovalAction<any>>(); // eslint-disable-line @typescript-eslint/no-explicit-any

/** The action catalogue: each entry becomes a deferred propose_<name> tool that only ever shows a card. */
export function defineApprovalAction<I>(a: ApprovalAction<I>) {
  actions.set(a.name, a);
  defineTool<I>({
    name: `propose_${a.name}`,
    description: `${a.description} Shows an approval card; nothing changes until the user approves it.`,
    input: (a.proposal ?? a.input) as z.ZodType<I>,
    permission: a.permission,
    level: "approval",
    deferred: a.deferred ?? true,
    run: (input, c) => propose(c, a.name, a.input.parse(input)),
  });
}

const WHATSAPP_FIELD_BUDGET = 4; // past this, typing it all into one WhatsApp message is worse than the app's form

export async function propose(c: ToolContext, name: string, input: unknown): Promise<ToolResult> {
  const card = await actions.get(name)!.validate(input);
  // WhatsApp can't fill a card in, so rather than send one that can't be approved there, the bot asks for everything once.
  if (c.channel === "whatsapp" && card.missing.length && card.missing.length <= WHATSAPP_FIELD_BUDGET) {
    return { content: `Not shown yet: on WhatsApp the user can't fill in the card. In your reply, ask for all of these in one message: ${card.missing.join(", ")}. Don't ask for anything else. Then propose again with their answers.` };
  }
  const [p] = await PendingActionModel.create([{
    userId: ctx().userId, conversationId: c.conversationId, messageId: c.messageId, toolName: name, input, card, expiresAt: new Date(Date.now() + DAY),
  }]);
  const missing = !card.missing.length ? ""
    : c.channel === "whatsapp" ? ` It needs ${card.missing.length} details, too many for one message, so tell the user to finish it in Veenix with the link sent.`
    : ` The user must fill in: ${card.missing.join(", ")}.`;
  return { content: `Shown to the user for approval. Not applied.${missing}`, display: { type: "card", actionId: String(p._id) } };
}

// ---- "apply" calls held for a tap (tools.ts decides when) ----

const HELD = "held:";
const cardOf = async (tool: ToolDef<unknown>, input: unknown): Promise<Card> => ({ ...(await tool.describe!(input)), changes: [], missing: [] });

setHold(async (c, tool, input, why) => {
  const [p] = await PendingActionModel.create([{
    userId: ctx().userId, conversationId: c.conversationId, messageId: c.messageId, toolName: HELD + tool.name, input,
    card: await cardOf(tool, input), expiresAt: new Date(Date.now() + DAY),
  }]);
  return { content: `Shown to the user for approval. Not applied. ${why} Tell them it's waiting for their tap.`, display: { type: "card", actionId: String(p._id) } };
});

/** The approval action for a held call: the tool's own card and run, in the chat turn that asked for it. */
function heldAction(p: { toolName: string; conversationId: Types.ObjectId; messageId: Types.ObjectId }): ApprovalAction<unknown> | undefined {
  const tool = p.toolName.startsWith(HELD) ? getTool(p.toolName.slice(HELD.length)) : undefined;
  if (tool?.level !== "apply") return undefined;
  return {
    name: tool.name, description: tool.description, input: tool.input, permission: tool.permission,
    validate: (input) => cardOf(tool, input),
    apply: async (input) => {
      const [m, conversation] = await Promise.all([
        AssistantMessageModel.findById(p.messageId).select("attachments").lean(),
        AssistantConversationModel.findById(p.conversationId).select("channel").lean(),
      ]);
      const c: ToolContext = { conversationId: p.conversationId, messageId: p.messageId, attachments: m?.attachments ?? [], channel: conversation?.channel as ToolContext["channel"] };
      return { done: (await tool.run(input, c)).content };
    },
  };
}

const tell = (conversationId: Types.ObjectId, note: string) => {
  changed({ kind: "assistant", userId: String(ctx().userId) });
  return addConversationNote(conversationId, note);
};

/** Only a tap gets here (a button handled by normal server code); no tool can call it. */
export async function approve(actionId: Types.ObjectId, edits: Record<string, unknown> = {}): Promise<{ status: "applied"; result: ActionResult }> {
  return tx(async () => {
    const c = ctx();
    const p = await PendingActionModel.findById(actionId).lean();
    if (!p) throw notFound("Action");
    if (!p.userId.equals(c.userId!)) throw forbidden("Only the person who asked can approve this");
    if (p.status !== "pending") throw rule("This was already handled");
    if (p.expiresAt < new Date()) throw rule("This expired. Ask the assistant again.");
    const a = actions.get(p.toolName) ?? heldAction(p);
    if (!a) throw rule("This action is no longer available");
    if (a.permission && !can(c.role as Role, a.permission)) throw forbidden();
    const parsed = a.input.safeParse(withEdits(p.input, p.card as Card, edits));
    if (!parsed.success) throw rule(parsed.error.issues[0]?.message ?? "Check the details");
    const card = await a.validate(parsed.data);
    if (card.missing.length) throw rule(`Fill in: ${card.missing.join(", ")}`);
    // Claimed first, so two taps can't both apply: the second transaction conflicts and then sees "applied".
    const claimed = await PendingActionModel.updateOne({ _id: actionId, status: "pending" }, { $set: { status: "applied", input: parsed.data, card } });
    if (claimed.modifiedCount === 0) throw rule("This was already handled");
    const result = await a.apply(parsed.data, { conversationId: p.conversationId, messageId: p.messageId });
    // An action may say what it made (done) and where it is now (link), for the card and the chat.
    await PendingActionModel.updateOne({ _id: actionId }, { $set: { result, ...(result.link ? { "card.link": result.link } : {}) } });
    await touch(p.conversationId, [...refsFromCall(p.toolName, parsed.data, ""), ...refsFromResult(result)]);
    await tell(p.conversationId, `The user approved: ${card.title}.${result.done ? ` ${result.done}` : ""} Result: ${JSON.stringify(result)}`);
    return { status: "applied" as const, result };
  });
}

export async function reject(actionId: Types.ObjectId) {
  await tx(async () => {
    const p = await PendingActionModel.findOneAndUpdate({ _id: actionId, userId: ctx().userId, status: "pending" }, { $set: { status: "rejected" } }).lean();
    if (!p) throw notFound("Action");
    await tell(p.conversationId, `The user rejected: ${(p.card as Card).title}.`);
  });
}

/** Reverses an applied tool call through its tool's undo, within 24 hours, once. */
export async function undoToolCall(toolCallId: Types.ObjectId) {
  await tx(async () => {
    const c = ctx();
    const call = await AssistantToolCallModel.findOne({ _id: toolCallId, userId: c.userId }).lean();
    if (!call?.undo) throw notFound("Change");
    if (call.undoneAt) throw rule("This was already undone");
    if (call.createdAt.getTime() < Date.now() - DAY) throw rule("Undo is only available for 24 hours. Open it in Veenix.");
    const tool = getTool(call.toolName);
    if (!tool?.undo) throw rule("This can't be undone here. Open it in Veenix.");
    if (tool.permission && !can(c.role as Role, tool.permission)) throw forbidden();
    const claimed = await AssistantToolCallModel.updateOne({ _id: toolCallId, undoneAt: null }, { $set: { undoneAt: new Date() } });
    if (claimed.modifiedCount === 0) throw rule("This was already undone");
    await tool.undo(call.undo as object);
    await tell(call.conversationId, `The user undid: ${call.result}`);
  });
}
