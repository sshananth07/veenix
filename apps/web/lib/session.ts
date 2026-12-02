import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { MeDto, Role } from "@veenix/shared";
import { auth } from "./auth";

const ABSOLUTE_SESSION_MS = 7 * 86_400_000;
export const ORG_COOKIE = "veenix_org";

export const requireSession = cache(async () => {
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s) redirect("/login");
  if (!s.user.emailVerified) redirect(`/verify-email?email=${encodeURIComponent(s.user.email)}`);
  if (!(s.user as { twoFactorEnabled?: boolean }).twoFactorEnabled) redirect("/setup-mfa");
  if (Date.now() - new Date(s.session.createdAt).getTime() > ABSOLUTE_SESSION_MS) {
    await auth.api.signOut({ headers: await headers() });
    redirect("/login");
  }
  return s;
});

/** A JWT for the API, minted once per request. */
export const apiToken = cache(async () => {
  await requireSession();
  const { token } = await auth.api.getToken({ headers: await headers() });
  return token;
});

/** Minimal API call used before plan 08's full client exists. */
export async function apiRaw<T>(path: string, init: { method?: string; body?: unknown; orgId?: string } = {}): Promise<T> {
  const res = await fetch(`${process.env.API_URL}/v1${path}`, {
    method: init.method ?? "GET",
    headers: {
      authorization: `Bearer ${await apiToken()}`,
      "content-type": "application/json",
      ...(init.orgId ? { "x-org-id": init.orgId } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message ?? "Request failed");
  return data as T;
}

/**
 * The firm this request acts in. A membership always wins; otherwise a superadmin's live view-as session opens that
 * firm read-only, as its owner sees it (the API enforces the read-only part).
 */
export const requireOrg = cache(async (): Promise<{ me: MeDto; orgId: string; role: Role; readOnly: boolean }> => {
  const me = await apiRaw<MeDto>("/me");
  const chosen = (await cookies()).get(ORG_COOKIE)?.value;
  const member = me.memberships.find((x) => x.orgId === chosen);
  if (member) return { me, orgId: member.orgId, role: member.role, readOnly: false };
  if (me.viewAs && (chosen === me.viewAs.orgId || me.memberships.length === 0)) return { me, orgId: me.viewAs.orgId, role: "owner", readOnly: true };
  if (me.memberships.length === 0) redirect(me.inactiveOrgs.length ? "/suspended" : "/onboarding");
  return { me, orgId: me.memberships[0].orgId, role: me.memberships[0].role, readOnly: false };
});
