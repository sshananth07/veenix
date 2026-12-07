import { notFound } from "next/navigation";
import type { MeDto, PlatformSummaryDto } from "@veenix/shared";
import { PlatformSidebar } from "@/components/platform/PlatformSidebar";
import { platformApi } from "@/lib/api";
import { apiRaw, requireSession } from "@/lib/session";

// No requireOrg: the operator may belong to no organization. The API checks the role again on every platform route.
// Layouts persist across page changes, so the summary is read on load and after each platform action, not per click.
export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  const me = await apiRaw<MeDto>("/me");
  if (me.user.platformRole !== "superadmin") notFound();
  const summary = await platformApi<PlatformSummaryDto>("/summary");
  return (
    <div className="flex min-h-screen bg-background selection:bg-primary/15">
      <PlatformSidebar name={me.user.name} canGoBack={me.memberships.length > 0} summary={summary} />
      <main className="min-w-0 flex-1 px-8 pb-10 pt-6">
        {children}
      </main>
    </div>
  );
}
