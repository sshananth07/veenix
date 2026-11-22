import { BadgeCheck, Building2, CalendarDays, KeyRound, ShieldCheck, UserRound } from "lucide-react";
import { requireOrg, requireSession } from "@/lib/session";
import { formatDate } from "@/lib/utils";
import { NameForm, PasswordForm, PhotoPicker } from "@/components/profile/ProfileForms";

export const dynamic = "force-dynamic";

const roleLabel = (role: string) => role.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

/** The signed-in person's own account: photo, name, email, password and two-step sign-in. */
export default async function ProfilePage() {
  const { user } = await requireSession();
  const { me, orgId, role } = await requireOrg();
  const company = me.memberships.find((m) => m.orgId === orgId)?.companyName;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Profile</h1>
        <p className="mt-1 text-muted-foreground">Your own account. Changes here apply in every company you belong to.</p>
      </div>

      <div className="grid items-start gap-5 @5xl:grid-cols-[280px_1fr]">
        <aside className="rounded-xl border bg-card p-6 shadow-xs">
          <PhotoPicker name={user.name} avatarUrl={me.user.avatarUrl} />
          <div className="mt-5 border-t pt-5 text-center">
            <p className="text-lg font-semibold tracking-tight [overflow-wrap:anywhere]">{user.name || "No name yet"}</p>
            <p className="mt-0.5 text-sm text-muted-foreground [overflow-wrap:anywhere]">{user.email}</p>
          </div>
          <dl className="mt-5 grid gap-2.5 text-sm">
            {company && (
              <div className="flex items-center gap-2.5">
                <Building2 className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <dt className="sr-only">Company</dt>
                <dd className="min-w-0 truncate">{company}</dd>
              </div>
            )}
            <div className="flex items-center gap-2.5">
              <UserRound className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <dt className="sr-only">Role</dt>
              <dd>{roleLabel(role)}</dd>
            </div>
            <div className="flex items-center gap-2.5">
              <CalendarDays className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <dt className="sr-only">Joined</dt>
              <dd>Joined {formatDate(user.createdAt)}</dd>
            </div>
          </dl>
        </aside>

        <div className="grid gap-5">
          <section aria-labelledby="details" className="rounded-xl border bg-card p-5 shadow-xs">
            <h2 id="details" className="text-lg font-semibold tracking-tight">
              Your details
            </h2>
            <div className="mt-4 grid gap-5">
              <NameForm name={user.name} />
              <div className="grid gap-1.5">
                <p className="text-sm font-medium">Email</p>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md border bg-muted/50 px-3 py-2 text-sm [overflow-wrap:anywhere]">{user.email}</span>
                  {user.emailVerified && (
                    <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                      <BadgeCheck className="size-3.5" aria-hidden /> Verified
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">You sign in with this address, and password reset links go here.</p>
              </div>
            </div>
          </section>

          <section aria-labelledby="password" className="rounded-xl border bg-card p-5 shadow-xs">
            <h2 id="password" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
              <KeyRound className="size-5 text-muted-foreground" aria-hidden /> Password
            </h2>
            <p className="mt-1 mb-4 text-sm text-muted-foreground">Changing it signs you out on your other devices.</p>
            <PasswordForm email={user.email} />
          </section>

          <section aria-labelledby="mfa" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border bg-card p-5 shadow-xs">
            <div className="min-w-0 flex-1">
              <h2 id="mfa" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
                <ShieldCheck className="size-5 text-muted-foreground" aria-hidden /> Two-step sign-in
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">Every sign-in asks for a code from your authenticator app. It's required for all Veenix accounts.</p>
            </div>
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">On</span>
          </section>
        </div>
      </div>
    </div>
  );
}
