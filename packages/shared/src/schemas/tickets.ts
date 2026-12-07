import { z } from "zod";
import { objectId, uploadRef } from "./common";

export const TICKET_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const TICKET_CATEGORIES = ["leads", "projects", "quotations", "tasks", "vendors", "reports", "veenbot", "account", "other"] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

const text = z.string().trim().max(4000, "Keep it under 4,000 characters");
const attachments = z.array(uploadRef).max(5, "Attach at most 5 files").default([]);

export const raiseTicketInput = z.strictObject({
  subject: z.string().trim().max(120, "Keep the subject under 120 characters").default(""),
  category: z.enum(TICKET_CATEGORIES).default("other"),
  attachments,
  description: z.string().trim().min(1, "Describe the problem").max(4000, "Keep it under 4,000 characters"),
  page: z.string().trim().max(300).default(""),
  userAgent: z.string().trim().max(400).default(""),
});
export const ticketReplyInput = z.strictObject({
  body: text.min(1, "Write a reply"),
  attachments,
});
/** A member follows or mutes emails about one ticket. */
export const ticketNotifyInput = z.strictObject({ on: z.boolean() });
/** The operator's answer: a message, a status change, or both. The platform never sets a ticket back to open. */
export const platformReplyInput = z.strictObject({
  body: text.default(""),
  status: z.enum(["waiting", "resolved"]),
  attachments,
});
/** A note only the operators see: no email, no status change. */
export const ticketNoteInput = z.strictObject({ body: text.min(1, "Write a note"), attachments });
/** Triage: who owns it and how urgent it is. A field left out stays as it is; assigneeId null clears it. */
export const ticketPropertiesInput = z.strictObject({
  assigneeId: objectId.nullable().optional(),
  priority: z.enum(TICKET_PRIORITIES).optional(),
}).refine((v) => v.assigneeId !== undefined || v.priority !== undefined, "Nothing to change");
export type TicketNotifyInput = z.infer<typeof ticketNotifyInput>;
export type PlatformReplyInput = z.infer<typeof platformReplyInput>;
export type RaiseTicketInput = z.infer<typeof raiseTicketInput>;
export type TicketReplyInput = z.infer<typeof ticketReplyInput>;
export type TicketNoteInput = z.infer<typeof ticketNoteInput>;
export type TicketPropertiesInput = z.infer<typeof ticketPropertiesInput>;
