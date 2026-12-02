import { Megaphone } from "lucide-react";
import type { PlatformAnnouncementDto, PlatformFirmDto } from "@veenix/shared";
import { clearAnnouncement, postAnnouncement } from "@/actions/platform";
import { ActionButton } from "@/components/ActionButton";
import { FormDialog } from "@/components/FormDialog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { platformApi } from "@/lib/api";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function PlatformAnnouncementsPage() {
  const [items, firms] = await Promise.all([platformApi<PlatformAnnouncementDto[]>("/announcements"), platformApi<PlatformFirmDto[]>("/firms")]);
  const active = items.filter((a) => !a.clearedAt), cleared = items.filter((a) => a.clearedAt);
  return (
    <section className="grid max-w-4xl gap-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Megaphone className="h-5 w-5 text-primary" />
          <h1 className="text-2xl font-semibold tracking-tight">Announcements</h1>
          <span className="text-sm text-muted-foreground">{active.length} showing</span>
        </div>
        <FormDialog
          trigger={<Button size="sm">Post an announcement</Button>}
          title="Post an announcement"
          description="Shown as a banner on every page for the firm's members until you clear it."
          submitLabel="Post"
          pendingLabel="Posting..."
          action={postAnnouncement}
        >
          <Field label="Message" htmlFor="text" required>
            <Textarea id="text" name="text" rows={3} required maxLength={500} placeholder="e.g. Maintenance tonight 11pm–12am" />
          </Field>
          <Field label="Show to" htmlFor="orgId" required>
            <select id="orgId" name="orgId" defaultValue="" className="h-9 rounded-md border border-input bg-transparent px-3 text-sm">
              <option value="">All firms</option>
              {firms.map((f) => <option key={f.id} value={f.id}>{f.companyName}</option>)}
            </select>
          </Field>
        </FormDialog>
      </div>

      {active.length === 0 ? (
        <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">Nothing showing to firms right now.</p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card shadow-xs">
          {active.map((a) => (
            <li key={a.id} className="flex items-start justify-between gap-4 p-4">
              <div className="min-w-0">
                <p className="whitespace-pre-wrap text-sm">{a.text}</p>
                <p className="mt-1 text-xs text-muted-foreground">{a.companyName ?? "All firms"} · posted {formatDateTime(a.createdAt)}</p>
              </div>
              <ActionButton size="sm" variant="outline" action={clearAnnouncement.bind(null, a.id)} pendingLabel="Clearing...">Clear</ActionButton>
            </li>
          ))}
        </ul>
      )}

      {cleared.length > 0 && (
        <div>
          <h2 className="mb-2 text-sm font-medium text-muted-foreground">Recently cleared</h2>
          <ul className="divide-y rounded-xl border bg-card/60 text-muted-foreground">
            {cleared.map((a) => (
              <li key={a.id} className="p-4">
                <p className="whitespace-pre-wrap text-sm">{a.text}</p>
                <p className="mt-1 text-xs">{a.companyName ?? "All firms"} · posted {formatDateTime(a.createdAt)} · cleared {formatDateTime(a.clearedAt!)}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
