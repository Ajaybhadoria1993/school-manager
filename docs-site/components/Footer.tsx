import { SITE } from "@/lib/site.ts";

const link = "text-blue-100/80 underline-offset-2 hover:text-white hover:underline";

export function Footer() {
  return (
    <footer className="mt-10 bg-navy-deep text-sm text-white">
      <div className="wrap flex !max-w-7xl flex-col gap-4 py-8 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-blue-100/80">
          © {new Date().getFullYear()} {SITE.company}. The pictures are from a sample school with made-up names.
        </p>
        <nav aria-label="EduCentrex website" className="flex flex-wrap gap-x-5 gap-y-2">
          <a href={SITE.main} className={link}>Website</a>
          <a href={`${SITE.main}/features`} className={link}>Features</a>
          <a href={`${SITE.main}/pricing`} className={link}>Pricing</a>
          <a href={`${SITE.main}/privacy`} className={link}>Privacy</a>
          <a href={`${SITE.main}/contact`} className={link}>Contact</a>
        </nav>
      </div>
    </footer>
  );
}
