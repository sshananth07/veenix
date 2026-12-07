import { z } from "zod";
import { TicketsService } from "../tickets/tickets.service";
import { AssistantMessageModel } from "./models";
import { defineApprovalAction, type Card } from "./pending";

const tickets = new TicketsService();

defineApprovalAction({
  name: "report_issue",
  description:
    "Report a problem with Veenix or VeenBot to the Veenix team, as a support ticket. Use it when the user says something in Veenix isn't working, " +
    "is broken or wrong, or asks to report or complain about the app. Not for problems with their own projects, clients or vendors. " +
    "Write description from the user's words: what they were doing and what went wrong, including any error they quoted. Null if they haven't said what's wrong.",
  input: z.strictObject({ description: z.string().trim().min(1).max(4000).nullable() }),
  permission: "ticket:raise",
  deferred: false,
  validate: async ({ description }) => ({
    title: "Report a problem to Veenix",
    lines: [],
    changes: [],
    missing: description ? [] : ["What went wrong"],
    inputs: [{ key: "description", label: "What went wrong?", kind: "text", value: description, hint: "What you were doing and what happened", ...(description ? { from: "your message" } : {}) }],
    link: "/support",
  }) satisfies Card,
  apply: async ({ description }, from) => {
    // The page the message was sent from, as the Help link records it. WhatsApp has none.
    const m = await AssistantMessageModel.findById(from.messageId).select("page").lean();
    const { id, number } = await tickets.create({
      description: description!, page: (m?.page as { path?: string } | null)?.path ?? "", source: "veenbot", conversationId: from.conversationId,
    });
    return { ticketId: id, done: `Sent to the Veenix team as ${number}.`, link: `/support/${id}` };
  },
});
