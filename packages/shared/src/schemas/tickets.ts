import { z } from "zod";

export const raiseTicketInput = z.strictObject({
  description: z.string().trim().min(1, "Describe the problem").max(4000, "Keep it under 4,000 characters"),
  page: z.string().trim().max(300).default(""),
});
export const ticketReplyInput = z.strictObject({
  body: z.string().trim().min(1, "Write a reply").max(4000, "Keep it under 4,000 characters"),
});
export type RaiseTicketInput = z.infer<typeof raiseTicketInput>;
