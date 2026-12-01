import { z } from "zod";
import { createOrgInput } from "./org";

export const onboardFirmInput = createOrgInput.extend({
  ownerEmail: z.email({ error: "Enter the owner's email" }).transform((e) => e.toLowerCase()),
});
export type OnboardFirmInput = z.infer<typeof onboardFirmInput>;
