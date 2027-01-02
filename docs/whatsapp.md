# WhatsApp messages to parents

Sent through Meta's WhatsApp Cloud API from the EduCentrex number. Each message is charged to the platform's Meta account.

## Who may send

Two switches, both on the school's own record (`Tenant.whatsapp`); every medium and branch of a school goes by it.

1. **Super admin's permission** (`allowed`, off until given): the school's page under Schools > "WhatsApp messages" > Allow for this school
   (`PUT /api/v1/tenants/:id/whatsapp { allowed }`, approved schools only).
2. **The school's switch** (`enabled`, on from the start): Settings > School details > "Send WhatsApp messages to parents", for the school
   administrator, shown only once permission is given (`GET` / `PUT /api/v1/whatsapp`). Taking the permission back keeps the school's choice.

Messages also stop while the school is suspended.

## What is sent

| Template (Utility, `en`) | When | Values |
|---|---|---|
| `fee_due_instalment` | the daily fee reminder (docs/fees.md), and the WhatsApp button that reminds one parent | school, student, the fees asked for (up to 3 names), amount, earliest due date |
| `fee_due_reminder` | the same, when Meta cannot use `fee_due_instalment` | amount, student, school, earliest due date |
| `fee_receipt_pdf` (header: Document) | by itself, when the school takes a payment, or marks a cheque or draft cleared; not for an uploaded old payment. Again with the receipt's WhatsApp button | school, amount, student, receipt number, paid on, paid so far this session, still to pay, what is next |
| `fee_receipt` | the same without the PDF: Meta cannot use `fee_receipt_pdf`, or the PDF could not be drawn or uploaded | school, amount, student, receipt number, paid on |
| `school_document_pdf` (header: Document) | the WhatsApp button of a fee bill, total receipt, money given back, event receipt, or a receipt whose cheque is not cleared | school, student, the paper, one line about it ("Rs 5,000 to pay now") |
| `admission_inquiry_banner` (picture), else `admission_inquiry` | the WhatsApp button of a family's open admission inquiry (below); never by itself | parent, what they did ("visiting", "calling", "contacting"), school, inquiry number, child, class asked for, the school's phone |
| `school_visit_banner` (picture), else `school_visit` | the same button for a teacher, a staff member or anyone else who came | name, school, what they came for ("Teacher's job (Maths)", "General inquiry"), date, the school's phone |
| `admission_confirmed_banner` (picture), else `admission_confirmed` | by itself, when one child is admitted with the form (website or staff app, from an inquiry too); **not** for a bulk import | student, school, admission number, class, roll number, admission date, session |
| `staff_attendance_report` | once on each school day, to the school's own number | school, date, present, absent, on leave, not marked (counts), then the names of the absent and of those not marked |

The words of a template live on Meta (WhatsApp Manager > Message templates); a change there needs Meta's review. The code sends only the values.

**Approved by Meta on 2026-12-17** (both Utility, submitted the same day). The two older templates above stay as the fallback.

`fee_receipt_pdf`, Utility, English (`en`), header type **Document**:

```
Dear Parent,
{{1}} has received Rs {{2}} towards the fees of {{3}}.
Receipt no. {{4}} dated {{5}}.
Paid so far this session: Rs {{6}}
Still to pay: Rs {{7}}
Next due: {{8}}
The receipt is attached as a PDF.
```

`fee_due_instalment`, Utility, English (`en`), no header:

```
Dear Parent,
This is a fee reminder from {{1}} for {{2}}.
Fee: {{3}}
Amount: Rs {{4}}
Due date: {{5}}
Please pay the fee on time. If you have already paid, please ignore this message.
```

### The newer design, with the school's own banner (2026-12-27)

Approved on 2026-12-27, in the AlphaTechnoIT account the server sends from and in the older QuantraByte one. The same values in the same order as the older one; bold words, a few
emojis, the footer "Sent with EduCentrex" and a button.

| Newest | Header | Button | When Meta cannot use it |
|---|---|---|---|
| `fee_due_instalment_banner` | picture | EduCentrex Parent App (Play Store) | `fee_due_instalment`, then `fee_due_reminder` |
| `fee_receipt_pdf_new` | the receipt's PDF | EduCentrex Parent App | `fee_receipt_pdf`, then the two below |
| `fee_receipt_banner` | picture | EduCentrex Parent App | `fee_receipt` |
| `staff_attendance_banner` | picture | Open EduCentrex (educentrex.in) | `staff_attendance_report` |

