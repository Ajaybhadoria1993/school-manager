# EduCentrex website

The public site at `https://educentrex.in`: landing page, features, pricing, about, contact, FAQ and the policy pages.
Next.js (App Router) with Tailwind, built to plain files (`out/`). The web app (`../FrontEnd-React`) is a separate program
on the same address.

## Run it

```
npm install
npm run dev         # http://localhost:3100
npm run build       # writes out/
npm run preview     # serves out/ the way the live server does, on 3100
npm run typecheck
```

"Sign in" and "Register school" go to `/login` and `/signup`, which belong to the web app. They do not open from this
folder's own server.

## Where to change what

| What | File |
|---|---|
| Company name, address, emails, phones, free months, policy date | `lib/site.ts` |
| Features: headings, text, screenshots, "not built yet" list | `lib/features.ts` |
| Questions and answers (page, search data and `llms-full.txt`) | `lib/faq.ts` |
| Title, description, structured data | `lib/seo.ts` |
| Drawings (gift box, fee receipt, bus and the rest) | `components/Art.tsx` |
| Screenshots | `public/screens/*.webp` |
| Share picture (1200 x 630) | `public/og.png` |
| Privacy, Terms, Security, Refunds, Data deletion | `app/<name>/page.tsx` |
| Security researchers' contact | `public/.well-known/security.txt` (renew before its `Expires` date) |

`/llms.txt`, `/llms-full.txt`, `/sitemap.xml` and `/robots.txt` are made from the same files at build time.

## Keep it true

The pages state what the software does and how it keeps data. When that changes (a module, a payment gateway, a new
outside service, how long something is kept, the backup rule), change the pages and `policiesUpdated` in `lib/site.ts`
in the same piece of work. The screenshots show made-up sample data; never publish a real school's screen.

## Live

`../deploy/Dockerfile.web` builds this folder and `../deploy/Caddyfile` serves it: an address with a file here is served
from here, everything else goes to the web app. A new page must not use an address the web app already has. It goes live
with a redeploy.
