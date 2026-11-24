import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { DashboardDto } from "@veenix/shared";
import { api } from "@/lib/api";
import { LiveRefresh } from "@/components/LiveRefresh";
import { AttentionList } from "@/components/home/AttentionList";

export const dynamic = "force-dynamic";

export default async function AttentionPage() {
  const d = await api<DashboardDto>("/dashboard");
  return (
    <div className="space-y-6">
      <LiveRefresh />
      <div>
        <Link href="/" className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" />
          Home
        </Link>
        <h1 className="mt-2 text-3xl font-bold tracking-tight">Needs your attention</h1>
        <p className="mt-1 text-muted-foreground">
          {d.rows.length === 0 ? "Nothing is waiting on you right now." : `All ${d.rows.length} items across your projects and leads, money first.`}
        </p>
      </div>
      {d.rows.length > 0 && <AttentionList rows={d.rows} />}
    </div>
  );
}
