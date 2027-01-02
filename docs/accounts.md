# The accountant's desk (2026-12-07)

The owner asked: "accountant ke liye sab kuch, web aur mobile par, frontend aur backend, salary se le kar kharcho tak, aur invoice bhi: bachche ki fees aaye
to main submit karun aur invoice bhej doon." Built: fee receipts and bills as a PDF to download and send, expenses and vendors, salary (set-up, monthly
slips, paying, slip PDF), the day book and a summary of the same days, and each person's own salary slips.

## Permissions (`accounts` group on the Permissions page)

| Key | What it lets a person do |
|---|---|
| `expenses.view` / `expenses.manage` | See the expenses and vendors / write, cancel, add vendors (`manage` includes `view`) |
| `payroll.view` / `payroll.manage` | See salary set-up and slips / set salaries, make slips, pay, open a paid slip again |
| `accounts.reports` | The day book and the summary of the days chosen, with its PDF |

The school admin and the principal have everything. The **Accountant** starts with all of these on top of the fees (`DEFAULT_PERMISSIONS.accountant`); any
other kind of person gets them only when the school ticks them. Fee receipts and fee bills are under `fees.collect` / `fees.manage` as before. A teacher or
a staff member always reads their **own** paid salary slips (`GET /payroll/mine`, the slip is theirs by their login), with no permission.

## Papers (`backend/src/main/accounts`, `backend/src/utils/pdf/pdfKit.ts`)

PDFs are made with pdfkit on A4: the school's name and address, the title, rows of "label: value", a table, a total, the amount in words, a signature line.
The standard fonts have no rupee sign, so money is written "Rs. 5,000". Every payment has its paper (2026-12-13):

| Kind | From | Who may |
|---|---|---|
| `fee-receipt` | one payment (a cancelled one carries a CANCELLED stamp) | `fees.collect`, `fees.manage` |
| `fee-bill` | a student's account of a session (`sub` = the year) | same |
| `salary-slip` | one slip | `payroll.view`, `payroll.manage`, or the person the slip is for |
| `expense-voucher` | one expense | `expenses.view`, `expenses.manage` |
| `refund-voucher` | money given back to a family, number `RF/<year>/<admission no.>/<n>` (none for an advance moved into a later year) | `fees.collect`, `fees.manage` |
| `event-receipt` | money taken for an event | `events.view/collect/manage` |
| `subscription-receipt` | the school's own subscription payment (a test payment is stamped TEST PAYMENT; not a tax invoice) | the school admin only |

Every list of payments has a **Download** button (web and app). The app saves the file with Android's downloader (`Downloads` native module,
`src/core/services/downloads.ts`; Android 9 and older, the browser): the link with `?download=1` answers as a file to keep.

- `GET /api/v1/accounts/papers/:kind/:id[?sub=]`: the PDF, signed in.
- `POST /api/v1/accounts/papers/:kind/:id/share` `{ sub?, notify? }`: a **link that opens the PDF without signing in** (`GET /api/v1/shared/:token`, a signed
  token of type `paper` that names the school, valid **30 days**), `{ url, expiresAt, fileName, told }`. The paper must be the caller's school's (404 first).
  With `notify` on a fee receipt the parents who use the app are told ("Fee received for Asha: Rs. 5,000", `fees.receipt`) and `told` is how many.
  A salary slip's person is told when it is paid (`salary.slip`).
- `POST /api/v1/accounts/papers/:kind/:id/whatsapp` `{ sub? }`: **sends the paper to the child's parent on WhatsApp at once**, as a PDF in the school's own
  message (docs/whatsapp.md), and gives `{ mobile }`. For the fee receipt, fee bill, total receipt, money given back and event receipt; any other paper is
  refused (`PAPER_NOT_SENT`). WhatsApp is never opened.

## Expenses (`/api/v1/expenses`)

