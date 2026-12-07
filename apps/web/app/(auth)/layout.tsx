import Link from "next/link";
import { SiteScene } from "@/components/auth/SiteScene";

function VeenixLogo() {
  return (
    <div className="flex items-center gap-2.5">
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
        <rect width={32} height={32} rx={8} fill="hsl(var(--primary))" />
        <path d="M9 10l7 13 7-13" fill="none" stroke="#fff" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={23} cy={10} r={2.4} fill="#f59e0b" />
      </svg>
      <span className="text-xl font-bold tracking-tight text-primary">Veenix</span>
    </div>
  );
}

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh bg-background selection:bg-primary/15 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="flex flex-col px-6 py-8 sm:px-12 xl:px-20">
        <VeenixLogo />
        <div className="flex flex-1 items-center py-12">
          <div className="mx-auto w-full max-w-md lg:mx-0 [&_input]:h-11 [&_input]:bg-white [&_input]:text-base sm:[&_input]:text-sm">{children}</div>
        </div>
        <footer className="flex gap-4 text-xs text-muted-foreground [&_a]:underline-offset-4 hover:[&_a]:text-foreground hover:[&_a]:underline">
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <Link href="/credits">Credits</Link>
        </footer>
      </div>
      <SiteScene />
    </main>
  );
}
