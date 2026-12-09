"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient, returnPath } from "@/lib/auth-client";
import { LogIn } from "lucide-react";
import { AuthForm } from "@/components/auth/AuthForm";
import { AuthLinkCard } from "@/components/auth/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function SignupPage() {
  const router = useRouter();
  return (
    <AuthForm
      title="Create your account"
      subtitle="You'll verify your email and set up two-factor sign-in next."
      submitLabel="Create account"
      links={<AuthLinkCard index={0} href="/login" icon={LogIn} title="Already have an account?" hint="Sign in instead." />}
      onSubmit={async (f) => {
        const email = String(f.get("email"));
        // The verify link carries the way back (an invitation), since it may be opened on another device.
        const next = returnPath();
        const callbackURL = next === "/" ? "/setup-mfa" : `/setup-mfa?next=${encodeURIComponent(next)}`;
        const { error } = await authClient.signUp.email({ name: String(f.get("name")), email, password: String(f.get("password")), callbackURL });
        if (error) return error.message ?? "Could not create the account";
        router.push(`/verify-email?email=${encodeURIComponent(email)}`);
        return null;
      }}
    >
      <div className="space-y-1.5"><Label htmlFor="name">Your name</Label><Input id="name" name="name" required autoComplete="name" /></div>
      <div className="space-y-1.5"><Label htmlFor="email">Email</Label><Input id="email" name="email" type="email" required autoComplete="email" /></div>
      <div className="space-y-1.5"><Label htmlFor="password">Password</Label><Input id="password" name="password" type="password" required minLength={12} autoComplete="new-password" /><p className="text-xs text-muted-foreground">At least 12 characters. A short sentence works well.</p></div>
      <p className="text-xs text-muted-foreground">
        By creating an account you agree to the <Link href="/terms" target="_blank" className="font-medium text-primary underline-offset-4 hover:underline">terms of service</Link> and
        confirm you have read the <Link href="/privacy" target="_blank" className="font-medium text-primary underline-offset-4 hover:underline">privacy notice</Link>.
      </p>
    </AuthForm>
  );
}
