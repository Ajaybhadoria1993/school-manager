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
| `fee_due_reminder` | the daily fee reminder (docs/fees.md) | amount, student, school, earliest due date |
| `fee_receipt` | the office shares a fee receipt with "notify"; not for a cheque still to clear | school, amount, student, receipt number, paid on |

| `staff_attendance_report` | once on each school day, to the school's own number | school, date, present, absent, on leave, not marked (counts), then the names of the absent and of those not marked |

The words of a template live on Meta (WhatsApp Manager > Message templates); a change there needs Meta's review. The code sends only the values.

Attendance is **not** sent on WhatsApp (the owner, 2026-12-14): parents see it in the parent app. The `attendance_absent` template is approved on
Meta and unused.

- The fee messages: one message per child, to the **primary guardian's** mobile. It does not need the parent to have used the app.
- Sent after the school's action has answered; Meta refusing a message is logged and never fails the action. There is no retry.
- Parents must have agreed to receive WhatsApp messages from the school (Meta's rule); the school's switch says so.
- The parent app's **sign-in code** (`otp_verification`) is not under these switches: without it a parent could not sign in (docs/parent-app-login.md).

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
