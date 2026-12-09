import Link from "next/link";
import { headers } from "next/headers";
import { authCard } from "@/components/auth/card";
import { auth } from "@/lib/auth";
import { requireSession } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { acceptInvitation } from "../../onboarding/actions";

export default async function InvitePage(props: { params: Promise<{ token: string }> }) {
  const params = await props.params;
  // Most people invited don't have an account yet: offer sign-up first, and bring them back here after it.
  if (!(await auth.api.getSession({ headers: await headers() }))) {
    const next = encodeURIComponent(`/invite/${params.token}`);
    return (
      <div className={`${authCard} space-y-5`}>
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">You're invited</h1>
          <p className="mt-2 text-sm text-muted-foreground">Create your Veenix account with the email this invitation was sent to. You'll join your team as soon as you've finished.</p>
        </div>
        <Button asChild className="h-11 w-full text-base"><Link href={`/signup?next=${next}`}>Create account</Link></Button>
        <p className="text-center text-sm text-muted-foreground">
          Already have an account? <Link href={`/login?next=${next}`} className="font-medium text-primary underline-offset-4 hover:underline">Sign in</Link>
        </p>
      </div>
    );
  }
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
