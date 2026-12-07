import Link from "next/link";

const link = "font-medium text-primary underline-offset-4 hover:underline";

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16 text-sm leading-relaxed [&_h1]:text-3xl [&_h1]:font-semibold [&_h1]:tracking-tight [&_h2]:mt-10 [&_h2]:text-lg [&_h2]:font-semibold [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5 [&_a]:text-primary [&_a]:underline-offset-4 hover:[&_a]:underline">
      {children}
      <p className="!mt-12 border-t pt-6 text-muted-foreground">
        <Link href="/privacy" className={link}>Privacy notice</Link> · <Link href="/terms" className={link}>Terms of service</Link> · <Link href="/login" className={link}>Sign in</Link>
      </p>
    </main>
  );
}
