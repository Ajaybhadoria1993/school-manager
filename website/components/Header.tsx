"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import { APP, NAV } from "@/lib/site";
import { Logo } from "./Logo";

export function Header() {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/90 backdrop-blur">
      <div className="wrap flex h-17 items-center justify-between gap-4">
        <Link href="/" prefetch={false} aria-label="EduCentrex home">
          <Logo />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-7 lg:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={path === n.href ? "page" : undefined} className="font-medium text-muted hover:text-blue aria-[current=page]:text-blue">
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {/* The app is a separate program on the same address: a full page load, so plain links. */}
          <a href={APP.login} className="btn btn-ghost hidden !py-2 sm:inline-flex">
            Sign in
          </a>
          <a href={APP.register} className="btn btn-primary whitespace-nowrap !px-4 !py-2 text-sm sm:text-base">
            Register<span className="hidden sm:inline"> school</span>
          </a>
          <button type="button" className="grid size-10 place-items-center rounded-lg border border-line lg:hidden" aria-expanded={open} aria-controls="mobile-menu" aria-label="Menu" onClick={() => setOpen(!open)}>
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>
      {open && (
        <nav id="mobile-menu" aria-label="Main" className="border-t border-line bg-white lg:hidden">
          <div className="wrap flex flex-col py-3">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="py-2.5 font-medium">
                {n.label}
              </Link>
            ))}
            <a href={APP.login} className="py-2.5 font-medium text-blue">
              Sign in
            </a>
          </div>
        </nav>
      )}
    </header>
  );
}
