import Link from "next/link";
import { APP, LEGAL_LINKS, SITE } from "@/lib/site";
import { FEATURES } from "@/lib/features";
import { Logo } from "./Logo";

const link = "text-blue-100/80 hover:text-white";

export function Footer() {
  return (
    <footer className="bg-navy-deep text-white">
      <div className="wrap grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="space-y-4">
          <Logo light />
          <p className="max-w-xs text-blue-100/80">School management software for Indian schools. {SITE.tagline}.</p>
          <address className="text-sm not-italic leading-relaxed text-blue-100/80">
            {SITE.company.name}
            <br />
            {SITE.company.street}, {SITE.company.city}, {SITE.company.state} {SITE.company.pincode}
            <br />
            <a href={`mailto:${SITE.email.support}`} className={link}>
              {SITE.email.support}
            </a>
            <br />
            <a href={`tel:${SITE.phones[0].replace(/\s/g, "")}`} className={link}>
              {SITE.phones[0]}
            </a>
          </address>
        </div>
        <nav aria-label="Features">
          <h2 className="mb-3 font-semibold">Features</h2>
          <ul className="space-y-2 text-sm">
            {FEATURES.map((f) => (
              <li key={f.slug}>
                <Link href={`/features/${f.slug}`} className={link}>
                  {f.nav}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label="Company">
          <h2 className="mb-3 font-semibold">Company</h2>
          <ul className="space-y-2 text-sm">
            <li><Link href="/about" className={link}>About</Link></li>
            <li><Link href="/pricing" className={link}>Pricing</Link></li>
            <li><Link href="/faq" className={link}>FAQ</Link></li>
            <li><a href={SITE.docs} className={link}>Help guide</a></li>
            <li><Link href="/contact" className={link}>Contact</Link></li>
            <li><a href={APP.login} className={link}>Sign in</a></li>
            <li><a href={APP.register} className={link}>Register your school</a></li>
          </ul>
        </nav>
        <nav aria-label="Legal">
          <h2 className="mb-3 font-semibold">Legal</h2>
          <ul className="space-y-2 text-sm">
            {LEGAL_LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className={link}>
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="border-t border-white/10">
        <p className="wrap py-5 text-sm text-blue-100/70">
          © {new Date().getFullYear()} {SITE.company.name}. EduCentrex is a product of {SITE.company.name}. Screens on this site show sample data.
        </p>
      </div>
    </footer>
  );
}
