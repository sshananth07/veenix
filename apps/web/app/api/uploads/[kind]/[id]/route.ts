import { apiRaw, requireOrg } from "@/lib/session";

export const runtime = "nodejs";

// A short-lived storage link for an attachment (?download=1 saves it instead of opening it). The API checks the record is in this organization and project scope.
export async function GET(req: Request, props: { params: Promise<{ kind: string; id: string }> }) {
  const params = await props.params;
  const { orgId } = await requireOrg();
  const save = new URL(req.url).searchParams.get("download") === "1" ? "?download=1" : "";
  const path = params.kind === "logo" ? "/downloads/logo" : `/downloads/${params.kind}/${params.id}${save}`;
  try {
    const { url } = await apiRaw<{ url: string }>(path, { orgId });
    return Response.redirect(url, 302);
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
