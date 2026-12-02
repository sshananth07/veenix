import { z } from "zod";
import { objectId } from "./common";
import { createOrgInput } from "./org";

export const onboardFirmInput = createOrgInput.extend({
  ownerEmail: z.email({ error: "Enter the owner's email" }).transform((e) => e.toLowerCase()),
});
export type OnboardFirmInput = z.infer<typeof onboardFirmInput>;

const micros = z.int({ error: "Enter a whole amount" }).min(0, "Can't be negative").max(100_000_000_000);
/** A firm's monthly AI allowance, in US$ millionths. */
export const allowanceInput = z.strictObject({ allowanceMicros: micros });
/** The monthly OpenAI budget the 80% warning compares against; null for none. */
export const platformSettingsInput = z.strictObject({ openaiMonthlyBudgetMicros: micros.nullable() });
export type AllowanceInput = z.infer<typeof allowanceInput>;
export type PlatformSettingsInput = z.infer<typeof platformSettingsInput>;

/** A banner for every firm (orgId null) or one firm. Plain text. */
export const announcementInput = z.strictObject({
  text: z.string().trim().min(1, "Write the announcement").max(500, "Keep it under 500 characters"),
  orgId: objectId.nullable().default(null),
});
export type AnnouncementInput = z.infer<typeof announcementInput>;
