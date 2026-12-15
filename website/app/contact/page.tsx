import Link from "next/link";
import { Mail, MapPin, Phone, ShieldAlert } from "lucide-react";
import { ContactForm } from "@/components/ContactForm";
import { PageHead } from "@/components/PageHead";
import { pageMeta } from "@/lib/seo";
import { SITE } from "@/lib/site";

export const metadata = pageMeta("Contact Us", `Contact EduCentrex for a demo, price or support: ${SITE.email.contact}, ${SITE.phones[0]}, ${SITE.company.city}, ${SITE.company.state}.`, "/contact");

export default function Contact() {
  return (
    <>
      <PageHead eyebrow="Contact us" title="Talk to us about your school" lead="Ask for a demo, a price for your student count, or help with your account." art="support" trail={[{ name: "Contact", path: "/contact" }]} />
      <section className="wrap grid gap-10 py-14 lg:grid-cols-[1fr_1.4fr]">
        <div className="space-y-4">
          <div className="card">
            <Mail className="size-6 text-blue" aria-hidden />
            <h2 className="mt-2 text-lg font-semibold">Email</h2>
            <p className="text-muted">Demo and price: <a className="text-blue underline" href={`mailto:${SITE.email.contact}`}>{SITE.email.contact}</a></p>
            <p className="text-muted">Support: <a className="text-blue underline" href={`mailto:${SITE.email.support}`}>{SITE.email.support}</a></p>
          </div>
          <div className="card">
            <Phone className="size-6 text-blue" aria-hidden />
            <h2 className="mt-2 text-lg font-semibold">Phone</h2>
            {SITE.phones.map((p) => (
              <p key={p}><a className="text-muted hover:text-blue" href={`tel:${p.replace(/\s/g, "")}`}>{p}</a></p>
            ))}
          </div>
          <div className="card">
            <MapPin className="size-6 text-blue" aria-hidden />
            <h2 className="mt-2 text-lg font-semibold">Office</h2>
            <address className="not-italic text-muted">
              {SITE.company.name}
              <br />
              {SITE.company.street}, {SITE.company.city}
              <br />
              {SITE.company.state} {SITE.company.pincode}, India
              <br />
              Also in {SITE.company.otherCity}
            </address>
          </div>
          <div className="card">
            <ShieldAlert className="size-6 text-orange" aria-hidden />
            <h2 className="mt-2 text-lg font-semibold">Privacy or security concern?</h2>
            <p className="text-muted">
              See the <Link href="/privacy#grievance" className="text-blue underline">grievance contact</Link> or <Link href="/security#report" className="text-blue underline">report a security issue</Link>.
            </p>
          </div>
        </div>
        <div>
          <h2 className="mb-4 text-2xl font-bold text-navy">Send a message</h2>
          <ContactForm />
        </div>
      </section>
    </>
  );
}
