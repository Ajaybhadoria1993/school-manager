import { CtaBand } from "@/components/CtaBand";
import { PageHead } from "@/components/PageHead";
import { pageMeta } from "@/lib/seo";
import { SITE } from "@/lib/site";

export const metadata = pageMeta("About EduCentrex", `EduCentrex is school management software made by ${SITE.company.name} in ${SITE.company.city} and ${SITE.company.otherCity}, ${SITE.company.state}.`, "/about");

const VALUES = [
  { title: "Built around real school work", text: "Admission day, fee day, exam week and the morning bus: the screens follow how a school actually works." },
  { title: "Simple for the office", text: "Step-by-step forms, first-time guides and Excel upload, so staff do not need training to begin." },
  { title: "Honest about what is ready", text: "We list only what is built. What is not built yet is said plainly." },
  { title: "Careful with children's data", text: "Each school's records are separated, access is by role, and every change is recorded." },
];

export default function About() {
  return (
    <>
      <PageHead eyebrow="About us" title="Software for schools, made in Madhya Pradesh" lead={`EduCentrex is a product of ${SITE.company.name}, with offices in ${SITE.company.city} and ${SITE.company.otherCity}. We build it so that a school types a detail once and finds it everywhere.`} art="school" trail={[{ name: "About", path: "/about" }]} />
      <section className="wrap py-14">
        <h2 className="h2">What we care about</h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {VALUES.map((v) => (
            <div key={v.title} className="card">
              <h3 className="text-lg font-semibold text-navy">{v.title}</h3>
              <p className="mt-1 text-muted">{v.text}</p>
            </div>
          ))}
        </div>
        <p className="lead mt-8">
          More about the company at{" "}
          <a href={SITE.company.url} className="font-semibold text-blue underline">alphatechnoit.com</a>.
        </p>
      </section>
      <CtaBand />
    </>
  );
}
