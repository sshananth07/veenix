import { Schema, model } from "mongoose";

// One document for the whole platform, not under the tenant plugin. In ops/ so firm code (the spend check) can read it
// without depending on the platform module.
const platformSettingsSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: "global" },
    openaiMonthlyBudgetMicros: { type: Number, default: null }, // US$ millionths; null = no budget, no warning
  },
  { collection: "platform_settings", timestamps: true },
);
export const PlatformSettingsModel = model("PlatformSettings", platformSettingsSchema);

export const platformSettings = () => PlatformSettingsModel.findOne({ key: "global" }).lean();
