# School health: the super admin's view of every school

Built 2026-12-25 (owner). Backend `backend/src/main/monitoring`, web `pages/superAdmin/SchoolHealth.tsx` (menu "School health", `/super-admin/health`).
Super admin only (`requireSuperAdmin`).

## What it shows, for each approved school

- **Students**: active (what the subscription counts) and inactive, over all mediums and branches; when the last student was added; the
  session running now (its students, and how many are **new in it**: an enrolment not made by a promotion list); every session's count in the
  "Sessions" window. Sessions of the same name on several mediums are one.
- **Teachers** (`isActive`) and **staff** (`status: "active"`), over all sides.
- **Sign-ins**: the last one of anyone in the school, and how many people signed in in the last 7 days. Teachers and staff come from `LoginDay`;
  the school admin (whom `LoginDay` does not keep) from the account's `lastLoginAt`. One person is counted once.
- **Failures of the last 7 days** by kind (below), and **warnings**: nobody signed in for 7 days (or ever), subscription ended, new students
  unpaid (overdue after their 15 days, docs/subscription.md), 5 or more wrong passwords on one account today, suspended. Schools with warnings
  and failures come first. The menu's number is the logs of the last day.

## The logs (`SchoolLog`)

Every `reportError` (utils/logger.ts) is also kept, through the sink `server.ts` sets (`setErrorSink`, `SchoolLogs.enabled`): tests keep
nothing. The school is the one the context names (`tenantId`; a medium or branch is kept under its school), or none ("Not about a school":
the server starting, a job for all schools).

| Kind | From |
|---|---|
| `error` | a 500 (errorHandler gives the method, the path with ids as `:id`, and the user's school), or any other `reportError` |
| `message` | sources `whatsapp`, `push` (one per school), `notifications`, `reminders`, `feeReminders`, `staffReport`, `festival`, `national`, `invite` |
| `payment` | `razorpay` (an order refused or not answered, a payment whose signature did not match), `subscriptionDuplicate`, `extraStudents` |
| `activity` | a wrong password on a real account (`source: "login"`, the account in `detail`); kept without slowing or changing the login's answer. A chat message or a person reported to the school (`source: "chat"`, only the reason in `detail`; docs/chat.md > Report and block) |

The same failure (kind, source, message, detail) of one school on one day is one row that counts up (`count`, `firstAt`, `lastAt`), so a flood
stays small. A message is cut at 300 characters; never put a password, token or key in one.

**Kept until the super admin deletes them** (the owner's choice: no automatic expiry). The Logs list filters by school, kind and days; "Delete
these logs" counts again, says what and how many, and deletes them for good (`POST /monitoring/logs/delete` with the filter; no filter =
every log); a row can be deleted alone.

## API

| | |
|---|---|
| `GET /monitoring/schools` | the table above, with totals |
| `GET /monitoring/logs?schoolId&kind&from&to&page` | 50 a page, latest first; `schoolId=platform` for logs about no school |
| `GET /monitoring/logs/count?...` | how many the filter takes |
| `GET /monitoring/logs/recent` | logs of the last day (the menu's number) |
| `POST /monitoring/logs/delete` | `{ schoolId?, kind?, from?, to? }`: deletes for good, answers `{ deleted }` |
| `DELETE /monitoring/logs/:id` | one log; `LOG_NOT_FOUND` |

Only failures from the day this was deployed are there; older ones are only in the server's own log (`docker logs`).
