import { Schema, model } from "mongoose";

// Not under the tenant plugin: it records platform requests across organizations and outlives a deleted one.
const platformAuditSchema = new Schema(
  {
    actorId: { type: Schema.Types.ObjectId, required: true },
    method: { type: String, required: true },
    path: { type: String, required: true },
    orgId: { type: Schema.Types.ObjectId, default: null },
    at: { type: Date, default: () => new Date() },
  },
  { collection: "platform_audit", versionKey: false },
);
platformAuditSchema.index({ at: -1 });
export const PlatformAuditModel = model("PlatformAudit", platformAuditSchema);
