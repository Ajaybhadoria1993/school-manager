# Parent app: sign-in and APIs

Parents have no website sign-in. The parent app (React Native, a separate project) signs them in with the **mobile number the school
registered for the child's primary contact** and a **6 digit code on WhatsApp**, the same way as Medi Arogya. Built 2026-12-01 in
`backend/src/main/parents` (`ParentAuthService`).

## Who can sign in

* The number must be the **mobile of a child's primary contact** (the owner, 2026-12-20): not the "another number" box, and not another
  guardian's. The school changes the primary contact on the student's Edit page (`PATCH /students/:id/primary-guardian`).
* The school must be open (approved, not suspended).
* At least one child they are the primary contact of must be an **active** student there. A school where every child has left is not offered, and a
  session of it stops working at once.
* One number in several such schools (also two mediums or branches of one school): the parent chooses one.

## The calls

Base address `/api/v1`. Every answer is `{ success, message?, data }`; a refusal is `{ success: false, message, code }`. `message` is
written for the parent and can be shown as it is; branch on `code`.

### 1. Ask for a code

`POST /parent-auth/send-otp` `{ "mobile": "9000000001" }` (`+91` and spaces are fine)

```json
{ "expiresInSeconds": 600, "resendAfterSeconds": 60 }
```

On a development server with no WhatsApp set up, nothing is sent and the answer also has `"devOtp": "123456"` (it is printed in the server
log too).

**Resend**: `POST /parent-auth/resend-otp` with the same body.

The answer is the same whether or not the number is a parent's (`If this number is registered with a school, a code is sent on WhatsApp`), so nobody can find out which numbers are registered: a number no school has gets no message, but meets the same limits, and any code typed for it answers `OTP_INVALID`. The app should show the message as it is and let the parent type the code.

### 2. Check the code

`POST /parent-auth/verify-otp` `{ "mobile": "9000000001", "otp": "123456", "device": "android" }` (`device`: `android` or `ios`)

One school: the session.

```json
{
  "chooseSchool": false,
  "user": { "id": "...", "name": "Ravi Verma", "role": "parent", "tenantId": "...", "permissions": ["child.attendance", "..."] },
  "tenant": { "id": "...", "name": "Sunrise Public School" },
  "accessToken": "...",
  "refreshToken": "..."
}
```

Several schools: the list to choose from.

```json
{
  "chooseSchool": true,
  "selectionToken": "...",
  "schools": [
    { "tenantId": "...", "name": "Sunrise Public School", "branch": null, "medium": "English Medium", "address": "12 MG Road, Bhopal ...", "children": ["Asha Verma"] }
  ]
}
```

### 3. Choose the school (only after `chooseSchool: true`)

`POST /parent-auth/select-school` `{ "selectionToken": "...", "tenantId": "...", "device": "android" }` answers the session of step 2. The
token works once, for 10 minutes. To move to another school later, see "Switching school" below.

### Switching school, inside the app

A parent with children in two schools (also two mediums or branches) does not sign out. Both calls need the parent's session.

- `GET /parent/schools`: the schools their number opens, as in step 2, each with `current`.
- `POST /parent-auth/switch-school` `{ "tenantId": "...", "device": "android" }`: a new session of that school, without a code. Any other
  school: 403 `SCHOOL_NOT_AVAILABLE`. The app stores the new tokens and signs the old session out.

The number is read from the parent's own record, never from the request. A school that changes it signs the parent out at once.

## The session

* Send `Authorization: Bearer <accessToken>`. It lasts 15 minutes.
* `POST /auth/refresh` `{ refreshToken }` answers a new pair; keep the new refresh token each time (30 days).
* `POST /auth/logout` `{ refreshToken }` signs out. `GET /auth/me` says who is signed in.
* One session for each kind of device: signing in on a second Android phone signs the first one out.
* Send the parent to the sign-in screen when a call answers **401**, or **403** with `NO_ACTIVE_CHILD` (no child of theirs studies there
  now), `TENANT_INACTIVE` (school suspended) or `ACCOUNT_DISABLED`. A school changing the parent's number also signs them out.

## What the app can read (`/parent`, the signed-in parent's own children only)

