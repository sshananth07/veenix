"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { PresignInput } from "@veenix/shared";
import { api, platformAction } from "@/lib/api";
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

// The browser uploads each file first; the form carries them as filesKey / filesName pairs.
function attachedFiles(formData: FormData) {
  const names = formData.getAll("filesName").map(String);
  return formData.getAll("filesKey").map((key, i) => ({ key: String(key), name: names[i] || "file" }));
}

export async function replyAsPlatform(orgId: string, id: string, formData: FormData): Promise<ActionResult> {
  return done(platformAction(`/firms/${orgId}/tickets/${id}/messages`, { method: "POST", body: { body: str(formData, "body"), status: str(formData, "status"), attachments: attachedFiles(formData) } }));
}

export async function addTicketNote(orgId: string, id: string, formData: FormData): Promise<ActionResult> {
  return done(platformAction(`/firms/${orgId}/tickets/${id}/notes`, { method: "POST", body: { body: str(formData, "body"), attachments: attachedFiles(formData) } }));
}

/** assigneeId "" clears the assignee. A field left out stays as it is. */
export async function setTicketProperties(orgId: string, id: string, input: { assigneeId?: string; priority?: string }): Promise<ActionResult> {
  const { assigneeId, ...rest } = input;
  return done(platformAction(`/firms/${orgId}/tickets/${id}/properties`, { method: "POST", body: { ...rest, ...(assigneeId !== undefined && { assigneeId: assigneeId || null }) } }));
}

export const presignPlatformUpload = async (orgId: string, input: PresignInput) =>
  api<{ key: string; url: string; contentType: string }>(`/platform/firms/${orgId}/uploads`, { method: "POST", body: input }, true);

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

const isAppPath = (p: string) => p.startsWith("/") && !p.startsWith("//") && !p.includes("\\") && !/\s/.test(p);

/** Starts a one-hour read-only session in the firm and opens its app, on `path` when given (a plain path inside the app, never another site). */
export async function startViewAs(orgId: string, path?: string): Promise<ActionResult> {
  const r = await platformAction(`/firms/${orgId}/view-as`, { method: "POST" });
  if (!r.ok) return r;
  (await cookies()).set(ORG_COOKIE, orgId, orgCookie);
  redirect(path && isAppPath(path) ? path : "/");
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
