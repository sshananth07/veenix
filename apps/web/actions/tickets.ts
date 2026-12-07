"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { apiAction } from "@/lib/api";
import { str, type ActionResult } from "@/lib/actionResult";

/** Files the form uploaded straight to storage: filesKey and filesName come in pairs. */
const files = (formData: FormData) => formData.getAll("filesKey").map((key, i) => ({ key: String(key), name: String(formData.getAll("filesName")[i] || "file") }));

export async function raiseTicket(formData: FormData): Promise<ActionResult> {
  const r = await apiAction("/tickets", {
    method: "POST",
    body: { subject: str(formData, "subject"), category: str(formData, "category") || "other", description: str(formData, "description"), attachments: files(formData), page: str(formData, "page"), userAgent: (await headers()).get("user-agent") ?? "" },
  });
  revalidatePath("/support");
  return r;
}

export async function resolveTicket(id: string): Promise<ActionResult> {
  const r = await apiAction(`/tickets/${id}/resolve`, { method: "POST" });
  revalidatePath(`/support/${id}`);
  revalidatePath("/support");
  return r;
}

export async function replyToTicket(id: string, formData: FormData): Promise<ActionResult> {
  const r = await apiAction(`/tickets/${id}/messages`, { method: "POST", body: { body: str(formData, "body"), attachments: files(formData) } });
  revalidatePath(`/support/${id}`);
  return r;
}

export async function setTicketNotifications(id: string, on: boolean): Promise<ActionResult> {
  const r = await apiAction(`/tickets/${id}/notifications`, { method: "POST", body: { on } });
  revalidatePath(`/support/${id}`);
  return r;
}
