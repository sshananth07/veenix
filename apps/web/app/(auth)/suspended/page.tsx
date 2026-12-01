import Link from "next/link";
import { redirect } from "next/navigation";
import type { MeDto } from "@veenix/shared";
import { authCard } from "@/components/auth/card";
import { apiRaw, requireSession } from "@/lib/session";

export default async function SuspendedPage() {
  await requireSession();
  const me = await apiRaw<MeDto>("/me");
  if (me.memberships.length > 0 || me.inactiveOrgs.length === 0) redirect("/");
  return (
    <div className={`${authCard} space-y-3`}>
      <h1 className="text-3xl font-semibold tracking-tight">This organization is suspended</h1>
      <ul className="text-sm font-medium">
        {me.inactiveOrgs.map((o) => <li key={o.orgId}>{o.companyName}</li>)}
      </ul>
      <p className="text-sm text-muted-foreground">Your data is kept. Contact Veenix to restore access.</p>
      {me.user.platformRole === "superadmin" && <Link href="/platform" className="text-sm font-medium text-primary">Open the platform</Link>}
    </div>
  );
}
