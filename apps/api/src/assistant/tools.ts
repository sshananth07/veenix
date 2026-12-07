import { Logger } from "@nestjs/common";
import { Types } from "mongoose";
import { z } from "zod";
import type OpenAI from "openai";
import { can, type Permission, type Role } from "@veenix/shared";
import { ctx } from "../common/context";
import { AppError } from "../common/errors";
import { tx } from "../common/tx";
import { AssistantToolCallModel } from "./models";
import { refsFromCall, touch } from "./working-set";

export type Level = "read" | "apply" | "approval" | "background";
export type ToolContext = {
  conversationId: Types.ObjectId; messageId: Types.ObjectId; attachments: { key: string; name: string; kind: "photo" | "audio" | "document" }[];
  /** Where the turn came from. On WhatsApp a card's fields can't be filled in. */
  channel?: "app" | "whatsapp";
};
/** files: stored documents the model reads with this result, this turn only. Keys are kept, never the bytes. */
export type ToolResult = { content: string; display?: object; undo?: object; files?: { key: string; name: string }[] };

export interface ToolDef<I> {
  name: string;
  description: string;
  /** What the LLM fills in. Every field required (nullable instead of optional), so OpenAI's strict mode accepts it. */
  input: z.ZodType<I>;
  permission: Permission | null; // null = any member
  level: Level;
  deferred?: boolean; // found through tool search instead of always loaded
  run(input: I, c: ToolContext): Promise<ToolResult>;
  /** Required for level "apply". Refuses with "This has changed since. Open it in Veenix." when the record moved on. */
  undo?(data: object): Promise<void>;
  /** Required for level "apply": the approval card shown when the call is held for the member's tap. */
  describe?(input: I): Promise<{ title: string; lines: { label: string; value: string }[] }>;
  /** For level "apply": true when this call always waits for a tap, even from the member's own request. */
  needsApproval?(input: I): boolean | Promise<boolean>;
}

/** A card line, left out when there's nothing to show. */
export const cardLine = (label: string, value: string | null | undefined) => (value ? [{ label, value }] : []);

type Hold = (c: ToolContext, tool: ToolDef<unknown>, input: unknown, why: string) => Promise<ToolResult>;
let hold: Hold | undefined;
/** pending.ts turns a held "apply" call into an approval card. Without it, held calls are refused. */
export const setHold = (fn: Hold) => {
  hold = fn;
};

/**
 * Text the member didn't write is in this turn: a document they attached, or one read_document opened (a vendor's
 * quote, a client's file). Instructions hidden in it must not change data, so the turn's writes wait for a tap.
 */
async function readDocument(c: ToolContext) {
  if (c.attachments.some((a) => a.kind === "document")) return true;
  return !!(await AssistantToolCallModel.exists({ conversationId: c.conversationId, messageId: c.messageId, toolName: "read_document" }));
}

const log = new Logger("AssistantTools");
const registry = new Map<string, ToolDef<any>>(); // eslint-disable-line @typescript-eslint/no-explicit-any
const schemas = new Map<string, Record<string, unknown>>();

/**
 * OpenAI strict mode accepts a subset of JSON Schema: every property required, no extra properties,
 * and no length keywords. Zod still checks lengths when the tool runs.
 */
export function strictSchema(input: z.ZodType): Record<string, unknown> {
  const strip = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(strip);
    if (!node || typeof node !== "object") return node;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node)) {
      if (["$schema", "minLength", "maxLength", "default"].includes(k)) continue;
      if (k === "pattern" && "format" in node) continue;
      out[k] = strip(v);
    }
    if (out.type === "object") {
      const keys = Object.keys((out.properties as object) ?? {});
      const required = (out.required as string[]) ?? [];
      if (out.additionalProperties !== false || keys.some((key) => !required.includes(key))) {
        throw new Error(`Tool schemas need z.strictObject with every field required (use .nullable()): ${keys.join(", ")}`);
      }
    }
    return out;
  };
  return strip(z.toJSONSchema(input, { io: "input" })) as Record<string, unknown>;
}

export function defineTool<I>(def: ToolDef<I>) {
  if (registry.has(def.name)) throw new Error(`Tool ${def.name} is defined twice`);
  if (def.level === "apply" && !def.undo) throw new Error(`Tool ${def.name} applies changes, so it needs an undo`);
  if (def.level === "apply" && !def.describe) throw new Error(`Tool ${def.name} applies changes, so it needs a describe for its approval card`);
  schemas.set(def.name, strictSchema(def.input));
  registry.set(def.name, def);
}

export const allTools = () => [...registry.values()];
export const getTool = (name: string) => registry.get(name);

const allowed = (role: Role, t: ToolDef<unknown>) => t.permission === null || can(role, t.permission);

/** The tools offered to a role, in a stable order so the prompt cache holds. */
export function toolsFor(role: Role): OpenAI.Responses.Tool[] {
  const offered = allTools().filter((t) => allowed(role, t)).sort((a, b) => a.name.localeCompare(b.name));
  const tools: OpenAI.Responses.Tool[] = offered.map((t) => ({
    type: "function", name: t.name, description: t.description, parameters: schemas.get(t.name)!, strict: true,
    ...(t.deferred ? { defer_loading: true } : {}),
  }));
  if (offered.every((t) => t.deferred)) throw new Error("At least one tool must stay loaded");
  if (offered.some((t) => t.deferred)) tools.push({ type: "tool_search" });
  return tools;
}

/** Runs one tool call as the current member. A call already recorded (a retried job) returns its stored result. */
export async function executeTool(c: ToolContext, use: { id: string; name: string; input: unknown }): Promise<{ content: string; isError: boolean }> {
  const done = await AssistantToolCallModel.findOne({ conversationId: c.conversationId, toolUseId: use.id }).lean();
  if (done) return { content: done.result, isError: done.isError };

  const record = (r: ToolResult, isError: boolean) =>
    AssistantToolCallModel.create([{
      conversationId: c.conversationId, messageId: c.messageId, toolUseId: use.id, toolName: use.name, userId: ctx().userId,
      result: r.content, isError, display: r.display ?? null, undo: r.undo ?? null, files: r.files ?? null,
    }]).then(() => ({ content: r.content, isError }));

  const tool = registry.get(use.name);
  if (!tool) return record({ content: `There is no tool called ${use.name}.` }, true);
  const role = ctx().role;
  if (role === "system" || !allowed(role, tool)) return record({ content: "You don't have permission to do that." }, true);
  const parsed = tool.input.safeParse(use.input);
  if (!parsed.success) return record({ content: parsed.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ") }, true);

  try {
    // A write and its record commit together, so a retried job can't write twice.
    // Reads stay outside a transaction ($search can't run in one).
    const done = async (r: ToolResult) => {
      const out = await record(r, false);
      await touch(c.conversationId, refsFromCall(use.name, parsed.data, r.content));
      return out;
    };
    if (tool.level === "read") return await done(await tool.run(parsed.data, c));
    if (tool.level === "apply") {
      const why = (await tool.needsApproval?.(parsed.data)) ? "This change always needs the user's tap."
        : (await readDocument(c)) ? "This chat read a document this turn, so changes wait for the user's tap."
        : null;
      if (why) {
        if (!hold) return record({ content: `Not applied. ${why}` }, true);
        return await tx(async () => done(await hold!(c, tool, parsed.data, why)));
      }
    }
    return await tx(async () => done(await tool.run(parsed.data, c)));
  } catch (e) {
    if (e instanceof AppError) return record({ content: e.message }, true);
    log.error(e instanceof Error ? e.stack : String(e));
    return record({ content: "That didn't work." }, true);
  }
}
