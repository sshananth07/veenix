import Link from "next/link";

export const metadata = { title: "Credits · Veenix" };

export default function CreditsPage() {
  return (
    <main className="mx-auto max-w-xl px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Credits</h1>
      <ul className="mt-6 space-y-2 text-sm text-muted-foreground">
        <li>
          Sign-in illustrations:{" "}
          <a href="https://storyset.com/work" target="_blank" rel="noreferrer" className="font-medium text-primary underline-offset-4 hover:underline">
            Work illustrations by Storyset
          </a>
        </li>
      </ul>
      <p className="mt-6 border-t pt-6 text-sm">
        <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
          Back to sign in
        </Link>
      </p>
    </main>
  );
}
