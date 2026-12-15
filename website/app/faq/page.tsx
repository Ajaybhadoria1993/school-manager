import { CtaBand } from "@/components/CtaBand";
import { FaqList } from "@/components/FaqList";
import { JsonLd } from "@/components/JsonLd";
import { PageHead } from "@/components/PageHead";
import { ALL_FAQS, FAQ_GROUPS } from "@/lib/faq";
import { faqLd, pageMeta } from "@/lib/seo";

export const metadata = pageMeta("FAQ — School Management Software Questions", "Answers about EduCentrex: what it is, how a school starts, price, free period, data ownership, security and backups.", "/faq");

export default function Faq() {
  return (
    <>
      <JsonLd data={faqLd(ALL_FAQS)} />
      <PageHead eyebrow="FAQ" title="Questions and straight answers" lead="What schools ask before they move their office to EduCentrex." art="support" trail={[{ name: "FAQ", path: "/faq" }]} />
      <div className="wrap max-w-3xl space-y-10 py-14">
        {FAQ_GROUPS.map((g) => (
          <section key={g.heading}>
            <h2 className="mb-4 text-2xl font-bold text-navy">{g.heading}</h2>
            <FaqList items={g.items} />
          </section>
        ))}
      </div>
      <CtaBand />
    </>
  );
}
