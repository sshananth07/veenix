import { authCard } from "@/components/auth/card";
import { requireSession } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { acceptInvitation } from "../../onboarding/actions";

export default async function InvitePage(props: { params: Promise<{ token: string }> }) {
  const params = await props.params;
  await requireSession();
  return (
    <form action={acceptInvitation.bind(null, params.token)} className={`${authCard} space-y-5`}>
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">You're invited</h1>
        <p className="mt-2 text-sm text-muted-foreground">Join the organization to start working with your team.</p>
      </div>
      <Button type="submit" className="h-11 w-full text-base">Join the organization</Button>
    </form>
  );
}
