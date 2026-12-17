/** Facts about the two sites, in one place. The main website is website/ in this repository. */
export const SITE = {
  name: "EduCentrex Help",
  product: "EduCentrex",
  url: process.env.NEXT_PUBLIC_DOCS_URL ?? "https://docs.educentrex.in",
  main: process.env.NEXT_PUBLIC_SITE_URL ?? "https://educentrex.in",
  title: "EduCentrex Help: step-by-step guides for school staff",
  description: "Simple step-by-step guides with pictures for EduCentrex school management software: sign in, students, teachers, attendance, fees, exams, timetable, transport and more.",
  company: "Alpha Techno IT",
  email: "support@alphatechnoit.com",
  phone: "+91 86029 11113",
} as const;

/** Google Analytics 4 id (G-XXXXXXX). Empty: no script is loaded and no cookie is set. */
export const GA_ID = /^G-[A-Z0-9]+$/.test(process.env.NEXT_PUBLIC_GA_ID ?? "") ? (process.env.NEXT_PUBLIC_GA_ID as string) : "";