An expense (`EXP/2026-27/0001`, running per session) has a date (not in the future, not more than 30 days before the session), a head from a fixed list of 16
(Electricity, Rent, Stationery and printing... Other), details, an optional vendor, an amount, how it was paid (a cheque and a bank transfer need their
number), a bill number and a note. It is **never deleted**: cancelling needs a reason and it stays, crossed out, and is not counted. Vendors (name, mobile,
address, GST number, note) are stopped and used again, never deleted. Lists: by days, head, vendor, mode, words, page of 50, with `spent`, `count` and
`byHead` of the same filter. A school with no session sees an empty list.

## Payroll (`/api/v1/payroll`)

- **Set-up** per teacher or staff member (a staff member who also teaches is the staff member only): basic pay, allowances, deductions (a fixed amount or a
  percentage of the basic), paid leaves a month (default 1).
- **Slips** of a month of the running session (`SAL/2026-27/0001`). *Make slips* works from the set-up and the attendance: the school's own `dayStatus` rule
  decides who was absent (so holidays, off days, days before they were added and people with no login are not counted), approved leave beyond the paid ones
  and days outside the person's time here are unpaid; loss of pay is by the day of that month (30 or 31). A draft is worked out again (the accountant's own
  unpaid days and her bonus / advance lines stay); a paid slip is left alone. People with no set-up are listed as "no salary set".
- **Paying** one slip or all of a month: day (not in the future), mode, a number for a cheque or transfer. A paid slip can be **opened again** with a
  reason, which stays on it.

### Salary slips paused (2026-12-07)

Owner: "salary ka abhi koi slip waghera generate nahi karo, abhi staff teacher ka salary daal do, jisse idea rahe ki total monthly kharcha kitna hai".

- **Payroll is only the salaries.** The page shows each teacher's and staff member's salary (Set salary / Change), and on top three totals: **Teachers a month**, **Staff a month** and **Total a month** (with the year under it).
- **What the totals count.** The gross (basic + allowances) of everyone working who has a salary set. People with no salary are not in the total; a line says how many there are. `GET /payroll/people` returns `totals` {teachers, staff, all: {people, monthly}}, never narrowed by the search.
- **The salary window** asks only the basic and the allowances, and shows "Salary a month". Paid leaves and deductions are hidden; what was saved before is kept.
- **No slip is made.** `POST /payroll/months/:month/generate` answers 409 `SLIPS_PAUSED`. The website has no Salary slips tab. The app's Payroll is one page of salaries with the totals and no Make slips.
- **Slips made before stay.** They still show on My salary and in the Day book (the 2 paid ones of Testing School).
- **To switch slips back on**, change three switches, one in each place:
  - server: `SLIPS_PAUSED` in `backend/src/main/payroll/constants.ts`
  - website: `SALARY_SLIPS_PAUSED` in `FrontEnd-React/src/constants/accounts.ts`
  - app: `SALARY_SLIPS.paused` in `school_mob_app/src/features/accounts/salarySlips.ts`
- **Tests.** The slip tests keep running with the switch off (`vi.mock` / `SALARY_SLIPS.paused = false`); `payrollPaused.test.ts` and `PayrollPaused.test.tsx` test the pause.

### Giving a salary (2026-12-13)

The owner asked: a button for each person, one for everyone, a window before anything is saved, and a mistake can be taken back. This works
while slips are paused: what is saved is only "this person was given this month's salary" (`SalaryPayment`), with no slip and no PDF.

- **Payroll page** (web and app, `payroll.manage`): pick the month, then **Pay salary** on a person or **Pay all**. The window asks the day, how it was paid
  (a cheque or transfer needs its number) and, for one person, the amount (starts as their gross). Nothing is sent before **Save**.
- **Which months.** From the month before the session starts to the current month. The day cannot be before the month, or in the future.
- **In parts (2026-12-17).** Less than the salary leaves the rest to be paid: the month shows **Part paid** with what is left, and **Pay** gives
  the rest (never more than what is left). **Nothing more to pay** in the window (`final: true`) closes the month with less, for an advance or a
  leave cut. Pay all gives what is left. A payment keeps `part` (0, 1, ...; unique per person and month) and `of` (the salary its parts count
  towards, null when nothing more is due). Payments written before parts have neither and count as whole.