`fee_due_reminder_banner` is on Meta too, but the code does not use it. The code for the sign-in (`otp_verification`) has Meta's own fixed look.

- **The picture** is a blackboard with that school's name and logo (`services/schoolBanner.ts`), drawn as a PDF and made a JPEG by Ghostscript.
  It is put up once for each school and kind and used for 20 days; a new name or logo makes a new one.
- No logo, or one that cannot be drawn (WebP): the first letters of the name. A name in a script other than English or Hindi: no banner.
- No banner for any reason: the older template goes, without a picture. After a failure it is tried again 10 minutes later.
- A template Meta could not use is not tried again for an hour (`services/newestTemplate.ts`), so the newer ones start by themselves once approved.

The PDF is uploaded to Meta for each message (`/{phone number id}/media`) and named by its id in the header. Sharing a receipt with "Send to app"
sends the app notification only, so a parent is not charged a second WhatsApp message.

### Admission inquiry and admission (2026-12-27)

The owner: an inquiry should get a "thank you for visiting", an admission a confirmation with the student's details; the inquiry's only with a button ("save krte waqt mt bhejo, button do"), the admission's by itself. **Approved in the QuantraByte account** (submitted 2026-12-28); submitted in the AlphaTechnoIT
account on 2026-12-31. While a template is not approved Meta refuses it, nothing reaches the parent and the refusal is only logged. **Never Marketing** (the owner, 2026-12-28): the words only confirm what
was noted. If Meta calls one Marketing, change its words and submit again; do not use it as Marketing.
Meta reads "sign in ... with this mobile number" as a login code (Authentication) and refuses it, so the admission message does not say it. All Utility, `en`, footer "Sent with EduCentrex". The banner ones have an Image header; the plain ones have the same words and no header.

`admission_inquiry_banner`, `admission_inquiry` (no button: this family cannot sign in to the parent app yet):

```
Dear {{1}},
your admission inquiry is registered. Thank you for {{2}} our school, *{{3}}*. 🙏

📝 Inquiry no.: *{{4}}*
🎓 Child: *{{5}}*
📘 Class: *{{6}}*

We will contact you about this inquiry. For any question, please call *{{7}}*.
If you did not make this inquiry, please ignore this message.
```

`school_visit_banner`, `school_visit` (no button):

```
Dear {{1}},
your visit is noted. Thank you for visiting our school, *{{2}}*. 🙏

📝 About: *{{3}}*
📅 Date: *{{4}}*

We will call you if we need anything more. For any question, please call *{{5}}*.
If you did not visit us, please ignore this message.
```

`admission_confirmed_banner`, `admission_confirmed` (button "EduCentrex Parent App", the Play Store page):

```
Dear Parent,
the admission of *{{1}}* at *{{2}}* is confirmed. 🎉

🆔 Admission no.: *{{3}}*
📘 Class: *{{4}}*
🔢 Roll no.: *{{5}}*
📅 Admission date: *{{6}}*
📚 Session: *{{7}}*

Please give the admission number when you contact the school. You can see attendance and fees in the EduCentrex Parent App.
```

- **The inquiry's button** asks "Send on WhatsApp?" first: "Save & send on WhatsApp" in the new inquiry's window (it is saved either way), and on the list and the
  inquiry's page; on the phone after saving and in the opened row. `POST /inquiries/:id/whatsapp` and `/inquiries/people/:id/whatsapp` (`inquiries.manage`), with the
  codes of the table below; a closed inquiry is refused (`INQUIRY_CLOSED`: the message says the school will get back to them).
- The admission message goes to the **primary guardian's** mobile, the inquiry's to the number the desk wrote.
- No class asked for: "Not decided yet". No roll number: "Not given yet". No phone on the branch or the school: "the school office".

Attendance is **not** sent on WhatsApp (the owner, 2026-12-14, and again 2027-01-02): parents see it in the parent app, which also rings their phone
(docs/notifications.md). The `attendance_absent` template is approved in the QuantraByte account only, and unused.

- The fee messages: one message per child, to the **primary guardian's** mobile. It does not need the parent to have used the app.
- Reminders go only for active students; a **receipt** also goes for one who is no longer active (their family paid).
- "Still to pay" and "what is next" count every session, and say when a cheque is not cleared yet. A reminder names the session of an earlier year's fee.
  On a receipt of a session that is not the running one, "paid so far" names it: "5,000 (session 2025-2026)".
