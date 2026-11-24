import { z } from "zod";
import { objectId, optText, uploadRef } from "./common";

export const voInput = z.strictObject({
  title: z.string().trim().min(1, "Give the variation a short title").max(200),
  description: z.string().trim().min(1, "Describe the additional work").max(4000),
  reason: optText(120),
  raisedBy: optText(120),
  // Priced like a quotation line: what it costs the firm, and the price to the client before SST (cost plus markup).
  cost: z.int({ error: "Enter what this variation costs you (0 if nothing)" }).min(0, "The cost can't be negative"),
  price: z.int({ error: "Enter the price to the client" }).positive("Enter the price to the client"),
  bomItemId: objectId.nullable().default(null),
  programmeImpact: optText(500),
  file: uploadRef.nullable().default(null),
});
export type VoInput = z.infer<typeof voInput>;
export const voSignedInput = z.strictObject({ signedBy: optText(120) });
/** Why the client rejected it, or why it was withdrawn. */
export const voCloseInput = z.strictObject({ reason: optText(500) });
