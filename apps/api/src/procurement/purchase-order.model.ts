import { Schema, model } from "mongoose";
import { PO_MILESTONE_STATUSES, PO_STATUSES } from "@veenix/shared";
import { orgIdField, sen, senOrNull, tenantPlugin, text } from "../common/fields";

const { ObjectId } = Schema.Types;

// One payment to the vendor. A milestone can be paid in parts; each part stays on record.
const vendorPaymentSchema = new Schema(
  {
    amount: sen(),
    paidDate: { type: Date, required: true },
    method: { type: String, required: true },
    bankRef: text(),
    paidFrom: text(),
    recordedBy: { type: ObjectId, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// A vendor payment term, its vendor invoice and what's been paid against it, in one row.
const poMilestoneSchema = new Schema({
  seq: { type: Number, required: true },
  label: { type: String, required: true },
  pct: { type: Number, required: true },
  amount: sen(),
  status: { type: String, enum: PO_MILESTONE_STATUSES, default: "PENDING" },
  invoiceNo: text(),
  invoiceDate: { type: Date, default: null },
  invoicePath: text(),
  invoiceName: text(),
  paidAmount: senOrNull(), // total paid so far; the fields below describe the latest payment
  paidDate: { type: Date, default: null },
  method: text(),
  bankRef: text(),
  paidFrom: text(),
  payments: { type: [vendorPaymentSchema], default: [] },
});

const poSchema = new Schema(
  {
    orgId: orgIdField,
    code: { type: String, required: true },
    projectId: { type: ObjectId, required: true },
    rfqId: { type: ObjectId, default: null },
    vendorId: { type: ObjectId, required: true },
    description: { type: String, required: true },
    qty: { type: String, required: true },
    amount: sen(),
    issueDate: { type: Date, default: () => new Date() },
    deliveryBy: { type: Date, default: null },
    remarks: text(),
    status: { type: String, enum: PO_STATUSES, default: "ISSUED" },
    milestones: { type: [poMilestoneSchema], default: [] },
    cancelledAt: { type: Date, default: null },
    cancelReason: text(),
    cancelledBy: { type: ObjectId, default: null },
  },
  { collection: "purchase_orders", timestamps: true, optimisticConcurrency: true },
);
poSchema.index({ orgId: 1, code: 1 }, { unique: true });
// One live PO per package; a cancelled award stays on record beside the new one.
poSchema.index({ orgId: 1, rfqId: 1 }, { unique: true, name: "one_live_po_per_rfq", partialFilterExpression: { rfqId: { $type: "objectId" }, status: { $in: PO_STATUSES.filter((s) => s !== "CANCELLED") } } });
poSchema.index({ orgId: 1, projectId: 1 });
poSchema.index({ orgId: 1, vendorId: 1 });
poSchema.plugin(tenantPlugin, { projectField: "projectId" });
export const PurchaseOrderModel = model("PurchaseOrder", poSchema);
