import Link from "next/link";
import { SITE } from "@/lib/site.ts";

export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/90 backdrop-blur">
      <div className="wrap flex h-17 !max-w-7xl items-center justify-between gap-3">
        <Link href="/" prefetch={false} aria-label="EduCentrex help home" className="flex items-center gap-2.5">
          <img src="/brand/logo-mark.svg" alt="" width={40} height={40} className="size-10 rounded-xl border border-line bg-white" />
          <span className="text-2xl font-bold tracking-tight text-navy">
            Edu<span className="text-orange">Centrex</span>
          </span>
          <span className="rounded-full bg-blue-soft px-2.5 py-0.5 text-sm font-semibold text-blue">Help</span>
        </Link>
        <nav aria-label="Main" className="flex items-center gap-4">
          <a href={SITE.main} className="hidden font-medium text-muted hover:text-blue sm:block">
            educentrex.in
          </a>
          <a href={`${SITE.main}/login`} className="btn btn-primary whitespace-nowrap !px-4 !py-2 text-sm sm:text-base">
            Sign in
          </a>
        </nav>
      </div>
    </header>
  );
}
