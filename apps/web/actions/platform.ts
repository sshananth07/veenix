"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { platformAction } from "@/lib/api";
import { ORG_COOKIE } from "@/lib/session";
import { str, type ActionResult } from "@/lib/actionResult";

async function done(r: Promise<ActionResult>) {
  const result = await r;
  revalidatePath("/platform", "layout");
  return result;
}

export const onboardFirm = async (formData: FormData) =>
  done(platformAction("/firms", { method: "POST", body: { companyName: str(formData, "companyName"), ownerEmail: str(formData, "ownerEmail") } }));
export const resendOwnerInvite = async (orgId: string) => done(platformAction(`/firms/${orgId}/resend-invite`, { method: "POST" }));
export const suspendFirm = async (orgId: string) => done(platformAction(`/firms/${orgId}/suspend`, { method: "POST" }));
export const reactivateFirm = async (orgId: string) => done(platformAction(`/firms/${orgId}/reactivate`, { method: "POST" }));

export async function replyAsPlatform(orgId: string, id: string, formData: FormData): Promise<ActionResult> {
  return done(platformAction(`/firms/${orgId}/tickets/${id}/messages`, { method: "POST", body: { body: str(formData, "body"), status: str(formData, "status") } }));
}

// US$ typed on the platform, sent as millionths. A blank or invalid amount goes through as NaN for the API to refuse.
const usdMicros = (formData: FormData, key: string) => Math.round(Number(str(formData, key) || NaN) * 1_000_000);

export async function setFirmAllowance(orgId: string, formData: FormData): Promise<ActionResult> {
  return done(platformAction(`/firms/${orgId}/allowance`, { method: "PATCH", body: { allowanceMicros: usdMicros(formData, "allowance") } }));
}

export async function setOpenAiBudget(formData: FormData): Promise<ActionResult> {
  const budget = str(formData, "budget") === "" ? null : usdMicros(formData, "budget");
  return done(platformAction("/settings", { method: "PATCH", body: { openaiMonthlyBudgetMicros: budget } }));
}

export async function retryJob(orgId: string, id: string): Promise<ActionResult> {
  return done(platformAction(`/firms/${orgId}/jobs/${id}/retry`, { method: "POST" }));
}

export async function postAnnouncement(formData: FormData): Promise<ActionResult> {
  return done(platformAction("/announcements", { method: "POST", body: { text: str(formData, "text"), orgId: str(formData, "orgId") || null } }));
}

export async function clearAnnouncement(id: string): Promise<ActionResult> {
  return done(platformAction(`/announcements/${id}/clear`, { method: "POST" }));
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
  redirect(`/platform/firms/${orgId}`);
}

export const startFirmExport = async (orgId: string) => done(platformAction(`/firms/${orgId}/export`, { method: "POST" }));
export const deleteFirm = async (orgId: string) => done(platformAction(`/firms/${orgId}/delete`, { method: "POST" }));
export const restoreFirm = async (orgId: string) => done(platformAction(`/firms/${orgId}/restore`, { method: "POST" }));
