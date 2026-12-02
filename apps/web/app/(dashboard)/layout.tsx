import type { AnnouncementDto } from "@veenix/shared";
import { AnnouncementBanner } from "@/components/AnnouncementBanner";
import { NavBar } from "@/components/NavBar";
import { ViewAsBanner } from "@/components/ViewAsBanner";
import { api } from "@/lib/api";
import { AssistantPanel, AssistantProvider } from "@/components/assistant/AssistantPanel";
import { requireOrg, requireSession } from "@/lib/session";
import { RoleProvider } from "@/components/RoleGate";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireSession();
  const { me, orgId, role, readOnly } = await requireOrg();
  // A view-as firm isn't one of the operator's memberships: list it while the session lasts, so the switcher names it
  // and the operator can switch back to it from their own firms.
  const v = me.viewAs;
  const orgs = v && !me.memberships.some((m) => m.orgId === v.orgId) ? [...me.memberships, { orgId: v.orgId, companyName: v.companyName, role: "owner" as const }] : me.memberships;
  // A banner that can't load must never take the page down with it.
  const announcements = await api<AnnouncementDto[]>("/announcements").catch(() => [] as AnnouncementDto[]);
  return (
    <RoleProvider role={role}>
    <AssistantProvider>
      <div className="flex min-h-screen bg-background">
        {/* A size container: page layouts follow the space left beside the assistant, not the window. */}
        <div className="@container min-w-0 flex-1">
          <NavBar user={{ name: user.name, email: user.email, avatarUrl: me.user.avatarUrl }} orgs={orgs} currentOrgId={orgId} role={role} platform={me.user.platformRole === "superadmin"} />
          {readOnly && me.viewAs && <ViewAsBanner orgId={orgId} companyName={me.viewAs.companyName} expiresAt={me.viewAs.expiresAt} />}
          <AnnouncementBanner items={announcements} />
          <main className="mx-auto max-w-[1400px] px-6 py-6">{children}</main>
        </div>
        <AssistantPanel />
      </div>
    </AssistantProvider>
    </RoleProvider>
  );
}
