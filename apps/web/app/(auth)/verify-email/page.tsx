import { authCard } from "@/components/auth/card";
export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const { email } = await searchParams;
  return (
    <div className={`${authCard} space-y-2`}>
      <h1 className="text-3xl font-semibold tracking-tight">Check your email</h1>
      <p className="text-sm text-muted-foreground">We sent a link to {email ?? "your email"}. Open it to continue.</p>
    </div>
  );
}
