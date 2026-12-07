import { Schema, model } from "mongoose";
import { orgIdField, sen, tenantPlugin, text } from "../common/fields";
import { einvoiceSchema } from "./invoice.model";

// Reverses one voided invoice in full: same amount and SST. Numbered CN-YYYY-NNNN, never deleted.
const creditNoteSchema = new Schema(
  {
    orgId: orgIdField,
    code: { type: String, required: true },
    projectId: { type: Schema.Types.ObjectId, required: true },
    milestoneId: { type: Schema.Types.ObjectId, required: true },
    invoiceId: { type: Schema.Types.ObjectId, required: true },
    reason: text(),
    issuedAt: { type: Date, default: () => new Date() },
    amount: sen(), // before SST
    sstAmount: sen(),
    sstBps: { type: Number, required: true },
    einvoice: { type: einvoiceSchema, default: () => ({}) },
    snapshot: { type: new Schema({ key: String, sha256: String }, { _id: false }), default: null },
  },
  { collection: "creditNotes", timestamps: true },
);
creditNoteSchema.index({ orgId: 1, code: 1 }, { unique: true });
creditNoteSchema.index({ orgId: 1, invoiceId: 1 }, { unique: true }); // one credit note per invoice
creditNoteSchema.index({ orgId: 1, projectId: 1 });
creditNoteSchema.plugin(tenantPlugin, { projectField: "projectId" });
export const CreditNoteModel = model("CreditNote", creditNoteSchema);
