import { Schema, model, type InferSchemaType } from "mongoose";
import { orgIdField, tenantPlugin } from "../common/fields";

const messageSchema = new Schema(
  {
    side: { type: String, enum: ["firm", "platform"], required: true },
    authorId: { type: Schema.Types.ObjectId, required: true },
    authorName: { type: String, default: "" },
    body: { type: String, required: true },
    at: { type: Date, default: () => new Date() },
  },
  { _id: false },
);

const ticketSchema = new Schema(
  {
    orgId: orgIdField,
    number: { type: String, required: true },
    raisedBy: { type: Schema.Types.ObjectId, required: true },
    raisedByName: { type: String, default: "" },
    source: { type: String, enum: ["app", "veenbot"], required: true },
    conversationId: { type: Schema.Types.ObjectId, default: null },
    status: { type: String, enum: ["open", "waiting", "resolved"], default: "open" },
    // Captured when the ticket is raised and never changed.
    context: {
      page: { type: String, default: "" },
      appVersion: { type: String, default: "" },
      failedJobs: [{ _id: false, type: { type: String }, lastError: { type: String, default: null }, at: Date }],
    },
    messages: { type: [messageSchema], default: [] },
  },
  { collection: "tickets", timestamps: true },
);
ticketSchema.index({ orgId: 1, createdAt: -1 });
ticketSchema.plugin(tenantPlugin);
export type Ticket = InferSchemaType<typeof ticketSchema> & { _id: import("mongoose").Types.ObjectId; createdAt: Date };
export const TicketModel = model("Ticket", ticketSchema);
