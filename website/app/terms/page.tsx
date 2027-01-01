import Link from "next/link";
import { LegalPage } from "@/components/LegalPage";
import { pageMeta } from "@/lib/seo";
import { SITE } from "@/lib/site";

export const metadata = pageMeta("Terms & Conditions", "The terms for using EduCentrex school management software: accounts, school responsibilities, subscription and payment, data ownership, suspension and liability.", "/terms");

const contact = <a href={`mailto:${SITE.email.contact}`}>{SITE.email.contact}</a>;

export default function Terms() {
  return (
    <LegalPage
      title="Terms & Conditions"
      lead="The agreement between your school and us when you use EduCentrex."
      path="/terms"
      art="team"
      sections={[
        {
          id: "agreement",
          heading: "The agreement",
          body: (
            <>
              <p>These terms are between <strong>{SITE.company.name}</strong> (&quot;we&quot;), {SITE.company.city}, {SITE.company.state}, and the school or institution that registers for EduCentrex (&quot;the school&quot;). By registering or using the service you accept them. The person who registers confirms they are authorised to do so for the school.</p>
              <p>Teachers, staff, drivers and parents who use EduCentrex through a school must also follow these terms. They are read with our <Link href="/privacy">Privacy Policy</Link> and <Link href="/refund-policy">Cancellation &amp; Refund Policy</Link>.</p>
            </>
          ),
        },
        {
          id: "service",
          heading: "The service",
          body: (
            <p>EduCentrex is online software for school administration, with web and mobile apps. We may improve, change or retire features. If we remove a feature a school materially depends on, we will give reasonable notice.</p>
          ),
        },
        {
          id: "accounts",
          heading: "Registration and accounts",
          body: (
            <ul>
              <li>Registration details must be true and kept current. We review each school and may approve, send back or refuse a registration.</li>
              <li>Each user needs their own login. The school decides who gets one and what they may do, and is responsible for what is done through its accounts.</li>
              <li>Passwords and one-time codes must be kept secret. Tell us at once if you suspect misuse.</li>
            </ul>
          ),
        },
        {
          id: "school-duties",
          heading: "The school's responsibilities",
          body: (
            <ul>
              <li>Have the right to collect and use the data you enter, and obtain the consent of parents or guardians where the law requires it, especially for children&apos;s data.</li>
              <li>Obtain parents&apos; agreement before turning on WhatsApp messages to them.</li>
              <li>Check important outputs (fee receipts, report cards, certificates, ID cards) before issuing them.</li>
              <li>Follow the laws, board rules and fee regulations that apply to your school.</li>
              <li>Use the transport features alongside, not in place of, your own child-safety arrangements.</li>
            </ul>
          ),
        },
        {
          id: "acceptable-use",
          heading: "Acceptable use",
          body: (
            <>
              <p>You must not:</p>
              <ul>
                <li>try to reach another school&apos;s data or bypass permissions or security;</li>
                <li>upload unlawful, harmful or infringing content, or malware;</li>
                <li>send spam or harassing messages through the service;</li>
                <li>copy, resell or reverse engineer the software, or overload it with automated requests.</li>
              </ul>
            </>
          ),
        },
        {
          id: "chat",
          heading: "Chat and messages",
          body: (
            <>
              <p>Chat lets the people of a school, and its parents, write to each other. It is for school matters. In chat you must not:</p>
              <ul>
                <li>abuse, threaten, bully or harass anyone, or attack people for their religion, caste, gender, language, disability or where they come from;</li>
                <li>send anything sexual or indecent, or anything that exploits a child or puts one at risk;</li>
                <li>send spam, cheat anyone or pretend to be someone else;</li>
                <li>share another person&apos;s private details without their permission;</li>
                <li>send anything else that the law does not allow.</li>
              </ul>
              <p>Inside a chat you can <strong>report</strong> a message or a person, <strong>hide</strong> a message and <strong>block</strong> a person. The school&apos;s administrator and principal cannot be blocked, but they can be reported.</p>
              <p>A report goes to the school&apos;s administrator and principal. One about either of them also comes to us. The school may remove the message, stop that person&apos;s chat or close their login, and we may suspend an account that breaks these terms. Where a child is at risk or the law requires it, the school or we may tell the police or the authority concerned.</p>
            </>
          ),
        },
        {
          id: "payment",
          heading: "Free period, subscription and payment",
          body: (
            <ul>
              <li>A free period may be given from the day a school is approved. At present it is a limited-time launch offer of {SITE.freeMonths} months. We may change or end the offer for schools that register later. The date a school's free period ends is shown in its account.</li>
              <li>After it, the fee is charged per active student per month, at the rate of the student-count slab, billed monthly or yearly. The amount is shown before payment. Taxes are extra where applicable.</li>
              <li>There is no automatic debit. A payment covers the period from the day after the current cover ends.</li>
              <li>We may change prices for future periods with at least 30 days&apos; notice. A period already paid for is not re-priced.</li>
              <li>If payment is overdue we show reminders. Before restricting or suspending an account for non-payment we will give the school written notice and time to pay.</li>
            </ul>
          ),
        },
        {
          id: "data",
          heading: "Ownership of data and software",
          body: (
            <>
              <p>The school&apos;s data belongs to the school. You allow us to store and process it only to provide, secure and support the service.</p>
              <p>The software, its design, the EduCentrex name and logo belong to us. You get a non-exclusive, non-transferable right to use the service while your account is active.</p>
            </>
          ),
        },
        {
          id: "third-party",
          heading: "Other services",
          body: (
            <p>Some features depend on services we do not control, such as WhatsApp, email delivery, maps, mobile networks and phone GPS. Messages may be delayed or fail, and bus position and speed are approximate. They are not proof of an offence and not an emergency service.</p>
          ),
        },
        {
          id: "availability",
          heading: "Availability and support",
          body: (
            <p>We work to keep the service available and backed up, but do not promise uninterrupted or error-free operation. Maintenance may cause short interruptions. Support is by email at <a href={`mailto:${SITE.email.support}`}>{SITE.email.support}</a>. Keep your own exports of records that you must not lose.</p>
          ),
        },
        {
          id: "end",
          heading: "Suspension, closing and your data",
          body: (
            <ul>
              <li>You may stop using the service at any time. To close the account, write to us from the administrator&apos;s email.</li>
              <li>We may suspend an account that breaks these terms or puts the service or others at risk, and will tell the school the reason. Suspension does not delete data.</li>
              <li>Before closure you can export your lists to Excel and ask us for a copy of your data. After a confirmed closure request we delete the school&apos;s data within 30 days, except what the law requires us to keep; backups expire on their normal cycle.</li>
            </ul>
          ),
        },
        {
          id: "liability",
          heading: "Warranties and liability",
          body: (
            <>
              <p>The service is provided &quot;as is&quot;, to the extent the law allows, without implied warranties.</p>
              <p>We are not liable for indirect or consequential loss, or for loss caused by wrong data entered by users, misuse of accounts or services outside our control. Our total liability for any claim is limited to the amount the school paid us in the 12 months before the event. Nothing here limits liability that the law does not allow to be limited.</p>
            </>
          ),
        },
        {
          id: "law",
          heading: "Law, disputes and changes",
          body: (
            <>
              <p>These terms are governed by the laws of India. The courts of {SITE.company.state} have jurisdiction. Please write to us first so we can try to settle a problem.</p>
              <p>We may update these terms; the new date appears here and administrators are told about important changes. Questions: {contact}.</p>
            </>
          ),
        },
      ]}
    />
  );
}
