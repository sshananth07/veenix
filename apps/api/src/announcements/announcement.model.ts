import { Schema, model } from "mongoose";

// Not under the tenant plugin: the platform writes one row for all firms (orgId null) or for one. Firm code filters by
// its own orgId. Cleared rows are kept, not deleted.
const announcementSchema = new Schema(
  {
    text: { type: String, required: true },
    orgId: { type: Schema.Types.ObjectId, default: null },
    createdBy: { type: Schema.Types.ObjectId, required: true },
    clearedAt: { type: Date, default: null },
  },
  { collection: "announcements", timestamps: true },
);
announcementSchema.index({ clearedAt: 1, orgId: 1 });
export const AnnouncementModel = model("Announcement", announcementSchema);
