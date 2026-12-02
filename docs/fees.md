# Fees

**2026-11-28: started again from the beginning.** The owner asked for a fresh, simple fees module with only what was agreed, built step by step. The old
module (fee heads, fee chart lines, concessions, fee rules, Collect fees, Dues, Receipts, the parent's old Fees section, the Students "Fee overdue" tab) was
**removed**. It is in git up to commit `9e8e4d3`.

| Step | What | State |
| :--- | :--- | :--- |
| 1 | **Fee structure**: each class's fees, how the yearly fee is paid, the fee reminder's days | built |
| 2 | **Student fees**: every student's account, new / old, own fees, discount, optional fees | built |
| 3 | **Payments** (receipt, fee bill, print / PDF, cancel), totals and class-wise view, due list, WhatsApp button, app reminder | built |
| 4 | **Upload paid fees** from Excel, the **parent's** view, a **student leaving** (final fee, money given back) | built |

The first design of step 1 (months ticked on every fee, groups "At admission / Every year / Optional") confused the owner and was replaced the same day by the
one below: **first write the fees, then choose how the yearly fee is paid.**

## Fee structure (`/fees/structure?class=&type=`)

A sidebar row **Fees** > **Fee structure**, full width (second layout of 2026-11-28, from the owner's mock-up):

- **Order (as on the Students page):** the four cards first, then the **New student / Old student** tabs (below), then **one line** on the page itself, no box around it: the filters and Reset at the left,
  the chosen class's **Copy to classes** (or **Copy from another class**) and **Edit sections** at the right. The class's name heading is for screen readers
  only (the Class box names it). There is **no page-level Add fee**: a fee is added with its section's **Add**.
- **Filters**: **Academic year** (the same past-year view as the top bar; `/fees` reads carry `X-Academic-Year`), **Class** (All classes or
  one, with arrows to the class before / after), **Fee type** (all, yearly, separate, admission), **Reset**. They apply at once, kept in the address. No Section filter: fees are per class.
- **Four cards**: for every class: total classes (how many have fees), fee components (different fee names), total annual fees (lowest to highest the open
  tab's student pays), last updated (day and by whom). For one class: its total annual fee, its fee components, how it is paid, last updated.
- **All classes**: one table, a row per class (yearly fee, how it is paid, separate, admission, total, **View** / **Set fees**), in the open tab's money.
- **One class**: the school's numbered sections below, each opening and closing, what it holds said at its right (₹20,000, 4 instalments, 3 fees); the
  first one opens by itself. A school's own fee like Abacus is added with a section's **Add**.
- **Back arrow and trail** (Dashboard > Fee structure) under the title, as every page has; the arrow goes back to the screen the person came from.
- **Edit sections** (for the whole school, `FeeLayout`, year-free): rename a section, add one of a kind (yearly, separate, at admission; the instalments
  only once), move it up or down, remove it. A section that holds fees of the running or upcoming session cannot be removed (409 `FEE_SECTION_IN_USE`
  names the classes). Each fee has a `sectionId`; a fee of a school's own yearly section (Activities: Abacus) is part of the yearly fee like any other. A
  past year still shows a section removed since. `PUT /api/v1/fees/sections { sections: [{ id?, name, kind }] }`; `GET /structure` carries `sections`.
- **Download PDF**: prints what is shown (the class, or every class with fees) through the browser's print window, which saves a PDF.

The four parts of a class:

| Part | What | A fee has |
| :--- | :--- | :--- |
| **1. Yearly fee** | the fees paid in instalments, with their total | a name and the amounts **for the whole year** |
| **2. How the yearly fee is paid** | Monthly, Every 3 months, Every 6 months, Once or Custom; the instalments; the discount for paying at once | |
| **3. Separate fees** | fees with a due date of their own (exams, uniform) | name, amounts, **due date**, "Only for students who want it" |
| **4. At admission** | paid once, on admission | name, amounts, "Returned when the child leaves" |

### New and old students (the two tabs)

An old student is one who was already in the school. Every fee keeps **two amounts**: `amount` (new) and `oldAmount` (old). The page shows one kind at a
time: tabs **New student** (opens first) and **Old student** (`?for=old`); every amount, total and card, the table of every class and Download PDF are the
open tab's. Both tabs hold the same fees; a fee the other kind pays differently says so under its amount ("Old ₹2,000").

- **Add / change** (from a tab): one amount, and **Which students**: *New and old students* or *Only new / old students*. Both is chosen to start with;
  only the tab's for an admission fee being added and for a fee whose amounts already differ. "Only" leaves the other kind's amount as it is (a new fee:
  they pay nothing).
- A fee the tab's students do not pay stays listed with "-" (the pencil gives them an amount; there is no bin).
- **Remove**: a fee both pay asks Which students; "Only" sets the tab's amount to 0. A fee only the tab's students pay is deleted.
- One of the two may be 0, not both. A fee saved before there were two amounts reads as the same for old students, and nothing at admission
  (`oldAmountOf`; no migration).

The **instalments** and the **pay-at-once discount** are one for both: one set of dates, one percentage. The amounts written on the instalments are the
new students' (the old students' where new ones pay no yearly fee); old students pay their own yearly fee on the same dates: equal parts where the school
left them equal, the same shares where it wrote its own (`sharedAmounts`). The percentage is worked out on each kind's own amounts.

### Instalments

Choosing a way opens a window with its **due dates** (the 10th of the first month of each period of the session, never outside it) and **equal amounts** (whole
rupees, the last taking what is left over). Every date and amount can be changed; adding or taking off an instalment makes it **Custom**. One button saves. At
most 12; each on its own day inside the session; the amounts must add up to the yearly fee exactly.

When the yearly fee changes: **equal** instalments are split again by themselves; amounts the school **changed itself** stay, and the page says they no longer
add up (**Fix instalments**). Removing the last yearly fee removes the instalments.

### Discount for paying at once

One per class: a percentage off the yearly fee, if it is paid by a last day inside the session; a whole rupee. Every yearly fee to start with (one added later is
included), or only the fees ticked (it goes when none of them is left).

### Totals

New student = yearly + separate fees everyone pays + admission fees, at the new amounts. Old student = the same three, at the old amounts. Each also "if paid
at once". Fees only some students take, and the returned part, are said apart.

### Copy, sessions

**Copy to classes** gives other classes this class's fees, instalments and discount, **replacing** theirs. An empty class has **Copy from another class**. Fees
belong to the running academic year; a past year is only looked at; a new year starts empty (copying last year's fees is not built).

## Student fees (`/fees/students?class=&show=&q=&page=`)

A second sidebar row under **Fees**, for people with `fees.collect` or `fees.manage`.

- **Cards**: total fee (and how many students), paid, still to pay (what is due now, and what earlier years still owe), **collected today** (receipts dated
  today, of any year).
- **Filters** on one line: year, class (with arrows), **Show** (all, fee due, late, fully paid, left school), a search (name, admission number or a parent's
  mobile; asks once the typing stops), Reset.
- **All classes**: a row per class (students, total, paid, still to pay, to pay now). A class, a search or a filter: the **students** (50 a page) with their
  parent, amounts, New / Old / Own fees / Left badges, a **WhatsApp** button for a parent whose child owes now, and **Open**.
- Several students ticked: **Mark new** / **Mark old** (`fees.manage`).
- **Upload paid fees** (`fees.collect`).

### A student's account (`/fees/students/:studentId?year=`)

Cards (total, paid, still to pay, late), chips for each year that has fees (with what is left), the **fees** with their date, discount, paid, due and state
(Paid, Upcoming, Due, Late), the **receipts**, and **money given back**. Buttons: **Collect fee**, **Fee bill**, **WhatsApp**; with `fees.manage`: New / Old,
**Optional fees**, **Discount**, **Change fees**, **Use class fees**, **Cancel** a receipt, and for a student who left **Set final fees** / **Give money back**.

### Where a student's fees come from

Every student with a class in the running year has one **account** for that year. It is made and kept in step with the class's fees **when it is needed** (the
list, the account, the parent's page, a payment, a change of the class's fees, the daily reminder) and **before a year is switched**, so no student's dues are
lost with the year. A year that is over is never created or changed from the class's fees.

- **New or old:** **Add student** asks it (New is chosen to start with; the bulk upload adds new students). A student who was in a class in an earlier
  (closed) year is **old** whatever was said then. The school changes it any time on Student fees: every fee is then worked out again at that kind's amounts,
  past dates too; only a fee with money on it stays as it is.
- The admission fee is due on the day of admission (kept inside the session).
- **A fee that has money on it, or that was already in force on its date which has passed, never changes by itself.** Others follow the class.
- The yearly fee is never asked twice: after a change of the class, a class move or a new instalment plan, what is locked counts towards the yearly fee and the
  rest is spread over the dates still to come (or becomes "Balance of yearly fee").
- A student who is inactive, or whose fees the school wrote (**Own fees**), is left as they are (only the class is noted).
- Optional fees: chosen per student; a paid one cannot be taken off.
- A fee dated **before** the student joined is **due**, never **late**. No late fine.

### Discount

A percentage or an amount, with a **reason** (and who gave it). It falls on the yearly instalments (every fee when there is no yearly fee), in proportion, and
is never more than is still unpaid. Removable.

### Change fees (own fees)

The school writes the student's fees: names, dates (inside the session) and amounts; add or remove. A paid fee stays and cannot go below what is paid. A change
of the class no longer touches this student. **Use class fees** brings the class's fees back (refused while money is on a fee written only for this student).

## Payments and receipts

- Cash, UPI, cheque, demand draft, card, online transfer; a cheque and a demand draft need their number. Dated up to today (and at most a year before the
  session). Part payments are fine; money goes to the **oldest fee first**.
- **Pay at once:** while nothing of the yearly fee is paid, a payment dated by the class discount's last day may take the discount; at least the discounted
  yearly fee must be paid.
- Each payment makes a **receipt** numbered per school and year (`2026-2027/0001`), with the school's name, logo and address, the fees it paid, the amount in
  words and the mode. The **fee bill** prints every fee, discount, payment and what is due now. Both print or save as PDF from the print window.
- A wrong receipt is **cancelled with a reason**, never deleted: it stays crossed out, its money is due again, its number is not used again. It is refused while
  that money was given back.

## A student who leaves

**Make inactive** (a student's page, or several ticked on Students) and **Transfer > Another school** show the fees first (2026-11-29, the owner):

- **Fee up to** (a month; this month to start with, from the month they joined to the session's last) and what it comes to (`leavingFee`): the yearly fee
  **for the months studied, the leaving month in full** (whole rupees; a mid-year student's months count from their own), every admission fee, and every
  other fee fallen due by the end of that month, each after discounts.
- **Final fee**: filled in with that sum; the school writes what it likes (needs `fees.manage`). Paid, still due and what earlier years owe are shown, with
  **Collect fee** (the usual payment window and receipt). Where more is paid than the final fee, **give it back now** records the return.
- **Nothing due**: the student leaves at once. **Anything due** (this year or earlier): two warnings; only the **school admin or principal** may go on, with
  **why** (kept on the student, in the status log and on the Inactive list: "Left with ₹X due"). The dues stay and can be collected later. The server holds
  the same rule: 409 `FEES_DUE` (details: `studentId`, `name`, `due`), 403 `DUES_NEED_ADMIN`; nothing is changed by a refused request.
- Without a final fee (many students at once, or someone who may not change fees) what is due is everything still unpaid on the account: no month sum.
- The final fee writes the account: paid fees plus one "Final settlement" fee due that day, with the note "Left school: fee up to November 2026".
- **The year switch** (passed out, not continuing) is never stopped by dues.
- **Active again** in the same session: the final fee gives way to the class's fees. Money paid stays on the account (what was paid on the final settlement
  counts towards the yearly fee); money given back is asked again ("Money given back earlier"). Fees the school had written for this student before they
  left are not brought back.

On the account of a student who left, **Set final fees** (not less than what was paid) and **Give money back** (caution money, an advance: date, mode, note;
never more than was paid; cancellable with a reason) work as before.

## Earlier years

An earlier year's dues stay with the student and show on the list ("+ ₹700 earlier") and the account's year chips. An earlier year only takes payments (and
their cancelling, final fees and money given back); its fees are not changed. Payments are taken from the running view (a year picked in the top bar is
read-only, as everywhere).

## Upload paid fees (`/fees/students/upload`)

**Download sample** (`GET /collection/template`): every student who owes something this year, with columns to fill: Amount paid, Paid on (DD-MM-YYYY), Payment
mode (blank = cash), Reference, Note. Rows left without an amount are ignored. The file is read and **every row checked** (unknown admission number, amount more
than due, bad or future date, missing cheque number...), then **Add N payments** makes a receipt for each good row. A payment entered from a file before (same
student, amount, date and mode) is **not entered again**. Running year only; up to 2000 rows.

## Reminders

- **App notification** to the parents who have a login: once a day (9 AM to 10 PM India), the school's days before a due date ("Fee due soon for Asha: ₹5,600")
  and then every N days while something is unpaid ("Fee pending for Asha: ₹17,000", counted from the due date, or from the day the fee was written if later).
  One line per child; a due date only reminds. Kinds `fees.due`, `fees.pending`; they open the child's page.
- **WhatsApp**: a button that opens WhatsApp on the parent's number with the message written; the school presses Send. No paid SMS or WhatsApp service.

## The parent's view

On the child's page, **Fees** (permission `child.fees`, on for parents by default): total, paid, to pay now, every fee with its date and state, each receipt and
the fee bill to print, and earlier years. A parent cannot pay online.

## What is kept (backend/src/main/fees)

- **`FeeStructure`**: one record per school, session and class: `items[]`, `plan`, `fullPay`, `updatedBy`. Optimistic concurrency.
- **`FeeReminder`**: one per school, year-free: `beforeDays`, `everyDays` (null = off), `lastRunOn`. **`FeeLayout`**: the school's sections, year-free.
- **`FeeAccount`**: one per school, session and student (unique): `classId`, `type` (new / old), `custom`, `discount`, `lines[] { kind, itemId, name, dueDate,
  amount, optional, since }`, `payments[] { number, paidOn, mode, reference, amount, note, allocations[], source, receivedBy, cancelled }`, `refunds[]`,
  `settlement`. **Paid and due are never stored**: they are worked out from the valid receipts. Optimistic concurrency (two payments at once cannot take more
  than is due).
- **`FeeCounter`**: the last receipt number per school and session.

All are `tenantScope`d. The old module's collections (`feeheads`, `feelines`, `concessions`, `feesettings`, `studentconcessions`, `feecharges`, `feereceipts`)
are not read; nothing deletes them. The sums are in `services/accountCalc.ts` (no database), syncing in `services/accountSync.ts`.

## API (`/api/v1/fees`)

| Request | Does | Needs |
| :--- | :--- | :--- |
| `GET /structure` | every class's fees, plan, discount, and the reminder | `fees.view` |
| `POST /structure/:classId/items`, `PUT` / `DELETE .../items/:itemId` | add, change, remove a fee (`amount`, `oldAmount`; unsaid old = the same, nothing at admission) | `fees.manage` |
| `PUT /structure/:classId/plan`, `PUT` / `DELETE .../full-pay`, `POST .../copy` | instalments, discount, copy | `fees.manage` |
| `PUT /reminder`, `PUT /sections` | the school's reminder and sections | `fees.manage` |
| `GET /students?classId&show&q&page` | totals, classes and (for a class, search or filter) students | `fees.collect` or `fees.manage` |
| `GET /students/:studentId?yearId` | one account | `fees.collect` or `fees.manage` |
| `PUT /students/type { studentIds, type }` | new / old, many at once | `fees.manage` |
| `PUT /students/:id/optional { itemIds }` | optional fees | `fees.manage` |
| `PUT` / `DELETE /students/:id/discount` | discount | `fees.manage` |
| `PUT` / `DELETE /students/:id/lines` | own fees / class fees again | `fees.manage` |
| `POST /students/:id/payments` | a payment; answers the receipt id and the account | `fees.collect` |
| `POST /students/:id/payments/:paymentId/cancel { reason }` | cancel a receipt | `fees.manage` |
| `POST /students/:id/settle`, `/refunds`, `/refunds/:refundId/cancel` | final fee, money back | `fees.manage` |
| `GET /collection/template`, `POST /collection/read` (file), `POST /collection/import { rows }` | upload of paid fees | `fees.collect` |

Parent: `GET /api/v1/parent/children/:id/fees?yearId` (own child, `child.fees`). Every change of an account answers with the account.

Answers: 404 `STUDENT_NOT_FOUND`, `FEE_ACCOUNT_NOT_FOUND`, `FEE_RECEIPT_NOT_FOUND`, `FEE_REFUND_NOT_FOUND`, `CLASS_NOT_FOUND`; 409 `PAST_YEAR_FEES`,
`YEAR_READ_ONLY`, `CUSTOM_FEES`, `NO_FULL_PAY_DISCOUNT`, `FEE_RECEIPT_CANCELLED`, `FEE_REFUND_CANCELLED`, `REFUNDS_NEED_THIS_MONEY`, `FEE_OWN_LINE_PAID`,
`FEES_CHANGED`, `NO_ACADEMIC_YEAR`; 400 `VALIDATION_ERROR` with `details` by box, `FEE_COLUMNS_MISSING`, `IMPORT_*`.

## Who may use it (docs/permissions.md)

- `fees.view`: the class fee structure.
- `fees.collect` (brings `fees.view`): Student fees, payments, receipts, upload.
- `fees.manage` (brings `fees.view`): change fees (structure, own fees, discount, new / old), cancel receipts, final fees, money back.
- `child.fees`: a parent sees their child's fees.

The school admin and the principal always; the **accountant** starts with the three staff ones. Teachers never.

## Screens (FrontEnd-React)

`pages/fees/{FeeStructure,StudentFees,StudentAccount,UploadPaidFees}.tsx`; `components/fees/*` (`AccountDialogs`, `FeeSheets` = receipt and bill,
`LineStatusBadge`, structure parts); `components/parent/ChildFees.tsx`; `redux/api/feesApi.ts` (tags `Fees`, `StudentFees`, `FeeAccount`: a change puts its
answer straight into the page, no second read); `utils/fees.ts` (`equalSplit` is the server's; amount in words; WhatsApp link).

## Tests

Backend `fees/__tests__/`: `fees`, `fees.isolation`, `accountCalc`, `accounts`, `studentFees.isolation`, `feeReminders`, `feeUpload` (helpers `test/fees.ts`).
Frontend `pages/fees/__tests__/{Fees,StudentFees}.test.tsx`, `pages/parent/__tests__/ChildFees.test.tsx`, `utils/__tests__/fees.test.ts`, `navConfig.test.ts`.

## Not built (ask first)

Online payment by parents, late fine, the bus fee in a student's bill, copying last year's fees with a raise, SMS / paid WhatsApp, collection reports by date
range or by cashier, a receipt sent to the parent automatically.
