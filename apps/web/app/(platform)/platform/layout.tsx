import Link from "next/link";
import { notFound } from "next/navigation";
import type { MeDto } from "@veenix/shared";
import { apiRaw, requireSession } from "@/lib/session";

// No requireOrg: the operator may belong to no organization. The API checks the role again on every platform route.
export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  const me = await apiRaw<MeDto>("/me");
  if (me.user.platformRole !== "superadmin") notFound();
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-5 px-6">
          <span className="text-xl font-bold tracking-tight text-primary">Veenix Platform</span>
          <nav className="flex gap-4 text-sm font-medium">
            <Link href="/platform" className="text-muted-foreground hover:text-foreground">Firms</Link>
            <Link href="/platform/tickets" className="text-muted-foreground hover:text-foreground">Tickets</Link>
            <Link href="/platform/usage" className="text-muted-foreground hover:text-foreground">Usage</Link>
            <Link href="/platform/jobs" className="text-muted-foreground hover:text-foreground">Jobs</Link>
            <Link href="/platform/announcements" className="text-muted-foreground hover:text-foreground">Announcements</Link>
            <Link href="/platform/health" className="text-muted-foreground hover:text-foreground">Health</Link>
          </nav>
          {me.memberships.length > 0 && <Link href="/" className="ml-auto text-sm font-medium text-muted-foreground hover:text-foreground">Back to Veenix</Link>}
        </div>
      </header>
      <main className="mx-auto max-w-[1400px] px-6 py-6">{children}</main>
    </div>
  );
}