- **Once it is all given**, by payments or by a paid slip, the person is refused (`SALARY_ALREADY_PAID`) and left out of Pay all.
- **Undo**: whoever changes salaries, within 24 hours of writing it (`UNDO_HOURS`, counted from when it was saved, not the day chosen); the **school admin**
  at any time (not the principal). One person, or a whole Pay all together. Later the others get `UNDO_TIME_OVER`. `paid.canUndo` says whether the one
  asking may. An undone payment stays stored, not counted, and the person can be paid again. In a month paid in parts, Undo takes back the latest part.
- **Day book**: each active payment is money out of type `salary` on its paid day. **History** records both paying and undoing.
- `GET /payroll/people?month=YYYY-MM` adds `paid` (`amount` all given, `last` the latest part, `left`) and `canPay` per person and the month's totals.
- `POST /payroll/payments` `{ month, paidOn, mode, reference?, people?: [{ type, id, amount?, final? }] }` (no `people` = everyone left).
- `POST /payroll/payments/:id/undo`, `POST /payroll/payments/batch/:batch/undo`.
- **My salary** (web and app): `GET /payroll/mine` answers `{ items: paid slips, given: salaries given here }`; a given one has no PDF.
- **Told**: the person who has a login gets a bell line `salary.paid` ("Salary for December 2026 paid", "₹30,000 by cash"), and another when it is
  taken back. Both open My salary on the web.

## Day book (`/api/v1/accounts`)

Since 2026-12-07 the money of events and functions comes in as type `event` (docs/events.md): `totals.events` is part of `totals.in`, with an "Event money" line on the PDF.


`GET /day-book?from&to`: every rupee in (fee receipts) and out (money given back, expenses, salary paid) in the days, oldest first, with `totals`, a table by how
it was paid, **cash in hand** (cash in minus cash out) and the paper of each line; `GET /day-book.pdf`; `GET /summary` with fees by who took them, expenses by head,
month by month, by mode. Cancelled receipts, expenses and reopened slips are not counted.

## Where it is

- **Website**: Finance & transport > **Accounts** (Expenses, Payroll, Money overview, Day book); My work > **My salary**; a fee receipt and fee bill
  window on a student's fees have **PDF / WhatsApp / Send to app / Copy link**.
- **Money overview** (website, `accounts.reports`): one page of the money. In, out and balance for the days chosen, where it came from and where it
  went (salary and each expense head), read from `/accounts/summary`. Below it, what parents still have to pay this session, class by class with a total
  (**Print** and **Download PDF** give that list on paper, like every printed list: [printing.md](printing.md))
  (`/fees/students`): only for someone with `fees.collect` or `fees.manage` (not `fees.view` alone), and only while the school's fees feature is on.
- **Phone** (More > Money and transport; since 2026-12-12 it does what the website does, owner: "jo web se kar sakte hain wo mobile se bhi kare"):
  **Expenses** (any days, by head, cancelled ones; Add, Cancel; voucher; **Vendors** tab: add, change, stop using), **Payroll** (set or change a salary),
  **Day book** (any days, by way of paying, **Summary** tab, PDF), **Fee structure** (a class's fees added, changed, removed; the instalments; the discount for
  paying at once; copy to other classes; late fine, reminder, sections), **My salary**; on **Student fees** a class filter, and a student's row has **Collect fee**
  (amount, day, how, number) and then the receipt as **Open PDF / WhatsApp / Send to app**, and the student's earlier receipts to send again. The phone has no PDF
  or share library: *Open PDF* opens the 30-day link in the phone's browser, where it is saved or shared.

### Open all fees (phone, 2026-12-12)

`StudentFeesScreen`: every fee of the year with its own Collect, an earlier year, the receipts (cancel, cleared, bounced), money given back, the fee bill, and
**Change**: discount, how it is paid, their own fees, optional and bus fees, new or old student; for one who left the final fee and giving money back. The
windows are `features/accounts/feeAsks.ts` (boxes, checks, what is sent) on one form window, `shared/ui/AskWindow.tsx`.

### The date line (web and phone, 2026-12-12)

