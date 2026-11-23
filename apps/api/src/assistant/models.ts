import { Schema, model } from "mongoose";
import { orgIdField, tenantPlugin } from "../common/fields";

const { ObjectId, Mixed } = Schema.Types;

// No projectField on these: a WhatsApp conversation has no project, and the plugin's scope filter would hide it. Every query filters by userId.
const conversationSchema = new Schema(
  {
    orgId: orgIdField,
    userId: { type: ObjectId, required: true },
    channel: { type: String, enum: ["app", "whatsapp"], required: true },
    projectId: { type: ObjectId, default: null },
    title: { type: String, default: "New chat" }, // the first message, shortened
    lastMessageAt: { type: Date, default: () => new Date() },
    notes: { type: [String], default: [] }, // server-written facts for the next turn's context (approvals and undos)
    // Records VeenBot found, proposed or changed here, most recent first (working-set.ts). Outlives the history window.
    workingSet: { type: [{ _id: false, kind: { type: String, required: true }, id: { type: ObjectId, required: true }, usedAt: { type: Date, required: true } }], default: [] },
  },
  { collection: "assistant_conversations", timestamps: true },
);
// In the app a user keeps many chats (history, search, delete); WhatsApp is one thread per user.
conversationSchema.index({ orgId: 1, userId: 1, lastMessageAt: -1 });
conversationSchema.index({ orgId: 1, userId: 1 }, { unique: true, partialFilterExpression: { channel: "whatsapp" } });
conversationSchema.plugin(tenantPlugin);
export const AssistantConversationModel = model("AssistantConversation", conversationSchema);

const attachmentSchema = new Schema({ key: { type: String, required: true }, name: { type: String, required: true }, kind: { type: String, enum: ["photo", "audio", "document"], required: true }, removedAt: { type: Date, default: null } }, { _id: false }); // removedAt: raw audio deleted after 90 days

/**
 * Append-only. `items` holds Responses API input or output items exactly as sent or returned
 * (reasoning items carry encrypted content that must be replayed unchanged).
 * role: "user" is what the person sent, "context" the server's context message, "assistant" one model response, "tool" the results for it.
 */
const messageSchema = new Schema(
  {
    orgId: orgIdField,
    conversationId: { type: ObjectId, required: true },
    role: { type: String, enum: ["user", "context", "assistant", "tool"], required: true },
    text: { type: String, default: "" }, // what the person typed, or the reply shown to them
    items: { type: [Mixed], default: [] },
    transcript: { type: String, default: null },
    attachments: { type: [attachmentSchema], default: [] },
    sourceEventId: { type: String, default: null },
    page: { type: Mixed, default: null }, // for "user": the app page it was sent from (AssistantPageInput), ids only
    turnOf: { type: ObjectId, default: null }, // the user message this belongs to
    stop: { type: String, default: null }, // for "assistant": why the response ended ("completed", "incomplete:max_output_tokens", "refusal")
  },
  { collection: "assistant_messages", timestamps: { createdAt: true, updatedAt: false } },
);
messageSchema.index({ orgId: 1, conversationId: 1, _id: -1 });
messageSchema.plugin(tenantPlugin);
export const AssistantMessageModel = model("AssistantMessage", messageSchema);

const toolCallSchema = new Schema(
  {
    orgId: orgIdField,
    conversationId: { type: ObjectId, required: true },
    messageId: { type: ObjectId, required: true }, // the user message whose turn made the call
    toolUseId: { type: String, required: true },
    toolName: { type: String, required: true },
    result: { type: String, required: true },
    isError: { type: Boolean, default: false },
    display: { type: Mixed, default: null },
    undo: { type: Mixed, default: null },
    undoneAt: { type: Date, default: null },
    userId: { type: ObjectId, default: null },
    files: { type: Mixed, default: null }, // { key, name }[]: documents the result carries; turned into file input on the turn it ran
  },
  { collection: "assistant_tool_calls", timestamps: { createdAt: true, updatedAt: false } },
);
toolCallSchema.index({ orgId: 1, conversationId: 1, toolUseId: 1 }, { unique: true });
toolCallSchema.plugin(tenantPlugin);
export const AssistantToolCallModel = model("AssistantToolCall", toolCallSchema);

/** An action the assistant proposed. Nothing changes until its creator taps Approve. */
const pendingActionSchema = new Schema(
  {
    orgId: orgIdField,
    userId: { type: ObjectId, required: true },
    conversationId: { type: ObjectId, required: true },
    messageId: { type: ObjectId, required: true },
    toolName: { type: String, required: true },
    input: { type: Mixed, required: true },
    card: { type: Mixed, required: true },
    status: { type: String, enum: ["pending", "applied", "rejected"], default: "pending" },
    expiresAt: { type: Date, required: true },
    result: { type: Mixed, default: null },
  },
  { collection: "pending_actions", timestamps: true },
);
pendingActionSchema.index({ orgId: 1, conversationId: 1 });
pendingActionSchema.plugin(tenantPlugin);
export const PendingActionModel = model("PendingAction", pendingActionSchema);

/** One paid AI call: what it cost by our price table and the vendor's own token counts, so spend can be read back later. */
const aiUsageSchema = new Schema(
  {
    orgId: orgIdField,
    model: { type: String, required: true },
    micros: { type: Number, required: true }, // US$ millionths, as the daily cap counts them
    usage: { type: Mixed, required: true }, // the vendor's usage object, as returned
  },
  { collection: "ai_usage", timestamps: { createdAt: true, updatedAt: false } },
);
aiUsageSchema.index({ orgId: 1, createdAt: -1 });
aiUsageSchema.plugin(tenantPlugin);
export const AiUsageModel = model("AiUsage", aiUsageSchema);
