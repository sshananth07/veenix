"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { isAPIError } from "better-auth/api";
import { apiAction } from "@/lib/api";
import { auth } from "@/lib/auth";
import { requireSession } from "@/lib/session";
import { fail, ok, str, type ActionResult } from "@/lib/actionResult";

// better-auth's own wording for these is written for developers; say what to do instead.
const AUTH_ERRORS: Record<string, string> = {
  INVALID_PASSWORD: "Your current password isn't right.",
  PASSWORD_TOO_SHORT: "Use at least 12 characters.",
  PASSWORD_TOO_LONG: "Use 128 characters or fewer.",
  PASSWORD_COMPROMISED: "That password has appeared in a data breach. Choose a different one.",
};

function authError(e: unknown): ActionResult {
  if (!isAPIError(e)) throw e;
  const body = e.body as { code?: string; message?: string } | undefined;
  return fail(AUTH_ERRORS[body?.code ?? ""] ?? body?.message ?? "Something went wrong. Try again.");
}

/** The name is kept by the sign-in service; the API picks the new one up from the next token. */
export async function updateName(formData: FormData): Promise<ActionResult> {
  const name = str(formData, "name");
  if (!name) return fail("Enter your name.");
  if (name.length > 80) return fail("Keep your name to 80 characters.");
  try {
    await auth.api.updateUser({ headers: await headers(), body: { name } });
  } catch (e) {
    return authError(e);
  }
  revalidatePath("/", "layout");
  return ok();
}

/** A photo the browser already uploaded, or null to remove it. */
export async function setAvatar(avatar: { key: string; name: string } | null): Promise<ActionResult> {
  const r = await apiAction("/me/avatar", { method: "PATCH", body: { avatar } });
  revalidatePath("/", "layout");
  return r;
}

/** Changing the password signs this account out everywhere else. */
export async function changePassword(formData: FormData): Promise<ActionResult> {
  const currentPassword = String(formData.get("currentPassword") ?? "");
  const newPassword = String(formData.get("newPassword") ?? "");
  if (!currentPassword) return fail("Enter your current password.");
  if (newPassword !== String(formData.get("confirmPassword") ?? "")) return fail("The new passwords don't match.");
  if (newPassword === currentPassword) return fail("Choose a password different from your current one.");
  try {
    await auth.api.changePassword({ headers: await headers(), body: { currentPassword, newPassword, revokeOtherSessions: true } });
  } catch (e) {
    return authError(e);
  }
  return ok();
}

/** For a forgotten current password: the same reset email the login page sends, to the signed-in address only. */
export async function emailResetLink(): Promise<ActionResult> {
  const { user } = await requireSession();
  try {
    await auth.api.requestPasswordReset({ body: { email: user.email, redirectTo: "/reset-password" }, headers: await headers() });
  } catch (e) {
    return authError(e);
  }
  return ok();
}
