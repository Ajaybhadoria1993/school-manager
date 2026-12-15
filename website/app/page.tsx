import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BadgeCheck, Building2, Check, History, IndianRupee, Languages, ShieldCheck, Smartphone, X } from "lucide-react";
import { Art } from "@/components/Art";
import { CtaBand } from "@/components/CtaBand";
import { FaqList } from "@/components/FaqList";
import { JsonLd } from "@/components/JsonLd";
import { Shot } from "@/components/Shot";
import { HOME_FAQS } from "@/lib/faq";
import { FEATURES, NOT_YET, featureBySlug } from "@/lib/features";
import { faqLd, softwareLd } from "@/lib/seo";
import { APP, SITE } from "@/lib/site";

export const metadata: Metadata = { alternates: { canonical: "/" } };

const PROOF = [
  { icon: IndianRupee, title: "One price, every module", text: "Per student per month. No add-on charges for modules." },
  { icon: ShieldCheck, title: "Your data stays yours", text: "Each school's records are kept apart and checked on every request." },
  { icon: Smartphone, title: "Web and Android", text: "Office on the computer, teachers and parents on the phone." },
  { icon: Building2, title: "Boards and branches", text: "Several boards, mediums and branches in one account." },
];

const COMPARE: [string, string, string][] = [
  ["New admission", "Fill a paper form, copy it to the register", "A step-by-step form with an automatic admission number"],
  ["Who has not paid?", "Go through the fee register", "A due list by class, ready any moment"],
  ["Teacher absent", "Run around looking for a free teacher", "Free teachers are listed; assign a substitute"],
  ["Report cards", "Total and grade by hand", "Marks entered once; total, grade and rank worked out"],
  ["Bus papers", "Remembered after they expire", "Warned before insurance, fitness or PUC ends"],
  ["Who changed this?", "Nobody knows", "History shows the name, role and time"],
];

const ROLES = [
  { role: "Owner & principal", text: "Today's attendance, collections, pending work and every report on one dashboard." },
  { role: "Office & reception", text: "Admissions, enquiries, visitor entries, documents, ID cards and letters." },
  { role: "Accountant", text: "Fee collection, receipts, expenses, salaries and the day book." },
  { role: "Teachers", text: "Attendance, class work, homework, tests, marks, timetable and leave." },
  { role: "Drivers", text: "Start the trip on the phone; parents and office see the bus." },
  { role: "Parents", text: "Homework, attendance, results, fees and the school bus in their own app." },
];

const STEPS = [
  { title: "Register", text: "Enter your school name and email, and open the link we send you." },
  { title: "Set up", text: "Four short steps: school details, address, classes, review. Saved as you go." },
  { title: "Approval", text: "Our team checks the details and approves your school. Your free period (launch offer) starts." },
  { title: "Bring your data", text: "Upload students from Excel, add teachers, and set your fee structure." },
];

