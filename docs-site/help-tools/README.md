# Help guide pictures

The guides at docs.educentrex.in are written in `lib/help/`. Their pictures are taken from the real app, on your computer, with a made-up
school (`backend/guide/seed.ts`). Every step is clicked: if the app no longer shows what a step names, the run fails.

Run this again after a screen of the app changes.

1. A local MongoDB only for the guide (it is wiped on every run):

       docker run -d --name educentrex-guide-mongo -p 127.0.0.1:27019:27017 mongo:7

2. The API, in `backend/`:

       MONGODB_URI=mongodb://127.0.0.1:27019/school_erp_guide PORT=5001 CLIENT_URL=http://localhost:5174 \
       TURNSTILE_SECRET_KEY= GOOGLE_CLIENT_ID= SMTP_HOST= BREVO_API_KEY= npx tsx src/server.ts

3. The web app, in `FrontEnd-React/`:

       VITE_DEV_API_TARGET=http://localhost:5001 VITE_TURNSTILE_SITE_KEY= VITE_GOOGLE_CLIENT_ID= npx vite --port 5174 --strictPort

4. In `docs-site/`:

       node help-tools/capture.mjs                        every guide (about 15 minutes)
       node help-tools/capture.mjs --keep add-student     one guide, without building the demo school again
       HELP_VISIBLE=1 node help-tools/capture.mjs         watch the clicks in a window

The pictures go to `public/shots/`, and `lib/help/checked.json` keeps the day each guide was last checked: the page shows it.
`help-tools/probe.mjs` lists what a page of the app shows, for writing a new step.
