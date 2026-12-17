/** Every fact that may change (address, numbers, the free period) lives here, so no page repeats it. */
export const SITE = {
  name: "EduCentrex",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "https://educentrex.in",
  /** The step-by-step help guide: its own site (docs-site/). */
  docs: process.env.NEXT_PUBLIC_DOCS_URL ?? "https://docs.educentrex.in",
  tagline: "Learn • Grow • Achieve",
  title: "EduCentrex — School Management Software (School ERP) for Indian Schools",
  description:
    "EduCentrex is school management software for Indian schools: admissions, attendance, fees, timetable, exams and report cards, transport with live bus tracking, staff apps and a parent app. Priced per student, everything included.",
  company: {
    name: "Alpha Techno IT",
    url: "https://alphatechnoit.com",
    street: "New Dwarikapuri",
    city: "Shivpuri",
    state: "Madhya Pradesh",
    pincode: "473551",
    otherCity: "Indore",
  },
  email: { support: "support@alphatechnoit.com", contact: "contact@alphatechnoit.com" },
  phones: ["+91 86029 11113"],
  /** The launch offer: months free after approval (the plan's default in the app, docs/subscription.md). A limited-time offer: the pages say so. */
  freeMonths: 3,
  /** The date printed on the policy pages. Change it when a policy's words change. */
  policiesUpdated: "16 December 2026",
} as const;

/** Google Analytics 4 id (G-XXXXXXX), the same one the help guide uses. Empty: no script is loaded and no cookie is set. */
export const GA_ID = /^G-[A-Z0-9]+$/.test(process.env.NEXT_PUBLIC_GA_ID ?? "") ? (process.env.NEXT_PUBLIC_GA_ID as string) : "";

/** The signed-in app lives on the same domain (deploy/Caddyfile), so these are plain links, not Next pages. */
export const APP = { login: "/login", register: "/signup" } as const;

export const NAV = [
  { href: "/features", label: "Features" },
  { href: "/pricing", label: "Pricing" },
  { href: "/security", label: "Security" },
  { href: SITE.docs, label: "Help" },
  { href: "/faq", label: "FAQ" },
  { href: "/contact", label: "Contact" },
] as const;

export const LEGAL_LINKS = [
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/terms", label: "Terms & Conditions" },
  { href: "/refund-policy", label: "Cancellation & Refunds" },
  { href: "/data-deletion", label: "Data Deletion" },
  { href: "/security", label: "Security" },
] as const;