| Call | What |
|---|---|
| `GET /parent/children` | the children, with class and roll number |
| `GET /parent/children/:id` | one child's record |
| `GET /parent/children/:id/timetable` | the class's week, once published |
| `GET /parent/children/:id/special-days` | special days from today on (the school's and the child's class's): classes, program, note, money to bring |
| `GET /parent/children/:id/attendance?month=YYYY-MM` | the month's days and the year's tally |
| `GET /parent/children/:id/diary?date=YYYY-MM-DD` | taught today and homework |
| `GET /parent/children/:id/tests` | tests and marks |
| `GET /parent/children/:id/exams` | exams, results, this week's exam days |
| `GET /parent/children/:id/leaves`, `POST` the same, `POST .../leaves/:leaveId/cancel` | the child's leave |
| `GET /parent/children/:id/bus` | route, stop, driver, live position |
| `GET /parent/children/:id/fees` | fees and receipts |
| `GET /parent/children/:id/id-card`, `/admit-card?examId=`, `/report-card?examId=` | documents |
| `GET /parent/children/:id/documents`, `GET .../documents/:key?side=`, `PUT .../documents/:key?side=` (file in `document`) | the admission papers, who gave each and when; a missing one given by the parent (docs/students.md > Documents) |
| `GET /parent/children/:id/pickups?page=`, `GET .../pickups/:pickupId/photo` | who took the child home and when, with the photo (docs/student-pickup.md); no permission needed |
| `GET /classroom/calendar?from=&to=` | holidays and events |
| `GET /notifications` | the parent's notifications (`docs/notifications.md`); use `childId` and `kind` to open a screen, `link` is a web address |
| `GET /chat/people`, `GET /chat/people/:userId`, `GET /chat/unread`, `GET` and `POST /chat/:userId/messages`, `POST /chat/:userId/read`, `/block`, `/report` and `/messages/:messageId/hide` | chat with the child's class teacher, the receptionist and the accountant (docs/chat.md); no permission needed; 403 `FEATURE_DISABLED` when the school's Chat is switched off |

Each part follows the school's Permissions (kind Parent): `user.permissions` lists what is allowed; a call that is not answers 403.

## Refusal codes of the sign-in

| Code | Status | When |
|---|---|---|
| `OTP_TOO_SOON` | 429 | asked again within a minute (`details.retryAfterSeconds`) |
| `OTP_LIMIT` | 429 | five codes in ten minutes |
| `OTP_NOT_ASKED` | 400 | resend before any code was asked for |
| ~~`OTP_NOT_SENT`~~ | | No longer answered (2026-12-17): the code is handed to WhatsApp after the answer, so the answer is the same, and as quick, for a number no school has. When WhatsApp does not take the message the code is dropped and not counted, so Resend works at once |
| `OTP_UNAVAILABLE` | 503 | a live server with no WhatsApp set up |
| `OTP_INVALID` | 400 | wrong code |
| `OTP_LOCKED` | 429 | five wrong tries: ask for a new code |
| `OTP_EXPIRED` | 400 | the code is older than ten minutes, or already used |
| `SELECTION_EXPIRED` | 400 | the school choice is over: start again |
| `SCHOOL_NOT_AVAILABLE` | 403 | that school is not open to this number |

## Trying the app before WhatsApp is set up

Put `PARENT_TEST_OTP=000000` in `backend/.env` and restart the backend: every registered parent then signs in with `000000` and nothing is
sent. A code must be asked for first, and it opens nothing for a number that is no parent's. It is ignored on a live server (`NODE_ENV` not
`development` or `test`). Remove the line once WhatsApp works.

## Store reviewer's sign-in (works on the live server)

Google's (and Apple's) reviewer cannot receive our WhatsApp. Set both in the server's environment (Coolify) and redeploy:

- `PARENT_REVIEW_MOBILE`: a made-up 10 digit number, saved as a parent's number **only in the demo school**. Never a real person's number, and
  never add it to a real school: anyone who knows the code could open that child.
- `PARENT_REVIEW_OTP`: 6 digits of your choice (not 000000 or 123456).

For that number nothing is sent, the code is never in an answer, and the usual limits on tries and on asking still apply. Every other number
works as before. Put the number and code in Play Console > App content > App access. Clear both variables to turn it off. What the demo school needs for the
review, and the words to paste beside the number: docs/play-store.md.

## Server setup (WhatsApp, Meta Cloud API)

In `backend/.env` (see `.env.example`): `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, and when they differ from the defaults
`WHATSAPP_TEMPLATE_OTP` (`otp_verification`), `WHATSAPP_LANGUAGE_CODE` (`en`), `WHATSAPP_API_VERSION` (`v25.0`). The template is an
approved **Authentication** template with a "Copy code" button. A live server (`NODE_ENV` not `development`) must have these.
