"use server";

import { revalidatePath } from "next/cache";
import { apiAction } from "@/lib/api";
import { str, type ActionResult } from "@/lib/actionResult";

export async function raiseTicket(formData: FormData): Promise<ActionResult> {
  const r = await apiAction("/tickets", { method: "POST", body: { description: str(formData, "description"), page: str(formData, "page") } });
  revalidatePath("/support");
  return r;
}

export async function replyToTicket(id: string, formData: FormData): Promise<ActionResult> {
  const r = await apiAction(`/tickets/${id}/messages`, { method: "POST", body: { body: str(formData, "body") } });
  revalidatePath(`/support/${id}`);
  return r;
}
