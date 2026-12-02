"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { platformAction } from "@/lib/api";
import { ORG_COOKIE } from "@/lib/session";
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

// US$ typed on the platform, sent as millionths. A blank or invalid amount goes through as NaN for the API to refuse.
const usdMicros = (formData: FormData, key: string) => Math.round(Number(str(formData, key) || NaN) * 1_000_000);

export async function setFirmAllowance(orgId: string, formData: FormData): Promise<ActionResult> {
  const r = await platformAction(`/firms/${orgId}/allowance`, { method: "PATCH", body: { allowanceMicros: usdMicros(formData, "allowance") } });
  revalidatePath("/platform/usage");
  return r;
}

export async function setOpenAiBudget(formData: FormData): Promise<ActionResult> {
  const budget = str(formData, "budget") === "" ? null : usdMicros(formData, "budget");
  const r = await platformAction("/settings", { method: "PATCH", body: { openaiMonthlyBudgetMicros: budget } });
  revalidatePath("/platform/usage");
  return r;
}

export async function retryJob(orgId: string, id: string): Promise<ActionResult> {
  const r = await platformAction(`/firms/${orgId}/jobs/${id}/retry`, { method: "POST" });
  revalidatePath("/platform/jobs");
  return r;
}

export async function postAnnouncement(formData: FormData): Promise<ActionResult> {
  const r = await platformAction("/announcements", { method: "POST", body: { text: str(formData, "text"), orgId: str(formData, "orgId") || null } });
  revalidatePath("/platform/announcements");
  return r;
}

export async function clearAnnouncement(id: string): Promise<ActionResult> {
  const r = await platformAction(`/announcements/${id}/clear`, { method: "POST" });
  revalidatePath("/platform/announcements");
  return r;
}

const orgCookie = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" } as const;

/** Starts a one-hour read-only session in the firm and opens its app. */
export async function startViewAs(orgId: string): Promise<ActionResult> {
  const r = await platformAction(`/firms/${orgId}/view-as`, { method: "POST" });
  if (!r.ok) return r;
  (await cookies()).set(ORG_COOKIE, orgId, orgCookie);
  redirect("/");
}

export async function exitViewAs(orgId: string): Promise<ActionResult> {
  const r = await platformAction(`/firms/${orgId}/view-as`, { method: "DELETE" });
  if (!r.ok) return r;
  (await cookies()).delete(ORG_COOKIE);
  redirect("/platform");
}

export const startFirmExport = async (orgId: string) => {
  const r = await platformAction(`/firms/${orgId}/export`, { method: "POST" });
  revalidatePath(`/platform/firms/${orgId}/export`);
  return r;
};
export const deleteFirm = async (orgId: string) => done(platformAction(`/firms/${orgId}/delete`, { method: "POST" }));
export const restoreFirm = async (orgId: string) => done(platformAction(`/firms/${orgId}/restore`, { method: "POST" }));