‹ Today, 12 Dec › · This Week · This Month · This Year · Custom, on every page that looks at some days. The open one has the arrows (a day, a week, a month or a
school year April to March); Custom opens a calendar. Web: `components/ui/DateTabs.tsx` (used by `DateRangeControl` and the dashboard's `DateFilter`); phone:
`shared/ui/DateFilter.tsx` + `CalendarWindow.tsx`, rules in `core/utils/dateRange.ts`. A page about one day has `DayStepper`; a tap on the day opens the calendar.
Money pages count a week Monday to Sunday, the web's attendance sheets Monday to Saturday.

`POST /accounts/day-book/share` `{ from, to }` (accounts.reports) gives the phone a link to the day book's PDF; like a resume's link it works for **one day**.

## On the dashboard (2026-12-07)

The owner chose the layout ("poora aise hi bana do"): every figure and card follows the dashboard filter and is compared with as many days before;
"Needs your attention" is the one card about right now.

- `GET /api/v1/dashboard/school/office?from&to` (none = today): `money` (accounts.reports) = `totals`/`before` of `dayBook` (the Day book to the rupee) and
  `spentOn` (expense heads read whole from `Expense` + "Salaries" + "Fees given back", top 6, rest "Others", adding up to the total out); `inquiries`
  (inquiries.view) = asked and admitted (the Admitted talk) on the days and before. A part the person may not open is null; a teacher is refused.
- `GET /dashboard/school` attention has four more kinds, each only for whoever may open its page: `fees_late` (count = Student fees "late" list,
  amount = late + earlier sessions due), `cheques_pending` (fees), `followups_due` (inquiries.view: open inquiries with a follow-up day today or earlier),
  `salary_pending` (payroll: draft slips up to this month); `amount` in rupees. The mobile app skips kinds it does not know.
- Three kinds about the promotion (2026-12-29, only with `promotion.manage` and while the school has the feature): `promotion_approval` (a list
  is waiting, for whoever may approve it), `promotion_due` (`count` = days until the next year starts, in the last 45 days, while no list is
  approved; anyone with a list to approve sees that line instead) and `promotion_waiting` (students who haven't been promoted since the year
  started).
- `fees_confirm` (2026-12-30): how many students' special fees still need an OK in this session. Only for the school admin and the people they picked by
  name ([fees.md](fees.md) > Special fees in a new session); it opens *Fees > Special fees*.
- `GET /dashboard/school/trend?from&to` gives the chart of the filter days (`period: "days"`); `?period=week|month` still answers.

Web: top row Students present, Teachers present, Fees collected, Money spent (= total out), Balance; then Needs your attention + Admission (right),
Attendance, Classes with most absences + Coming up, Where the money went (left). Live: the `Office` tag goes stale on fees, expenses, payroll, inquiries
and students saves; payroll and inquiries also refresh the attention card.

## Not built

- **Late fine** on fees and separate **scholarship** types (the existing Discount covers a concession); a petty-cash book; GST or TDS filing.
- Phone: **Upload paid fees** (the Excel upload) is website only. Website: no bulk "send all receipts".
- PDFs are not checked on a phone or printed; their look was only checked as text.

## Live check as the accountant (2026-12-07, Testing School, headless Chrome + API)

A dummy Accountant login in the Testing School ran the whole desk on the website: Collect fee (receipt, PDF, Send to app, Copy link), Add expense (voucher),
Payroll (set-up, Make slips, Pay, reopen, slip PDF, Copy link), Day book (totals match: fees in; expenses and salaries out), Summary, My salary. No console error.
Found and fixed: the Summary page crashed (month rows had no `net`), the bill's table showed "Fee" twice, the day-book PDF columns were cramped, and a negative
amount showed as "₹-45,845" (now "-₹45,845").
Remaining: the share link is built from the API's own address (in dev `http://localhost:5000`); in production the API needs a public address or a parent cannot
open the link. `told: 0` for the dummy student because no parent has an app login. Cash in hand can be negative (no opening balance is kept). The dummy data stays
in the Testing School; never delete or re-seed. Not tried: a phone / emulator, real WhatsApp, a real parent app notification.
