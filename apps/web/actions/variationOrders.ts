"use server";

import { revalidatePath } from "next/cache";
import { apiAction } from "@/lib/api";
import { BAD_AMOUNT, fail, fileRef, money, optStr, str, type ActionResult } from "@/lib/actionResult";

/** The VO form's fields. The server works out the SST-inclusive amount from the price. */
function voBody(formData: FormData) {
  const cost = money(formData, "cost");
  const price = money(formData, "price");
  if (cost == null) return fail("Enter what this variation costs you (0 if nothing)");
  if (price == null) return fail("Enter the price to the client");
  if (Number.isNaN(cost) || Number.isNaN(price)) return fail(BAD_AMOUNT);
  return {
    title: str(formData, "title"),
    description: str(formData, "description"),
    reason: optStr(formData, "reason"),
    raisedBy: optStr(formData, "raisedBy"),
    cost,
    price,
    bomItemId: optStr(formData, "bomItemId"),
    programmeImpact: optStr(formData, "programmeImpact"),
    file: fileRef(formData, "file"),
  };
}

const refresh = (r: ActionResult) => {
  revalidatePath("/projects/[id]", "page");
  return r;
};

export async function createVariationOrder(projectId: string, formData: FormData): Promise<ActionResult> {
  const body = voBody(formData);
  if ("ok" in body) return body;
  return refresh(await apiAction(`/projects/${projectId}/variation-orders`, { method: "POST", body }));
}

export async function updateVariationOrder(voId: string, formData: FormData): Promise<ActionResult> {
  const body = voBody(formData);
  if ("ok" in body) return body;
  return refresh(await apiAction(`/variation-orders/${voId}`, { method: "PUT", body }));
}

export async function sendVariationOrderToClient(voId: string): Promise<ActionResult> {
  return refresh(await apiAction(`/variation-orders/${voId}/send`, { method: "POST" }));
}

export async function acceptVariationOrder(voId: string, formData: FormData): Promise<ActionResult> {
  return refresh(await apiAction(`/variation-orders/${voId}/accept`, { method: "POST", body: { signedBy: optStr(formData, "signedBy") } }));
}

export async function rejectVariationOrder(voId: string, formData: FormData): Promise<ActionResult> {
  return refresh(await apiAction(`/variation-orders/${voId}/reject`, { method: "POST", body: { reason: optStr(formData, "reason") } }));
}

export async function deleteVariationOrder(voId: string): Promise<ActionResult> {
  return refresh(await apiAction(`/variation-orders/${voId}`, { method: "DELETE" }));
}

export async function withdrawVariationOrder(voId: string, formData: FormData): Promise<ActionResult> {
  return refresh(await apiAction(`/variation-orders/${voId}/withdraw`, { method: "POST", body: { reason: optStr(formData, "reason") } }));
}
