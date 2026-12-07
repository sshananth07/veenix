"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, CircleUserRound, FolderKanban, Home, LifeBuoy, ListChecks, LogOut, Settings, ShieldCheck, Truck, Users } from "lucide-react";
import { can, type MeDto, type Permission, type Role } from "@veenix/shared";
import { Avatar } from "@/components/ui/avatar";
import { GlobalSearch } from "@/components/GlobalSearch";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { OrgSwitcher } from "@/components/OrgSwitcher";
import { AssistantToggle } from "@/components/assistant/AssistantPanel";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

// `needs` only hides links; the API enforces every permission.
const LINKS: { href: string; label: string; icon: typeof Home; needs?: Permission }[] = [
  { href: "/", label: "Home", icon: Home },
  { href: "/leads", label: "Leads", icon: Users, needs: "lead:read" },
  { href: "/projects", label: "Projects", icon: FolderKanban },
  { href: "/tasks", label: "Tasks", icon: ListChecks },
  { href: "/vendors", label: "Vendors", icon: Truck, needs: "vendor:read" },
  { href: "/reports", label: "Reports", icon: BarChart3, needs: "report:read" },
  { href: "/settings", label: "Settings", icon: Settings, needs: "org:manage" },
];

export function NavBar({
  user,
  orgs,
  currentOrgId,
  role,
  platform,
}: {
  user: { name: string; email: string; avatarUrl: string | null };
  orgs: MeDto["memberships"];
  currentOrgId: string;
  role: Role;
  platform: boolean;
}) {
  const pathname = usePathname();
  const links = LINKS.filter((l) => !l.needs || can(role, l.needs));
  return (
    <header className="border-b bg-card">
      {/* Measured against the page container: labels need ~86rem; below that the links go icon-only rather than scroll out of sight. */}
      <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-5 px-6">
        <Link href="/" className="flex items-center gap-2 text-xl font-bold tracking-tight text-primary">
          <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M3 11.5 12 4l9 7.5" />
            <path d="M5.5 10v9.5h13V10" />
            <path d="m9 19.5 3-6 3 6" />
          </svg>
          Veenix
        </Link>
        <span className="hidden h-7 w-px bg-border @3xl:block" aria-hidden />
        <nav className="flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none]">
          {links.map((link) => {
            const active = link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                aria-label={link.label}
                title={link.label}
                className={cn(
                  "relative flex h-16 items-center gap-2 whitespace-nowrap px-2.5 text-sm font-medium transition-colors",
                  active ? "text-primary" : "text-muted-foreground hover:text-foreground"
                )}
              >
                <link.icon className="h-[18px] w-[18px]" />
                <span className="hidden @[86rem]:inline">{link.label}</span>
                {active && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-primary" />}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-4">
          <GlobalSearch />
          <Link
            href={`/support?from=${encodeURIComponent(pathname)}`}
            aria-label="Help: report a problem"
            title="Help: report a problem"
            className="text-muted-foreground hover:text-foreground"
          >
            <LifeBuoy className="h-5 w-5" />
          </Link>
          <AssistantToggle />
          {orgs.length > 1 && <OrgSwitcher orgs={orgs} currentOrgId={currentOrgId} />}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button aria-label="Account menu" className="rounded-full focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
                <Avatar name={user.name} src={user.avatarUrl} className="h-9 w-9" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuLabel className="flex items-center gap-3 py-2 font-normal">
                <Avatar name={user.name} src={user.avatarUrl} className="h-9 w-9" />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{user.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
                </span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/profile">
                  <CircleUserRound className="mr-2 h-4 w-4" />
                  Profile
                </Link>
              </DropdownMenuItem>
              {platform && (
                <DropdownMenuItem asChild>
                  <Link href="/platform">
                    <ShieldCheck className="mr-2 h-4 w-4" />
                    Platform
                  </Link>
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                onSelect={async () => {
                  await authClient.signOut();
                  window.location.href = "/login";
                }}
              >
                <LogOut className="mr-2 h-4 w-4" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
