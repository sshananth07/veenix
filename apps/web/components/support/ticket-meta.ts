import type { TicketCategory, TicketStatus } from "@veenix/shared";

export const CATEGORY_LABEL: Record<TicketCategory, string> = {
  leads: "Leads", projects: "Projects", quotations: "Quotations & invoices", tasks: "Tasks", vendors: "Vendors & RFQs",
  reports: "Reports", veenbot: "VeenBot", account: "Account & settings", other: "Something else",
};

/** Members' wording. Open means the Veenix team has it; waiting means the ball is with the member. */
export const MEMBER_STATUS: Record<TicketStatus, { label: string; dot: string; text: string }> = {
  open: { label: "Open", dot: "bg-sky-500", text: "text-sky-900" },
  waiting: { label: "Needs your reply", dot: "bg-amber-500", text: "text-amber-900" },
  resolved: { label: "Resolved", dot: "bg-emerald-500", text: "text-emerald-900" },
};