- A receipt cancelled before its message goes is not sent.
- Sent after the school's action has answered; a failure is logged and never fails the action.
- **Tried again** (after 2 s and 10 s) only when Meta says it is busy (rate limits `4`, `80007`, `130429`, `131056`, service `131016`, HTTP 429): it said
  no, so nothing goes twice. The PDF upload is tried twice.
- **The older template goes** only when Meta cannot use the newer one (`132000`, `132001`, `132005`, `132007`, `132012`, `132015`, `132016`, `131052`,
  `131053`). A wrong number, a payment problem or a time-out sends nothing more: after a time-out the message may already have gone.
- A shutdown waits up to 5 seconds for messages still going out; one that takes longer is lost.
- Parents must have agreed to receive WhatsApp messages from the school (Meta's rule); the school's switch says so.
- The parent app's **sign-in code** (`otp_verification`) is not under these switches: without it a parent could not sign in (docs/parent-app-login.md).

## Sent with a button

Every WhatsApp button (website and staff app) asks "Send on WhatsApp?" with the number, then sends through Meta at once; WhatsApp is never opened. Routes: `POST /fees/students/:id/remind` and
`POST /accounts/papers/:kind/:id/whatsapp`. The person waits for Meta's answer and sees the number it went to, or why it did not go:

| Code | Why |
|---|---|
| `WHATSAPP_NOT_ALLOWED`, `WHATSAPP_OFF` | no permission from the super admin; the school switched it off |
| `WHATSAPP_NO_MOBILE` | no parent of the child has a number (the primary guardian's, else another's, is used) |
| `WHATSAPP_JUST_SENT` | the same message was asked for less than a minute ago |
| `WHATSAPP_NOT_READY` | Meta has not approved the template yet |
| `WHATSAPP_NO_ACCOUNT` | the number is not on WhatsApp (when Meta says so at once) |
| `WHATSAPP_NOT_SENT`, `WHATSAPP_UNAVAILABLE` | Meta refused it; the server has no WhatsApp settings |
| `WHATSAPP_NO_ANSWER` | a time-out: the message may have gone, so the same one waits a minute |

A cancelled receipt or voucher is not sent. Each press is one more paid message.

`school_document_pdf`, Utility, English (`en`), header type **Document**, footer "Sent with EduCentrex", button "EduCentrex Parent App" (the Play Store
page). Approved on 2026-12-27 in the QuantraByte account, submitted in the AlphaTechnoIT account on 2026-12-31; if Meta ever stops it, these papers answer `WHATSAPP_NOT_READY`:

```
Dear Parent,
*{{1}}* has sent you a document for *{{2}}*.

📄 Document: *{{3}}*
ℹ️ Details: *{{4}}*

The document is attached above as a PDF.
```

## Daily staff attendance report

Settings > School details, under the WhatsApp switch: the **number** the report goes to (empty: no report) and **the time** (11:00 unless the
school chose another, 7 AM to 9 PM) (`PUT /api/v1/whatsapp/staff-report { mobile, time }`). It needs the super admin's permission and the
school's switch on.

- Teachers and staff together, all mediums and branches, a person who works on two of them once. Late counts as present.
- Not sent on a day the school is closed: a day no timing runs (Sunday when none is set) or a holiday on the calendar.
- At the chosen time people who have not marked are "not marked yet", not absent, until school ends or the school marks them.
- At most once a day. A server that comes up late still sends it, until 10 PM. A number first saved after the time gets today's report
  within a few minutes. A name line is cut to 12 names ("and 3 more").

Server settings: `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` (without both nothing is sent). Code: `backend/src/main/whatsapp/`.

## The Meta account

Since 2026-12-31 the live server sends from **AlphaTechnoIT's** EduCentrex account (phone number id `1473398982533591`); before that it was
QuantraByte's (`1540007449195545`). The code does not name an account: only the two server settings above say which one is used. They are in
Coolify's Environment Variables, and a change needs a new deployment.

- **Change both together.** A token of one account with the number of the other sends nothing, and parents cannot sign in to their app,
  because the sign-in code uses the same two settings.
- The token belongs to the system user `educentrex-server` in AlphaTechnoIT. "Revoke tokens" there stops the live server's messages at once.
  It never goes in the code, a document or a chat.
- A new template, or a change to one, is made in the AlphaTechnoIT account. The code can use it only once it is Active there.
- To go back to QuantraByte: a new token from that account and its number id, both together. Leave that account and its templates as they are
  until the new one has worked for a while.