export default function Home() {
  const rows = ["admissions", "attendance", "fees", "timetable", "exams", "transport", "parent-app", "staff-permissions"].map((s) => featureBySlug(s)!);
  return (
    <>
      <JsonLd data={softwareLd(FEATURES.map((f) => f.nav))} />
      <JsonLd data={faqLd(HOME_FAQS)} />

      {/* Hero */}
      <section className="overflow-hidden bg-[radial-gradient(90%_70%_at_80%_0%,#e8f0ff_0%,#ffffff_70%)]">
        <div className="wrap pt-14 text-center sm:pt-20">
          <p className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-4 py-1.5 text-sm font-semibold text-green">
            <BadgeCheck className="size-4" /> Limited-time launch offer: {SITE.freeMonths} months free
          </p>
          <h1 className="mx-auto mt-5 max-w-4xl text-4xl font-bold leading-tight text-navy sm:text-6xl">
            School management software that runs your <span className="text-orange">whole school</span>
          </h1>
          <p className="lead mx-auto mt-5 max-w-2xl">Admissions, attendance, fees, timetable, exams, report cards, transport and a parent app, built for Indian schools and priced per student.</p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <a href={APP.register} className="btn btn-primary">
              Register your school <ArrowRight className="size-5" />
            </a>
            <Link href="/features" className="btn btn-ghost">See all features</Link>
          </div>
          <div className="relative mx-auto mt-12 max-w-5xl">
            <Shot priority caption={false} shot={{ src: "/screens/dashboard.webp", alt: "EduCentrex dashboard showing students present, fees collected, classes pending attendance and upcoming events", caption: "" }} />
            <Art name="fees" className="pointer-events-none absolute -left-32 -bottom-14 hidden w-52 drop-shadow-xl xl:block" />
            <div className="absolute -bottom-8 -right-6 hidden w-44 md:block lg:-right-16 lg:w-52">
              <Shot caption={false} shot={{ src: "/screens/mobile-dashboard.webp", alt: "The same dashboard on a phone", caption: "", phone: true }} />
            </div>
          </div>
        </div>
        <div className="wrap grid gap-4 py-16 sm:grid-cols-2 lg:grid-cols-4">
          {PROOF.map((p) => (
            <div key={p.title} className="card">
              <p.icon className="size-7 text-blue" aria-hidden />
              <h2 className="mt-3 text-lg font-semibold">{p.title}</h2>
              <p className="mt-1 text-muted">{p.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* The direct answer, for people and answer engines */}
      <section className="border-y border-line bg-canvas">
        <div className="wrap grid items-center gap-8 py-14 md:grid-cols-[1fr_1.5fr]">
          <Art name="school" className="mx-auto w-full max-w-sm" />
          <div>
            <h2 className="h2">What is EduCentrex?</h2>
            <p className="lead mt-4">
              EduCentrex is web and mobile school management software (school ERP) for Indian K-12 schools. The school office, teachers, accountant, drivers and parents work from one set of records, so a detail typed once shows up everywhere it is needed.
            </p>
            <p className="lead mt-3">
              It is made by {SITE.company.name} in {SITE.company.state}. Every module is included in one per-student price.
            </p>
          </div>
        </div>
      </section>

      {/* Features */}
      <div id="features">
        {rows.map((f, i) => (
          <section key={f.slug} id={f.slug} className={`scroll-mt-20 py-16 ${i % 2 ? "bg-canvas" : ""}`}>
            <div className={`wrap grid items-center gap-10 ${i % 2 ? "lg:grid-cols-[1.15fr_0.85fr]" : "lg:grid-cols-[0.85fr_1.15fr]"}`}>
              <div className={i % 2 ? "lg:order-2" : ""}>
                <Art name={f.art} className="-ml-4 w-56 sm:w-64" />
                <p className="eyebrow mt-2">{f.nav}</p>
                <h2 className="h2 mt-2">{f.title}</h2>
                <p className="lead mt-3">{f.answer}</p>
                <ul className="mt-5 space-y-2.5">
                  {f.highlights.map((h) => (
                    <li key={h} className="flex gap-3">
                      <Check className="mt-1 size-5 shrink-0 text-green" aria-hidden />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
                <Link href={`/features/${f.slug}`} className="mt-6 inline-flex items-center gap-2 font-semibold text-blue hover:underline">
                  More about {f.nav.toLowerCase()} <ArrowRight className="size-4" />
                </Link>
              </div>
              <div className={i % 2 ? "lg:order-1" : ""}>
                {f.shots[0] ? (
                  <Shot shot={f.shots[0]} />
                ) : (
                  <div className="card grid gap-3 sm:grid-cols-2">
                    {f.groups[0]!.points.map((p) => (
                      <p key={p} className="rounded-xl bg-canvas px-4 py-3 font-medium">{p}</p>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        ))}
      </div>

      {/* Before and after */}
      <section className="wrap py-16">
        <h2 className="h2 text-center">What changes when the registers go away?</h2>
        {/* On a phone each row becomes its own block, so the EduCentrex column is never off screen. */}
        <div className="mt-8 overflow-hidden rounded-2xl border border-line">
          <table className="block w-full text-left md:table">
            <thead className="hidden bg-navy text-white md:table-header-group">
              <tr>
                <th scope="col" className="px-5 py-3">Everyday work</th>
                <th scope="col" className="px-5 py-3">With registers and Excel</th>
                <th scope="col" className="px-5 py-3">With EduCentrex</th>
              </tr>
            </thead>
            <tbody className="block divide-y divide-line md:table-row-group">
              {COMPARE.map(([work, before, after]) => (
                <tr key={work} className="block py-2 md:table-row md:py-0">
                  <th scope="row" className="block px-5 py-1.5 font-semibold md:table-cell md:py-3">{work}</th>
                  <td className="block px-5 py-1.5 text-muted md:table-cell md:py-3"><X className="mr-2 inline size-4 text-red-500" aria-hidden /><span className="sr-only">Before: </span>{before}</td>
                  <td className="block px-5 py-1.5 md:table-cell md:py-3"><Check className="mr-2 inline size-4 text-green" aria-hidden /><span className="font-semibold text-green md:hidden">EduCentrex: </span>{after}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Roles */}
      <section className="bg-canvas py-16">
        <div className="wrap">
          <h2 className="h2 text-center">Who uses EduCentrex in a school?</h2>
          <p className="lead mx-auto mt-3 max-w-2xl text-center">Each person signs in to their own screens. The school admin decides what each role can see and change.</p>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {ROLES.map((r) => (
              <div key={r.role} className="card">
                <h3 className="text-lg font-semibold text-navy">{r.role}</h3>
                <p className="mt-1 text-muted">{r.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security */}
      <section className="wrap grid items-center gap-10 py-16 md:grid-cols-[1fr_1.3fr]">
        <Art name="security" className="mx-auto w-full max-w-sm" />
        <div>
          <p className="eyebrow">Security</p>
          <h2 className="h2 mt-2">Children&apos;s records deserve a locked door</h2>
          <ul className="mt-5 grid gap-3 sm:grid-cols-2">
            {[
              [ShieldCheck, "Encrypted connection (HTTPS) everywhere"],
              [Building2, "One school can never read another's data"],
              [BadgeCheck, "Role permissions checked on the server"],
              [History, "A history of who changed what, and when"],
              [Smartphone, "App sign-ins kept in the phone's secure storage"],
              [Languages, "Passwords stored only as one-way hashes"],
            ].map(([Icon, text]) => {
              const I = Icon as typeof ShieldCheck;
              return (
                <li key={text as string} className="flex gap-3 rounded-xl border border-line p-4">
                  <I className="size-5 shrink-0 text-blue" aria-hidden />
                  <span>{text as string}</span>
                </li>
              );
            })}
          </ul>
          <Link href="/security" className="mt-6 inline-flex items-center gap-2 font-semibold text-blue hover:underline">
            How we protect data <ArrowRight className="size-4" />
          </Link>
        </div>
      </section>

      {/* Start */}
      <section className="bg-canvas py-16">
        <div className="wrap">
          <h2 className="h2 text-center">How does a school get started?</h2>
          <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="card">
                <span className="grid size-10 place-items-center rounded-full bg-orange-soft text-lg font-bold text-orange-ink">{i + 1}</span>
                <h3 className="mt-3 text-lg font-semibold">{s.title}</h3>
                <p className="mt-1 text-muted">{s.text}</p>
              </li>
            ))}
          </ol>
          <p className="mx-auto mt-8 max-w-3xl text-center text-sm text-muted">Not built yet, so you know before you decide: {NOT_YET.join(", ").toLowerCase().replace("sms", "SMS").replace("iphone", "iPhone")}.</p>
        </div>
      </section>

      {/* FAQ */}
      <section className="wrap max-w-3xl py-16">
        <h2 className="h2 text-center">Questions schools ask</h2>
        <div className="mt-8">
          <FaqList items={HOME_FAQS} />
        </div>
        <p className="mt-4 text-center">
          <Link href="/faq" className="font-semibold text-blue hover:underline">All questions and answers</Link>
        </p>
      </section>

      <CtaBand />
    </>
  );
}
