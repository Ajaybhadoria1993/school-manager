import { FAQ_GROUPS } from "@/lib/faq";
import { FEATURES, NOT_YET } from "@/lib/features";
import { absolute } from "@/lib/seo";
import { SITE } from "@/lib/site";

export const dynamic = "force-static";

export function GET() {
  const features = FEATURES.map(
    (f) => `## ${f.nav}
Page: ${absolute(`/features/${f.slug}`)}

${f.answer}

${f.groups.map((g) => `### ${g.heading}\n${g.points.map((p) => `- ${p}`).join("\n")}`).join("\n\n")}

${f.faqs.map((q) => `Q: ${q.q}\nA: ${q.a}`).join("\n\n")}`
  ).join("\n\n");
  const faqs = FAQ_GROUPS.map((g) => `## ${g.heading}\n\n${g.items.map((q) => `Q: ${q.q}\nA: ${q.a}`).join("\n\n")}`).join("\n\n");
  const text = `# ${SITE.name}: full product information

${SITE.description}

Maker: ${SITE.company.name}, ${SITE.company.street}, ${SITE.company.city}, ${SITE.company.state} ${SITE.company.pincode}, India.
Contact: ${SITE.email.contact} | Support: ${SITE.email.support} | ${SITE.phones.join(", ")}
Website: ${SITE.url}

Not built yet: ${NOT_YET.join(", ")}.

# Features

${features}

# Frequently asked questions

${faqs}
`;
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
