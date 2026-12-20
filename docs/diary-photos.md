# Photos of class work and homework

A teacher writing a day's diary (CW & Homework, or a class's Diary tab) can attach photos to the class work, the homework, or both. Words are
then optional: a photo alone is enough. Built 2026-12-04, modelled on the "Manual Prescription" upload of MediArogya.

## For the teacher

**Add photo** under Class work or Homework offers three ways:

| Way | What happens |
|---|---|
| Drag a file or **browse** | A JPG, PNG, WebP or PDF of this computer |
| **Take a photo** | This device's camera |
| **Scan from phone** | A QR code; the phone that scans it sends one picture, and it appears on the computer |

The photo waits in the window until **Save**. Up to 3 files for each half. A picture is made smaller in the browser (1600 px, JPEG); a PDF
or picture over 2 MB is refused (a PDF up to 10 MB is taken and compressed: docs/file-storage.md). Saved ones show as **Photo 1** buttons and are fetched only when opened.

## Who sees them

Whoever may see that diary: the school, the class's teachers (the helper too), and the child's parents
(`GET /api/v1/parent/children/:id/diary` lists `files`; `.../diary/files/:fileId` opens one).

## API

- `PUT /api/v1/classroom/diary`: plain JSON as before, or multipart with the words as JSON in `data` (plus `removeFileIds`) and files in
  `taughtFiles` / `homeworkFiles`.
- `GET /api/v1/classroom/diary/files/:id`
- `/api/v1/phone-uploads`: `POST /` makes a code, `GET /:id`, `GET /:id/file`, `DELETE /:id` (signed in, only the person who made it);
  `GET /phone` and `POST /phone` are the phone's, with no sign-in. The code goes in the `X-Upload-Link` header, never in the address.

Limits (`middleware/rateLimit.ts`): the app's general limit is 600 requests in 15 minutes for each signed-in person (without a sign-in,
for each internet address). The computer's every-3-seconds asking is not part of it; it has its own 600 per person. The phone's two
calls have 30 per code.

A code lasts 10 minutes, takes one file, and only its hash is stored. Closing the window deletes it.

## Trying the QR code on a developer's computer

A phone cannot open `localhost`. Start the web app with `npm run dev -- --host`, open it by the **Network** address it prints, with the
phone on the same Wi-Fi. On a deployed site nothing is needed. `VITE_PUBLIC_APP_URL` overrides the address in the QR code.

The computer's own live camera needs `localhost` or https; elsewhere **Take a photo** asks the browser for a file instead.

## Not built

- The parent app does not show the photos yet (the API sends them).
- One scan sends one picture; for a second page, open Add photo again.
