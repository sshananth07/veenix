import { Schema, model } from "mongoose";
import { INVOICE_STATUSES } from "@veenix/shared";
import { orgIdField, sen, tenantPlugin, text } from "../common/fields";

export const einvoiceSchema = new Schema(
  {
    status: { type: String, enum: ["NOT_SUBMITTED", "SUBMITTED", "VALID", "INVALID", "CANCELLED"], default: "NOT_SUBMITTED" },
    environment: { type: String, enum: ["preprod", "prod", null], default: null }, // where it was submitted
    submissionUid: text(),
    uuid: text(),
    longId: text(),
    validatedAt: { type: Date, default: null },
    errors: { type: [String], default: null }, // readable lines: ours or LHDN's
  },
  { _id: false, suppressReservedKeysWarning: true },
);

// One payment from the client. Reversing keeps the row (marked reversed) so the history stays readable.
const paymentSchema = new Schema(
  {
    amount: sen(), // SST included
    receivedAt: { type: Date, required: true },
    method: { type: String, required: true },
    reference: text(),
    recordedBy: { type: Schema.Types.ObjectId, default: null },
    recordedByName: text(),
    reversedAt: { type: Date, default: null },
    reversedBy: { type: Schema.Types.ObjectId, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

const invoiceSchema = new Schema(
  {
    orgId: orgIdField,
    code: { type: String, required: true },
    projectId: { type: Schema.Types.ObjectId, required: true },
    milestoneId: { type: Schema.Types.ObjectId, required: true },
    invoiceDate: { type: Date, default: () => new Date() },
    dueDate: { type: Date, default: null },
    amount: sen(), // before SST
    sstAmount: sen(),
    sstBps: { type: Number, required: true }, // the rate sstAmount was split at
    status: { type: String, enum: INVOICE_STATUSES, default: "ISSUED" },
    payments: { type: [paymentSchema], default: [] },
    einvoice: { type: einvoiceSchema, default: () => ({}) },
    snapshot: { type: new Schema({ key: String, sha256: String }, { _id: false }), default: null },
    voidedAt: { type: Date, default: null },
    voidReason: text(),
    voidedBy: { type: Schema.Types.ObjectId, default: null },
    creditNoteId: { type: Schema.Types.ObjectId, default: null },
  },
  { collection: "invoices", timestamps: true },
);
invoiceSchema.index({ orgId: 1, code: 1 }, { unique: true });
// One live invoice per milestone; voided ones stay on record beside it.
const LIVE = INVOICE_STATUSES.filter((st) => st !== "VOID");
invoiceSchema.index({ orgId: 1, milestoneId: 1 }, { unique: true, name: "one_live_invoice_per_milestone", partialFilterExpression: { status: { $in: LIVE } } });
invoiceSchema.index({ orgId: 1, projectId: 1 });
invoiceSchema.plugin(tenantPlugin, { projectField: "projectId" });
export const InvoiceModel = model("Invoice", invoiceSchema);
