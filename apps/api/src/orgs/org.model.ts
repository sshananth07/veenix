import { Schema, model, type InferSchemaType } from "mongoose";
import { ctx } from "../common/context";

const orgSchema = new Schema(
  {
    companyName: { type: String, required: true },
    companyReg: { type: String, default: "" },
    companyAddress: { type: String, default: "" },
    companyPhone: { type: String, default: "" },
    logoPath: { type: String, default: null },
    bankName: { type: String, default: "" },
    bankAccountName: { type: String, default: "" },
    bankAccount: { type: String, default: "" },
    swiftCode: { type: String, default: null },
    defaultMarkupPct: { type: Number, default: 40 },
    minMarkupPct: { type: Number, default: 20 },
    sstBps: { type: Number, default: 800 },
    aiAllowanceMicros: { type: Number, default: 20_000_000 }, // US$20 of AI a month; the operator sets it
    einvoice: { type: Schema.Types.Mixed, default: null }, // plan 10
    status: { type: String, enum: ["active", "suspended", "deleting"], default: "active" },
    deleteAt: { type: Date, default: null },
    deleteRequestedBy: { type: Schema.Types.ObjectId, default: null }, // the operator, for the purge's audit row
    createdBy: { type: Schema.Types.ObjectId, required: true },
  },
  { collection: "organizations", timestamps: true },
);
export type Org = InferSchemaType<typeof orgSchema> & { _id: import("mongoose").Types.ObjectId };
export const OrgModel = model("Organization", orgSchema);

export async function loadOrg(): Promise<Org> {
  const org = await OrgModel.findById(ctx().orgId).lean();
  if (!org) throw new Error("Organization missing for the current context");
  return org as Org;
}
