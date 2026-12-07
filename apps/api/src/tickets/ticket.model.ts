import { Schema, model, type InferSchemaType } from "mongoose";
import { TICKET_CATEGORIES, TICKET_PRIORITIES } from "@veenix/shared";
import { orgIdField, tenantPlugin } from "../common/fields";

const attachmentSchema = new Schema({ key: { type: String, required: true }, name: { type: String, required: true } }, { _id: false });

const messageSchema = new Schema(
  {
    side: { type: String, enum: ["firm", "platform"], required: true },
    authorId: { type: Schema.Types.ObjectId, required: true },
    authorName: { type: String, default: "" },
    body: { type: String, required: true },
    at: { type: Date, default: () => new Date() },
    attachments: { type: [attachmentSchema], default: [] },
  },
  { _id: false },
);

/** Only operators ever read these: they live apart from messages so no firm-facing path can return them. */
const noteSchema = new Schema(
  {
    authorId: { type: Schema.Types.ObjectId, required: true },
    authorName: { type: String, default: "" },
    body: { type: String, required: true },
    at: { type: Date, default: () => new Date() },
    attachments: { type: [attachmentSchema], default: [] },
  },
  { _id: false },
);

/** What happened besides messages. assigned: from/to are operator names; status and priority: the values. */
const eventSchema = new Schema(
  {
    type: { type: String, enum: ["raised", "status", "assigned", "priority"], required: true },
    at: { type: Date, default: () => new Date() },
    actorId: { type: Schema.Types.ObjectId, required: true },
    actorName: { type: String, default: "" },
    side: { type: String, enum: ["firm", "platform"], default: null }, // older events have none
    from: { type: String, default: null },
    to: { type: String, default: null },
  },
  { _id: false },
);

const ticketSchema = new Schema(
  {
    orgId: orgIdField,
    number: { type: String, required: true },
    raisedBy: { type: Schema.Types.ObjectId, required: true },
    raisedByName: { type: String, default: "" },
    subject: { type: String, default: "" }, // empty on tickets VeenBot raised: the list falls back to the first line
    category: { type: String, enum: [...TICKET_CATEGORIES], default: "other" },
    source: { type: String, enum: ["app", "veenbot"], required: true },
    conversationId: { type: Schema.Types.ObjectId, default: null },
    status: { type: String, enum: ["open", "waiting", "resolved"], default: "open" },
    priority: { type: String, enum: [...TICKET_PRIORITIES], default: "normal" },
    assigneeId: { type: Schema.Types.ObjectId, default: null }, // an operator
    assigneeName: { type: String, default: "" },
    // Captured when the ticket is raised and never changed.
    context: {
      page: { type: String, default: "" },
      appVersion: { type: String, default: "" },
      browser: { type: String, default: "" },
      os: { type: String, default: "" },
      failedJobs: [{ _id: false, type: { type: String }, lastError: { type: String, default: null }, at: Date }],
    },
    // Emailed: the raiser, anyone who replied, and followers, minus anyone who muted.
    followers: { type: [Schema.Types.ObjectId], default: [] },
    muted: { type: [Schema.Types.ObjectId], default: [] },
    messages: { type: [messageSchema], default: [] },
    notes: { type: [noteSchema], default: [] },
    events: { type: [eventSchema], default: [] },
  },
  { collection: "tickets", timestamps: true },
);
ticketSchema.index({ orgId: 1, createdAt: -1 });
ticketSchema.plugin(tenantPlugin);
export type Ticket = InferSchemaType<typeof ticketSchema> & { _id: import("mongoose").Types.ObjectId; createdAt: Date };
export const TicketModel = model("Ticket", ticketSchema);
