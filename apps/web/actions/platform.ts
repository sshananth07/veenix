"use server";

import { revalidatePath } from "next/cache";
import { platformAction } from "@/lib/api";
import { str, type ActionResult } from "@/lib/actionResult";

async function done(r: Promise<ActionResult>) {
  const result = await r;
  revalidatePath("/platform");
  return result;
}

export const onboardFirm = async (formData: FormData) =>
  done(platformAction("/firms", { method: "POST", body: { companyName: str(formData, "companyName"), ownerEmail: str(formData, "ownerEmail") } }));
export const resendOwnerInvite = async (orgId: string) => done(platformAction(`/firms/${orgId}/resend-invite`, { method: "POST" }));
export const suspendFirm = async (orgId: string) => done(platformAction(`/firms/${orgId}/suspend`, { method: "POST" }));
export const reactivateFirm = async (orgId: string) => done(platformAction(`/firms/${orgId}/reactivate`, { method: "POST" }));

export async function replyAsPlatform(orgId: string, id: string, formData: FormData): Promise<ActionResult> {
  const r = await platformAction(`/firms/${orgId}/tickets/${id}/messages`, { method: "POST", body: { body: str(formData, "body"), status: str(formData, "status") } });
  revalidatePath("/platform/tickets", "layout");
  return r;
}
