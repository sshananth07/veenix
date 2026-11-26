"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ApiError, api, apiAction } from "@/lib/api";
import { parseAddress } from "@/lib/address";
import { BAD_AMOUNT, date, fail, fileRef, money, optStr, str, type ActionResult } from "@/lib/actionResult";

/** Starts a project without a lead, then opens it. */
export async function createProject(formData: FormData): Promise<ActionResult> {
  let projectId: string;
  try {
    ({ projectId } = await api<{ projectId: string }>("/projects", {
      method: "POST",
      body: {
        projectName: str(formData, "projectName"),
        clientName: str(formData, "clientName"),
        clientPhone: str(formData, "clientPhone"),
        clientEmail: optStr(formData, "clientEmail"),
        ...parseAddress(formData, true),
        propertyType: optStr(formData, "propertyType"),
        projectOwner: optStr(formData, "projectOwner"),
        targetStart: date(formData, "targetStart"),
        targetHandover: date(formData, "targetHandover"),
      },
    }));
  } catch (e) {
    if (e instanceof ApiError) return fail(e.message);
    throw e; // redirects (expired session) must reach Next
  }
  revalidatePath("/projects");
  redirect(`/projects/${projectId}`);
}

export async function updateProject(projectId: string, formData: FormData): Promise<ActionResult> {
  const budgetMin = money(formData, "budgetMin");
  const budgetMax = money(formData, "budgetMax");
  if (Number.isNaN(budgetMin) || Number.isNaN(budgetMax)) return fail(BAD_AMOUNT);

  const r = await apiAction(`/projects/${projectId}`, {
    method: "PATCH",
    body: {
      name: str(formData, "name"),
      clientName: str(formData, "clientName"),
      clientPhone: optStr(formData, "clientPhone"),
      clientEmail: optStr(formData, "clientEmail"),
      clientTin: optStr(formData, "clientTin"),
      clientIdType: str(formData, "clientIdType") === "none" ? null : optStr(formData, "clientIdType"),
      clientIdNo: optStr(formData, "clientIdNo"),
      ...parseAddress(formData, true),
      propertyType: optStr(formData, "propertyType"),
      builtUpArea: optStr(formData, "builtUpArea"),
      budgetMin,
      budgetMax,
      pmName: optStr(formData, "pmName"),
      siteName: optStr(formData, "siteName"),
      targetStart: date(formData, "targetStart"),
      targetHandover: date(formData, "targetHandover"),
      stage: str(formData, "stage"),
      cancelReason: optStr(formData, "cancelReason"),
      photo: fileRef(formData, "photo") ?? (str(formData, "removePhoto") === "1" ? "remove" : null),
    },
  });

  revalidatePath("/projects");
  revalidatePath(`/projects/${projectId}`);
  return r;
}

export async function undoStageMove(projectId: string): Promise<ActionResult> {
  const r = await apiAction(`/projects/${projectId}/stage/undo`, { method: "POST" });
  revalidatePath(`/projects/${projectId}`);
  return r;
}

export async function dismissStageMove(projectId: string): Promise<ActionResult> {
  const r = await apiAction(`/projects/${projectId}/stage/dismiss`, { method: "POST" });
  revalidatePath(`/projects/${projectId}`);
  return r;
}

export async function reopenProject(projectId: string): Promise<ActionResult> {
  const r = await apiAction(`/projects/${projectId}/reopen`, { method: "POST" });
  revalidatePath(`/projects/${projectId}`);
  return r;
}

export async function markHandedOver(projectId: string, formData: FormData): Promise<ActionResult> {
  const r = await apiAction(`/projects/${projectId}/handover`, {
    method: "POST",
    // Blank stays undefined: coercing null would read as 1 Jan 1970.
    body: { handoverAt: str(formData, "handoverAt") || undefined, defectsMonths: Number(str(formData, "defectsMonths")) },
  });
  revalidatePath(`/projects/${projectId}`);
  return r;
}
