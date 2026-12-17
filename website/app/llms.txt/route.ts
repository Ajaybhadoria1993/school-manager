import { FEATURES, NOT_YET } from "@/lib/features";
import { absolute } from "@/lib/seo";
import { SITE } from "@/lib/site";

export const dynamic = "force-static";

/** A short map of the site for AI assistants (llmstxt.org), written from the same data as the pages. */
export function GET() {
  const text = `# ${SITE.name}

> ${SITE.description}

${SITE.name} is made by ${SITE.company.name} (${SITE.company.city} and ${SITE.company.otherCity}, ${SITE.company.state}, India). It is used in a web browser, with Android apps for staff and parents. Price is per active student per month with all modules included; as a limited-time launch offer, new schools get ${SITE.freeMonths} months free. Not built yet: ${NOT_YET.join(", ")}.

## Features
${FEATURES.map((f) => `- [${f.nav}](${absolute(`/features/${f.slug}`)}): ${f.answer}`).join("\n")}

## Company and policies
- [Pricing](${absolute("/pricing")}): how billing works
- [Security](${absolute("/security")}): how school data is protected
- [Help guide](${SITE.docs}/llms.txt): step-by-step guides with pictures for every part of the app
- [FAQ](${absolute("/faq")}): common questions
- [Contact](${absolute("/contact")}): ${SITE.email.contact}, ${SITE.phones.join(", ")}
- [Privacy Policy](${absolute("/privacy")})
- [Terms & Conditions](${absolute("/terms")})
- [Cancellation & Refunds](${absolute("/refund-policy")})
- [Data Deletion](${absolute("/data-deletion")})

## Optional
- [Full details in one file](${absolute("/llms-full.txt")})
`;
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
