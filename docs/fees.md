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
| 5 | **Special fees**: what one student has of their own carries over to the next session, and the school decides who keeps it (2026-12-30) | built |

The first design of step 1 (months ticked on every fee, groups "At admission / Every year / Optional") confused the owner and was replaced the same day by the
one below: **first write the fees, then choose how the yearly fee is paid.**

## Fee structure (`/fees/structure?class=&type=`)

A sidebar row **Fees** > **Fee structure**, full width (second layout of 2026-11-28, from the owner's mock-up):

- **Order (as on the Students page):** the four cards first, then the **New student / Old student** tabs (below), then **one line** on the page itself, no box around it: the filters and Reset at the left,
  the chosen class's **Copy to classes** (or **Copy from another class**) and **Edit sections** at the right. The class's name heading is for screen readers
  only (the Class box names it). There is **no page-level Add fee**: a fee is added with its section's **Add**.
- **Filters**: **Academic year** (the same past-year view as the top bar; `/fees` reads carry `X-Academic-Year`), **Class** (All classes or
  one, with arrows to the class before / after), **Fee type** (all, admission, yearly, separate), **Reset**. They apply at once, kept in the address. No Section filter: fees are per class.
- **Four cards**: for every class: total classes (how many have fees), fee components (different fee names), total annual fees (lowest to highest the open
  tab's student pays), last updated (day and by whom). For one class, in the order of its sections: at admission, yearly fee (how it is paid and the
  instalments under it), separate fees (how many), total annual fee; "Last changed on … by …" is written under the sections.
- **All classes** (2026-12-07, the owner found the table confusing): **a card per class**, its lines in the order of a class's page: at admission,
  yearly fee (how it is paid under it), separate fees, then the total and **View fees** / **Set fees** (a class with no fee says "Not set"), in the open
  tab's money. A Fee type chosen leaves only its line.
- **One class** (2026-12-07): every section **open, nothing to open or close, no numbers**. The fee sections stand **side by side on one line** (three
  to a line on a wide screen) in the school's order; **How the yearly fee is paid** is under them, full width. Each section has its icon, name, one line
  under it, its total at the right and its **Add**; an empty one says so ("No admission fee yet") with its **Add fee** inside it. A section of more than
  one fee has a Total row. A school's own fee like Abacus is added with a section's **Add**.
- **Default order of the sections** (2026-12-07, owner): **At admission, Yearly fee, How the yearly fee is paid, Separate fees** (`DEFAULT_SECTIONS`).
  A school that saved its own order with Edit sections keeps it.
- **Back arrow and trail** (Dashboard > Fee structure) under the title, as every page has; the arrow goes back to the screen the person came from.
- **Edit sections** (for the whole school, `FeeLayout`, year-free): rename a section, add one of a kind (yearly, separate, at admission; the instalments
  only once), move it up or down, remove it. A section that holds fees of the running or upcoming session cannot be removed (409 `FEE_SECTION_IN_USE`
  names the classes). Each fee has a `sectionId`; a fee of a school's own yearly section (Activities: Abacus) is part of the yearly fee like any other. A
  past year still shows a section removed since. `PUT /api/v1/fees/sections { sections: [{ id?, name, kind }] }`; `GET /structure` carries `sections`.
- **RTE and BPL students** (2027-01-01, owner; `RteBplFees`): for one class, a highlighted table of its RTE / BPL children with their tags, total, paid and
  still to pay, and **Change fees** (`fees.manage`), which opens the student's account with `?change=1`. For all classes, one strip with how many there are and
  **See students** (`/fees/students?show=rteBpl`). Only for people with `fees.collect` or `fees.manage`; nothing is drawn when there are none. In the app: Class fees.
- **Download PDF**: prints what is shown (the class, or every class with fees) through the browser's print window, which saves a PDF.

The four parts of a class, in their default order:

| Part | What | A fee has |
| :--- | :--- | :--- |
| **At admission** | paid once, on admission | name, amounts, "Returned when the child leaves" |
| **Yearly fee** | the fees paid in instalments, with their total | a name and the amounts **for the whole year** |
| **How the yearly fee is paid** | Monthly, Every 3 months, Every 6 months, Once or Custom; the instalments; the discount for paying at once | |
| **Separate fees** | fees with a due date of their own (exams, uniform) | name, amounts, **due date**, "Only for students who want it" |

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

**Any time in the session** (`anytime`, 2026-12-27, owner: a school that wants no dates; the parent pays when they come, as much as they like, inside
the session). No dates are written: the window shows "₹X, paid any time till 31 Mar 2027". It is stored as one instalment of the whole yearly fee on
the session's **last day**, which the server writes itself whatever day is sent (class: `PUT /structure/:classId/plan`, a student: `PUT /students/:id/plan`;
`instalments` must be one row, `ANYTIME_ONE`). So nothing of it is due, late or "to pay now" before that day; every payment is a part payment with its
own receipt; the reminder's "days before" falls before the session ends. The account's table says "Any time till 31 Mar 2027" for a yearly fee due on
the session's last day (`isAnytime`, web and app). Whatever is left at the end moves into the next session (below).

### Discount for paying at once

One per class: a percentage off the yearly fee, if it is paid by a last day inside the session; a whole rupee. Every yearly fee to start with (one added later is
included), or only the fees ticked (it goes when none of them is left).

### Totals

New student = yearly + separate fees everyone pays + admission fees, at the new amounts. Old student = the same three, at the old amounts. Each also "if paid
at once". Fees only some students take, and the returned part, are said apart.

### Copy, sessions

**Copy to classes** gives other classes this class's fees, instalments and discount, **replacing** theirs. An empty class has **Copy from another class**. Fees
belong to the running academic year; a past year is only looked at.

**A new session starts with last year's fees** (2026-12-30, owner: "jo session ki fees default hai wahi rehne do, baad mein agar school chahe toh change kar
sakta hai"). When the server starts the year (docs/academic-years.md), `FeeStructureService.carryToYear` copies every class's fees just before the new session
is switched on, so the first account made in it already has them:

- What is copied: the fees with both amounts (new and old students), the instalments, and the discount for paying at once. Each date stays the same number of
  months after the start of the session (`sameDayIn`): 10 April 2026 becomes 10 April 2027, or 10 May if the new session starts a month later. It never falls
  outside the session. "Any time in the session" becomes the new last day. If two instalments land on the same day, they are asked for together.
- If the session starts late (the school was switched off for some weeks), a date that has already passed becomes the day it starts, so nobody is late for a
  fee they were never asked for. A session that is already over gets no fees.
- A class that already has fees in the new session keeps them, so running this twice is safe. A class without fees stays without.
- Until someone changes a class's fees, the page says so: "carried over from 2026-2027 until you change it" at the top, and "Same as 2026-2027" on the class's
  card (`sameAs`). Whoever can change the fees is told when the session starts (docs/notifications.md). It is best to enter a raise before the first reminder
  goes to parents.
- **What carries over with the student:** the bus fee, their own fees, a concession and their own payment days ("Special fees in a new session" below), and
  also an advance and anything unpaid from last year. Nobody has to add any of it again.

## Student fees (`/fees/students?class=&show=&q=&page=`)

A second sidebar row under **Fees**, for people with `fees.collect` or `fees.manage`.

- **Cards**: total fee (and how many students), paid, still to pay (what is due now, and what earlier years still owe), **collected today** (receipts dated
  today, of any year).
- **Filters** on one line: year, class (with arrows), **Show** (all, fee due, late, fully paid, left school, **RTE students**, **BPL students**, **RTE or BPL**, **Hostelers**, **Tuition only**), a search (name, admission number or a parent's
  mobile; asks once the typing stops), Reset.
- **All classes** (2026-12-07, owner): **a card per class** (`ClassMoneyCards`): name and students, **still to pay** large with a bar of how much is
  paid ("63% paid"), then total fee, paid, to pay now; a click anywhere on the card opens the class. A class, a search or a filter: the **students** (50 a
  page) with their parent, amounts, New / Old / Own fees / Left badges, a **WhatsApp** button that reminds the parent of a child who owes now, **Collect fee** (`fees.collect`,
  a student who owes); a click on the row (or the student's name, a link) opens the account: the **Open** button was removed on 2026-12-07 (owner).
  Collect fee opens the student's account with `?pay=1`: the payment window opens by itself and the address forgets it.
- Several students ticked: **Mark new** / **Mark old** (`fees.manage`).
- The **Upload paid fees** button at the top was removed on 2026-12-07 (owner did not follow it); the page still works at its address. A separate Submit fees page and sidebar row were tried on 2026-12-07 and taken away the same day
  (owner: fees are taken on Student fees itself).

### A student's account (`/fees/students/:studentId?year=`)

2026-12-07 (owner: show clearly what is paid, what is left, what is to be paid now; a part payment stays on record and the rest joins the next
instalment): the cards are **Total fee, Paid, Still to pay** ("₹x later in the year"), **To pay now** ("₹x of it late"). Under them **To pay now** fee by
fee: an earlier instalment not paid, or paid in part ("₹1,500 paid of ₹2,500"), is listed with the one due now, paid together. In the fees table a
part-paid fee says **Part paid**, a late or due row is coloured, a paid one is quiet. The **Collect fee** window shows Total fee, Paid so far, Still
to pay, To pay now and its fees, and under the amount **where the money goes** (oldest fee first, as the server allocates: `whereMoneyGoes`),
what is still to pay after it and, when less than what is due now, that the rest stays due and is asked again with the next instalment. No API
change: the server already allocates oldest first and counts a fee gone by in "to pay now".

Same day, later (owner): **instalments due together are one line** in To pay now ("Instalments 3 + 4 of 4", each said under it; `payNowRows`),
every other fee its own line, and each line has its own **Collect fee** at the right, which opens the payment with what pays everything up to that
line (a payment fills the oldest fee first). **The admission fees come first of all** (`sortLines`): in the list, in To pay now and in where a
payment goes, even for a child who joined after an instalment fell due (registration and admission are taken at admission). Payments already
saved keep where they went.

Same day, later (owner, screenshot: "upar faltu, repeated"): the separate **To pay now** box under the cards is **gone**; it repeated the fees
table. Each due or late row of the **Fees** table has its own **Collect fee** at the right end, which opens the payment with everything owed up to
that row (admission first, then oldest first), so a left-over instalment and the new one are paid together. The header Collect fee stays. The
Collect fee window still groups instalments due together ("Instalments 3 + 4 of 4").

Same day, later (owner: a family may pay at once, in instalments or on days of its own): **How it is paid** on a student's Fees part opens
the class window's look for one student: Monthly / Every 3 months / Every 6 months / Once / Custom, dates and amounts editable. Instalments with
money on them, even part paid, are shown locked and stay; what is left of the yearly fee is placed on the days chosen and must add up to it (the
total never changes here; Change fees changes amounts). `PUT /fees/students/:studentId/plan` `{ type, instalments: [{ dueDate, amount }] }`
(fees.manage, the class plan's schema, days inside the session) -> `planLines`: kept instalments stay, new ones are numbered on from them
("Instalment 3 of 4"; one new row is "Yearly fee", or "Balance of yearly fee" after kept ones), one kept on its own day keeps its record; other fees
stay; the account becomes `custom` (a class change leaves it alone; Use class fees brings the class back). The way is not stored: the window
works it out from the dates (`studentPlan`).

**2026-12-27 (owner, screenshot: Any time, ₹1,000 paid of ₹10,500, the ₹9,500 left wanted monthly):** an instalment paid **in part** no longer
locks the rest. How it is paid shows while any yearly fee still has something due; the part paid keeps only what is on it (shown "Paid"), dated
no later than today, and the rest of it is placed with the unpaid instalments on the way chosen (Monthly / 3 / 6 months / Once / Any time /
Custom). Then every instalment is numbered again by its day ("Instalment 1 of 4" is the paid part). A receipt opened later shows that fee's
"left" as it stands now (0 on the paid part); its "After this payment" totals are unchanged.

Same day, later (owner): an **upcoming** fee has its own **Collect fee** too (a family may pay before the day; it starts with everything owed up
to that row, the server already fills upcoming fees in order). Every rupee box (`Input` with prefix "₹") takes **at most 6 digits** before the
point (`fitsRupees`, up to ₹9,99,999). The receipt and the fee bill open in a **smaller window** in the middle (`DocumentDialog compact`), not the
whole screen.

Same day, later (owner): **Use class fees** is no longer a button of the page; it sits at the left of the footer of **Change fees** and of **How it is
paid**, only for a student with fees of their own, and still asks to confirm.

Same day, later (owner: "discount on what is left or on the total? show it properly, both instalments get less"): once anything of the yearly fee
is paid, a **percent** discount asks **Discount of**: "What is left: ₹x" (the default) or "Whole yearly fee: ₹y". The window shows Yearly fee,
Paid, Left to pay, Discount, Left after discount, and each unpaid instalment as "₹6,000 - ₹733 = ₹5,267" (`discountPlan`, the server's
`discountShares` in the browser). It never falls on what is paid; it is spread over the unpaid instalments by their amounts. Server: the
discount keeps `on` ("total" default, "left") and, for "left", `of` = what was left of the yearly fee on the day it was given, so paying
more later does not shrink it. An amount in rupees is the same either way. The page says "Discount 10% of ₹11,000 left = ₹1,100".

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

### Concession (was Discount)

A percentage or an amount, with a **reason** (and who gave it), removable. One per student and session; the same one is given from the student's fee page
(**Concession**, **Sibling concession**, **Staff concession**) and from the student's page (More details > Edit > Fee concession), and shown on both.

**On which fees (2026-12-27, owner):** the window lists the student's fees (`concessionHeads` in the account): each fee of the class's yearly fee
(Tuition, Activity...), then every other fee by name (admission, separate, own), and **Overall (all fees)** ticks them all. A percent is one box, the
same on every fee ticked; rupees is a box per fee ticked. Stored as `discount.parts[] { key, name, value, share }`:

- A yearly fee (`yearly:<name>`) is its part (`share` = its amount / all yearly fees, at the student's new or old amounts) of the yearly instalments:
  the yearly parts are added and spread over the unpaid instalments by their amounts. One yearly fee, or none named (fees the school wrote): `yearly:*`.
- Any other fee (`fee:<name>`) falls on the fees of that name only. Never on a late fine, the bus fee or an earlier year's due.
- Never on what is paid: each fee is refused when the concession asks more than is still to pay of it ("Exam fee: the concession cannot be more than the
  ₹500 still to pay"). A percent of the yearly fee may be of **what is left** (`on: "left"`, fixed on the day) or of the whole.
- **Next session:** a student's new account takes their last concession by itself (`carriedConcession`, `from` = the session it came from): the same
  fees by name, a yearly fee's share worked out again from the new class's fees, a percent of what was left becomes of the whole. If the
  new class has none of those fees, it isn't carried over. If the new class's yearly fee hasn't been entered yet, the concession is there but takes nothing off
  until it is. The school is then asked whether the student keeps it ("Special fees in a new session").
- **When a class's yearly fees change,** the shares are worked out again (`sharesNow`, 2026-12-30), so 10% off the tuition fee stays 10% off the tuition fee. A
  fee that gets a new name keeps the share it had, and a percentage of what was left stays as it was fixed that day.
- An older discount (no `parts`) is still worked out as before: on the yearly instalments (every fee when there is no yearly fee).
- Who: `fees.manage` in the running year. Others see it on the student's page (with `fees.view`).

The student's old typed "Fee concession" (`Student.feeConcession`) is no longer a detail of Manage fields, Add student, the Excel or the bulk upload;
a value already there is shown on the student's page as a note until a concession is given, and never changed the money.

### Change fees (own fees)

The button says **Add fees** while the student has no fee of their own or of the class, and **Change fees** after that (2026-12-13). A name starting
"Bus fee" is refused for a new or renamed row ("Add the bus fee with the Bus fee button") and is not offered in the name list: the bus fee showed twice
on a student. One written by hand before this stays until it is removed.

The school writes the student's fees: names, dates (inside the session) and amounts; add or remove. **A fee with money on it, even part paid, is
locked** (2026-12-07, owner: what is paid is never changed): the window shows it as text with **Paid** / **Part paid: ₹x** and a lock, with no box and
no bin, and the server refuses a change of its name, date or amount (400, `lines.N.<field>`: "Money is paid on this fee, so it cannot be changed") or
its removal ("… has money paid on it, so it stays"). Only fees with nothing paid can be changed or removed. A change of the class no longer touches
this student (and a change of the class never touches a fee with money on it either). **Use class fees** brings the class's fees back (refused while money is on a fee written only for this student).
It is also there for a student who pays the class's fees on days of their own, and puts them back on the class's days.

### Special fees in a new session (`/fees/confirm`)

2026-12-30, owner: "bus fees pehle se hai toh continue karo; kisi bacche ki alag fees ya discount ho wahi rahe, aur school admin ko notify aaye jab session
change ho, jisse admin confirm karega ki aage wahi fees rakhni hai ya nahi". Before this, bus fees and fees written for one student had to be added again
every year.

**What carries over** (`services/carriedFees.ts`). It happens when the student's account for the new session is made, and it is taken from their last account
before that. If they left the school and their fees were settled, nothing carries over.

| What | In the new session | Needs an OK |
| :--- | :--- | :--- |
| **Bus fee** | The same amount for the same months. A child who started using the bus mid-session pays from the first month this time, but not for a month when nobody in the school paid (the holidays). A child who stopped using it before the others and isn't on a route any more isn't charged. "Once for the year" stays on the same day. It only comes from the session just before. | No |
| **Own fees** | The same fees and amounts, on the same days of the new session. Fees that were only asked once don't come along: admission fees, late fines, bounced cheque charges, "Money given back earlier" and an earlier year's due. A student who paid nothing still pays nothing. | Yes |
| **Own payment days** | For a family that pays the class's fees, only on different days: the new class fees, on the family's days. If the class's fees change later, their instalments change too (`FeeAccount.planDays`, `askedOf`). | Yes |
| **Concession** | As described under Concession. One that was only on a fee asked once, such as the admission fee, ends there. | Yes |

If the session starts late, a day that has already passed becomes the day it starts, as with the class's fees. A class's optional fees still have to be chosen
again for each student.

**The school decides, student by student.** Everything except the bus fee gets `review: { from, state: "waiting" }`. It applies as it is until someone
decides, so no family is asked for the full class fees by mistake in the meantime. The question comes back every new session. Students of the last class who
are still waiting for their result are asked about once it is in.

- **Notification:** when the session starts, the school admin sees "7 students' special fees need your OK for 2027-2028" in the bell. The dashboard says the
  same until everyone is decided. Both open **Fees > Special fees**.
- **The page** lists each student with what is special about their fees, what they pay and what the class pays. The choices are **Keep** and **Use class fees**,
  for one student, for the ticked ones, or **Keep for all**. If someone joined mid-session, it says so, because their own fees may have been for part of a year.
  Below is **Decided for 2027-2028**, with who decided and when. A student's own fees page shows the same in a line, with the same buttons.
- **Special fees in 2026-2027** (2027-01-02, owner: "jis ki is saal chal rahi hai unko dikhao, next year ke liye yahin se puch lenge"): everyone given own fees, a
  concession or payment days in the running session (`running`, no `review`), with what they pay and what the class asks of them. Only looked at, and changed on the
  student's fees; the next session asks about them above. A bus fee alone is not special fees.
- **Keep** changes no amounts. **Use class fees** ends their own fees, concession and payment days. The bus fee and anything already paid stay.
- **Every decision can be changed later:** **Use class fees** for someone who was kept, **Bring back** for someone who wasn't (`ownFeesAgain` takes it from last
  session again). A student's own fees can't come back once money is paid on the class's fees that replaced them; a concession and payment days still can.
- **A student who can't be changed is left as before**, and the reason is under their name (`left` in the answer): they have left the school, their class has no fees
  yet, money is paid on a fee written only for them, or there is nothing left to bring back. The others are still saved.
- **Changed by hand** (Change fees, How it is paid, Concession or Use class fees on the student's page): from someone who may decide, that is the decision. From
  anyone else, the student keeps waiting. Once there is a decision, any change by hand shows as **Changed by hand**, with that person's name.
- **Two people at once:** a request says what its screen was showing (`was`), so an old screen can't undo a newer decision.

**Who can decide:** the school admin. Nobody else, not even the principal, until the admin picks them with **Let others decide too** on the page. The list has
every teacher and staff member who can sign in, and the admin ticks people by name (`FeeReminder.confirmBy`). It is not a box on the Permissions page, because
a box there is for everyone with that role, and a school may want one teacher to do this, not all of them. A person who is picked gets the page in
their menu and the notification, straight away. It gives them nothing else: a teacher still can't open Student fees.

## Payments and receipts

- Cash, UPI, cheque, demand draft, card, online transfer; a cheque and a demand draft need their number. Dated up to today (and at most a year before the
  session). Part payments are fine; money goes to the **oldest fee first**.
- **Pay at once:** while nothing of the yearly fee is paid, a payment dated by the class discount's last day may take the discount; at least the discounted
  yearly fee must be paid.
- Each payment makes a **receipt** numbered per school and year (`2026-2027/0001`), with the school's name, logo and address, the fees it paid, the amount in
  words and the mode. The **fee bill** prints every fee, discount, payment and what is due now. Both print or save as PDF from the print window.
- The receipt also shows **where the session stands on the day it is made**: every fee with its due date, amount, paid, due and state, what is **due now**
  and the **next payment** (date, amount, which fees). "Powered by EduCentrex" stands small at the foot.
- The table is one session; what is **still asked counts every session**: an earlier year's unpaid fee has its own "Also to pay for 2025-2026" line, is in
  "Due now" / "Next payment" (the fee says its session), and "No further amount is due" is written only when nothing at all is. A cheque not cleared yet is
  noted beside it. The server works this out once (`coming` on the account) for the PDF, the screen, WhatsApp and the app notification.
- The school's **logo** goes on the PDF when it is a PNG or JPEG the server can safely draw (`utils/pdf/logo.ts`): a damaged one, or a PNG over
  2048 x 2048 pixels, is left out, and the upload refuses the latter (`LOGO_TOO_BIG`). The website draws a WebP, or a picture over 500 KB or 1024
  pixels, again at 512 pixels or less (a JPEG stays a JPEG, the rest become PNG).
  A WebP logo uploaded before 2026-12-17 has to be uploaded again to show on PDFs.
- A student name with no English letters: the file is named after the admission number. A line with Hindi in it is written in Noto Sans Devanagari (`backend/assets/fonts`), on every PDF the server makes.
- The parent gets that PDF on **WhatsApp by itself** when the school takes the payment (a cheque or draft: when it is marked cleared), if the school has
  WhatsApp messages (docs/whatsapp.md). Payments entered from a file send nothing.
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
  left are not brought back, and neither is a concession. If those came from last session, **Bring back** on the student's fees page (or on Special fees)
  returns them in one step.

On the account of a student who left, **Set final fees** (not less than what was paid) and **Give money back** (caution money, an advance: date, mode, note;
never more than was paid; cancellable with a reason) work as before.

## Earlier years

An earlier year's dues stay with the student and show on the list ("+ ₹700 earlier") and the account's year chips. An earlier year only takes payments (and
their cancelling, final fees and money given back); its fees are not changed. Payments are taken from the running view (a year picked in the top bar is
read-only, as everywhere).

### The due moves into the next session (2026-12-27, owner, choice A)

What a session leaves unpaid is added to the student's fees of the next session, and the old session keeps the record that it was not paid
(`services/dues.ts`):

- **When:** as soon as the student has an account in the running session (the new year's first read makes it), oldest earlier session first: on
  every read of the whole school's fees (`syncAccounts` without `only`; earlier accounts are read one at a time and only the owing ones are written),
  on a read of one student, and whenever an earlier session owes again (a receipt there cancelled, a cheque bounced: `changeAccount` calls
  `duesAfterChange`). A school with one session only reads nothing more. A student with no account this session (one who left, a passed-out child)
  keeps the due where it was; coming back, it moves.
- **The old session:** a **move** `{ key, to, toName, amount, allocations, at }` on `FeeAccount.moves`, on its unpaid fees oldest first. It is not a
  receipt (no money; never in the day book, Collected today or reports). Those fees read **Moved to next year** (status `moved`, `moved` on the line,
  `totals.moved`), its due becomes 0, and the page, the fee bill and the total receipt say "Not paid in 2026-2027, moved to 2027-2028: ₹X". A move is
  never removed. Final fees on that session cannot go below paid + moved.
- **The new session:** one fee of kind `previous`, **"Previous year's due (2026-2027)"**, due on the session's first day, paid **first of all**
  (`sortLines`), counted in Total, Still to pay and To pay now. No late fine, no discount on it; Change fees and the class's fees leave it alone (a
  system line). Leaving, it is asked **apart from the final fee, in full** (the leaving window shows it as "Earlier years"; `settleLines`
  keeps it as it is, `leavingFee` leaves it out): a final fee of ₹0 never drops last year's due.
- **Without transactions** like the advance: the new session gets the fee with the key `due-<old account>-<moves so far>` (`IFeeLine.key`) first,
  then the old one writes the move; a run that stopped between the two only writes the move the next time.

## Upload paid fees (`/fees/students/upload`)

No button leads here since 2026-12-07 (owner: "samajh nahi aaya, hata do"); the page is kept, opened by its address, for a school that brings its old records.

**Download sample** (`GET /collection/template`): every student who owes something this year, with columns to fill: Amount paid, Paid on (DD-MM-YYYY), Payment
mode (blank = cash), Reference, Note. Rows left without an amount are ignored. The file is read and **every row checked** (unknown admission number, amount more
than due, bad or future date, missing cheque number...), then **Add N payments** makes a receipt for each good row. A payment entered from a file before (same
student, amount, date and mode) is **not entered again**. Running year only; up to 2000 rows.

## Reminders

- **App notification** to the parents who have a login: once a day (9 AM to 10 PM India), the school's days before a due date ("Fee due soon for Asha: ₹5,600")
  and then every N days while something is unpaid ("Fee pending for Asha: ₹17,000", counted from the due date, or from the day the fee was written if later).
  One line per child; a due date only reminds. Kinds `fees.due`, `fees.pending`; they open the child's page.
- **Waiting for a result** (2026-12-30): the new session's fees are there from day one. A child waiting for a result in the **last class** is only reminded of
  what is left from earlier years until the result is entered, because a child who passed has left and owes nothing for the new session. The same goes for a child
  marked Leave on a list that wasn't approved in time (`PromotionAfterService.maybeGone`). Every other child who is waiting is reminded of the fees of the class
  they are in now, and pays the new class's fees once promoted.
- **WhatsApp**: a button on the list and on the student's page (`POST /api/v1/fees/students/:studentId/remind`, `fees.collect` or `fees.manage`) sends the same
  reminder at once, for every fee whose day has come, an earlier session's too; nothing to pay now is refused (`FEE_NOTHING_DUE`). See docs/whatsapp.md.

## The parent's view

On the child's page, **Fees** (permission `child.fees`, on for parents by default): total, paid, to pay now, every fee with its date and state, each receipt and
the fee bill to print, and earlier years. A parent cannot pay online.

## What is kept (backend/src/main/fees)

- **`FeeStructure`**: one record per school, session and class: `items[]`, `plan`, `fullPay`, `updatedBy`, `copiedFrom` (the session its fees were carried over from,
  until someone changes them). Optimistic concurrency.
- **`FeeReminder`**: one per school, year-free: `beforeDays`, `everyDays` (null = off), `lastRunOn`, `confirmBy` (the people who can decide on special fees). **`FeeLayout`**: the school's sections, year-free.
- **`FeeAccount`**: one per school, session and student (unique): `classId`, `type` (new / old), `custom`, `discount`, `lines[] { kind, itemId, name, dueDate,
  amount, optional, since }`, `payments[] { number, paidOn, mode, reference, amount, note, allocations[], source, receivedBy, cancelled }`, `refunds[]`,
  `settlement`, `bus`, `planDays[] { dueDate, amount }` (the class's fees on the family's own days), `review { from, state, by, at }` (`waiting`, `kept`,
  `stopped`, `changed`: what came from last session, and the decision). **Paid and due are never stored**: they are worked out from the valid receipts. Optimistic concurrency (two payments at once cannot take more
  than is due).
- **`FeeCounter`**: the last receipt number per school and session.

All are `tenantScope`d. The old module's collections (`feeheads`, `feelines`, `concessions`, `feesettings`, `studentconcessions`, `feecharges`, `feereceipts`)
are not read; nothing deletes them. The sums are in `services/accountCalc.ts` (no database), syncing in `services/accountSync.ts`.

## API (`/api/v1/fees`)

| Request | Does | Needs |
| :--- | :--- | :--- |
| `GET /structure` | every class's fees, plan, discount and `sameAs`, and the reminder | `fees.view` |
| `POST /structure/:classId/items`, `PUT` / `DELETE .../items/:itemId` | add, change, remove a fee (`amount`, `oldAmount`; unsaid old = the same, nothing at admission) | `fees.manage` |
| `PUT /structure/:classId/plan`, `PUT` / `DELETE .../full-pay`, `POST .../copy` | instalments, discount, copy | `fees.manage` |
| `PUT /reminder`, `PUT /sections` | the school's reminder and sections | `fees.manage` |
| `GET /students?classId&show&mark&q&page` | totals, classes and (for a class, search or filter) students; `mark` is `rte`, `bpl`, `any` (either of the two), `hosteler` or `tuition` and joins the other filters | `fees.collect` or `fees.manage` |
| `GET /students/:studentId?yearId` | one account | `fees.collect` or `fees.manage` |
| `PUT /students/type { studentIds, type }` | new / old, many at once | `fees.manage` |
| `PUT /students/:id/optional { itemIds }` | optional fees | `fees.manage` |
| `PUT` / `DELETE /students/:id/discount` | discount | `fees.manage` |
| `PUT` / `DELETE /students/:id/lines` | own fees / class fees again | `fees.manage` |
| `POST /students/:id/payments` | a payment; answers the receipt id and the account | `fees.collect` |
| `POST /students/:id/payments/:paymentId/cancel { reason }` | cancel a receipt | `fees.manage` |
| `POST /students/:id/settle`, `/refunds`, `/refunds/:refundId/cancel` | final fee, money back | `fees.manage` |
| `GET /collection/template`, `POST /collection/read` (file), `POST /collection/import { rows }` | upload of paid fees | `fees.collect` |
| `GET /confirm` | the students whose special fees need an OK, those already decided this session, and those given special fees in it | the school admin, and whoever they picked |
| `POST /confirm { studentIds, keep, was }` | keep them, or use the class fees (up to 500 students); answers `done` and `left[] { studentId, name, why }` | the same |
| `GET /confirm/people`, `PUT /confirm/people { userIds }` | the teachers and staff who can sign in, and which of them can decide | the school admin |

Parent: `GET /api/v1/parent/children/:id/fees?yearId` (own child, `child.fees`). Every change of an account answers with the account.

Answers: 404 `STUDENT_NOT_FOUND`, `FEE_ACCOUNT_NOT_FOUND`, `FEE_RECEIPT_NOT_FOUND`, `FEE_REFUND_NOT_FOUND`, `CLASS_NOT_FOUND`; 409 `PAST_YEAR_FEES`,
`YEAR_READ_ONLY`, `CUSTOM_FEES`, `NO_FULL_PAY_DISCOUNT`, `FEE_RECEIPT_CANCELLED`, `FEE_REFUND_CANCELLED`, `REFUNDS_NEED_THIS_MONEY`, `FEE_OWN_LINE_PAID`,
`FEES_CHANGED`, `NO_ACADEMIC_YEAR`; 400 `VALIDATION_ERROR` with `details` by box, `FEE_COLUMNS_MISSING`, `IMPORT_*`.

## Who may use it (docs/permissions.md)

- `fees.view`: the class fee structure.
- `fees.collect` (brings `fees.view`): Student fees, payments, receipts, upload.
- `fees.manage` (brings `fees.view`): change fees (structure, own fees, discount, new / old), cancel receipts, final fees, money back.
- `child.fees`: a parent sees their child's fees.
- `fees.confirm`: decide on special fees in a new session. Not a box: the school admin, and the people they picked by name (`PermissionService.mayConfirmFees`,
  `requireFeeConfirmer`). The session carries it.

The school admin and the principal always have the first three; the **accountant** starts with them. Teachers never do.

## Screens (FrontEnd-React)

`pages/fees/{FeeStructure,StudentFees,StudentAccount,UploadPaidFees,SpecialFees}.tsx`; `components/fees/*` (`AccountDialogs`, `FeeSheets` = receipt and bill,
`LineStatusBadge`, structure parts; `special/` = the Special fees page); `components/parent/ChildFees.tsx`; `redux/api/feesApi.ts` (tags `Fees`, `StudentFees`, `FeeAccount`: a change puts its
answer straight into the page, no second read); `utils/fees.ts` (`equalSplit` is the server's; amount in words).

## Tests

Backend `fees/__tests__/`: `fees`, `fees.isolation`, `accountCalc`, `accounts`, `studentFees.isolation`, `feeReminders`, `feeUpload` (helpers `test/fees.ts`).
Frontend `pages/fees/__tests__/{Fees,StudentFees}.test.tsx`, `pages/parent/__tests__/ChildFees.test.tsx`, `utils/__tests__/fees.test.ts`, `navConfig.test.ts`.

## One payment, one receipt (2026-12-07)

Each Collect fee window makes a `key` (a random UUID, `newPaymentKey` in `utils/fees.ts`) and sends it with `POST /fees/students/:id/payments`.
The receipt keeps it. The same key again (the network failed and Save was pressed again, or two requests at once: the second is made again on
the fresh record by `changeAccount` and finds it) gives back the same receipt and adds nothing. The same key with another amount, or on a
cancelled receipt, is refused (409 `FEE_PAYMENT_ALREADY_SAVED`). An uploaded row has no key (the upload has its own repeat check).

## Earlier day, advance and cheques (2026-12-07, owner)

- **Earlier day**: only the school admin and the principal may write a day before today on money received, money given back or an uploaded
  row (`FULL_ACCESS_ROLES`, message `PAST_DAY`). Everyone else enters today; the page shows "Today, …" instead of the date box.
- **Advance**: a payment over what is still to pay is refused unless the body says `advance: true`. The page never refuses it (2026-12-27, owner): Save opens
  "Extra money kept as advance" (web) or shows the same note (phone): fees added in this session till its last day are paid from it first, and
  from the next day, when the new session starts, what is left goes into next year's fees; a tick "Keep ₹X as advance" is needed to save. The money
  on no fee stays on its receipt (`purseOf` / `leftoverOf` in `accountCalc.ts`); `settleAdvance` (services/advance.ts) puts it on unpaid
  fees, oldest first, before every save (`changeAccount`) and after a class sync, and keeps `FeeAccount.advance` for lists. Money given back
  comes from the advance first (`refund.fromAdvance`). A receipt cannot be cancelled while money given back stands on it.
  Next year: `advanceAfterSync` adds a receipt "Advance of <year>" (mode `advance`, source `carried`, keyed so it is made once) to the running
  year and a return "Moved to <year>" (`movedTo`) to the earlier one; neither is in the day book, neither can be cancelled by hand.
  Not done: an advance paying an earlier year's due.
- **Cheque / demand draft**: typed in, it waits (`clearance.status: "pending"`, no allocations, `totals.pending`); what it covers cannot be
  taken twice. `POST …/payments/:id/clear` puts it on the fees of that day (oldest first; the yearly fee at once if it was given for that and
  the discount stands; any over is advance). `POST …/payments/:id/bounce` `{ reason, charge }` cancels it and adds "Cheque bounce charge" due
  today when a charge is given. Both need `fees.manage`. The day book and today's collection count a cheque on the day it was cleared.
  An uploaded cheque row counts at once (old money).

## Late fine (2026-12-07, owner: optional; by the day, the month or the year)

- Off until the school switches it on: Fee structure > **Late fine** (`PUT /fees/late-fine` `{ lateFine: { per: day|month|year, amount,
  graceDays 0-365, max | null } | null }`, kept in `FeeReminder.lateFine`, `fees.change`). The rule is the whole school's.
- Each fee unpaid after its date plus the days of grace (or paid late) gets a line of kind `fine`, "Late fine: <fee>", `itemId` = the fee's
  line, due the day after the grace. Units late: days; months = days / 30 rounded up; years = days / 365 rounded up; never above `max`. It
  stops growing on the day the fee is paid (a cheque: the day it was cleared). `withFines` / `fineFor` (accountCalc.ts) are pure;
  `settleFines` runs before every save, `finesAfterSync` after a class sync, so a list and an account read show today's fine.
- A fine is paid like any fee (oldest first); a discount never falls on it; Change fees neither shows nor drops it (system lines, as `bus`).
  Switched off: a fine with money on it stays as it is, the rest go. A settled account keeps what was decided.
- **Let go**: `PUT /fees/students/:id/fines/:lineId/waive` `{ reason }` (`fees.manage`): the fine keeps only what was paid of it and does
  not come back (`FeeAccount.waivedFines`). The page: a "Let go" button on the fine's row, a reason asked.

## Bus fee (2026-12-07, owner: per student; some months or the whole year)

- Off for every student. On a student's fees, **Bus fee** (`PUT /fees/students/:id/bus`, `fees.change`):
  `{ bus: { way: "months", amount, months: ["2026-11", …] } | { way: "year", amount, dueDate } | null }`, kept in `FeeAccount.bus`.
- Each month: one line of kind `bus` per month ticked, "Bus fee: November 2026", due on the 10th (inside the session). Once for the year: one
  line "Bus fee for the year" on the day chosen. `busLines` (accountCalc.ts) writes them.
- A month (or the year) with money on it stays exactly as it is: switched off, the paid months stay; a paid year cannot become months or change.
- The window starts from the stop's monthly fee (Transport > route stop `fee`, the student's `RouteRider`; `busStop` in the account). It is
  not the class's fee: a class change, Change fees and Use class fees leave it; a discount never falls on it; a late fine counts on it like any fee.
  A student leaving is asked the months due up to the leaving month.
- It carries over to the next session by itself, and doesn't need an OK ("Special fees in a new session" above).

## Siblings and the school staff's children (2026-12-07, owner: an option, never by itself)

- **Siblings**: the account names the other active students who share a parent (`siblings`; one Guardian = one family, linked by mobile).
  The page shows "Sibling in this school: …" with links, and a **Sibling discount** button (the Discount window, reason "Sibling").
- **Staff family**: Add student (Parents step) and Edit student have an optional card "School staff family": switched on, choose a teacher or
  staff member (`GET /students/staff-choices`, `students.add`/`students.edit`) and Child or Relative. Kept on the student as
  `staffWard { personId, kind, name, relation }` (students/services/staffWard.ts; another school's person is refused). The fees show
  "Child of <name> (teacher)" with a **Staff discount** button (reason "Staff child" / "Staff relative"); fees of their own: Change fees.
- Neither changes any money by itself. Both are left out of the parent's view.

## On the student's page (2026-12-07, owner)

Under a student's details (`/school/students/:id`) the card **Fees <year>** shows Total fee, Paid, Still to pay (with what is due now and late) and
**Next fee** (`nextFee` in `utils/fees.ts`: the earliest day a fee is still owed after today, with all due that day), and **Open fees** to
`/fees/students/:id`. It reads the account (one request) only for whoever has `fees.view`, `fees.collect` or `fees.manage`; a teacher never.
The owner chose "only to look" for the vice principal and the director: their kinds (`vice_principal`, `management`) start with `fees.view`,
which since this day also reads one student's account (`GET /fees/students/:id`), never the list of all students and never a payment. On the
fee page they see the fees and the receipts but no Collect fee, WhatsApp or PDF sending, and the crumb leads to Students.

## Mobile app (school_mob_app, 2026-12-07)

Same rules as the website; the server checks them all again.

- **Collect fee** (`features/accounts/ui/CollectFeeScreen.tsx`) reads the account first (`GET /fees/students/:id`, the query
  `['page','fee-account',id]` shared with the opened fee row). It shows the totals, the fees asked now line by line (late fines and bus
  months too), and the facts (discount, advance, a cheque waiting, bus fee, siblings, staff family: `feeFacts` in `features/accounts/model.ts`).
- Sends `key` (one per screen, `newPaymentKey`), `yearId`, `once` (the yearly offer switch) and `advance` (only when "Keep ₹X as advance"
  is on; `payPlan` takes a waiting cheque and the once discount off what is still open, in paise). Only the school admin and the principal
  see the date boxes; everyone else sends the account's `today`. A cheque or demand draft needs its number and is said to count when cleared.
- **Student fees row**, opened (`FeeAccountParts.tsx`): receipts (paper buttons; a waiting cheque reads "Not cleared"), and for
  `fees.manage` **Cleared** / **Bounced** (reason + charge) on a waiting cheque and **Let go** (reason) on a late fine.
- **Student page** (2026-12-07): at the end of the Student screen, the card **Fees <year>** (`StudentFeesCard`: Total fee, Paid, Still to pay,
  Next fee by `nextFee`) and **Open fees** to the **StudentFees** screen (`StudentFeesScreen.tsx`: figures, fees asked now, facts, receipts,
  Collect fee / Take advance for `fees.collect`). Only for `fees.view` / `fees.collect` / `fees.manage` (`seesFees`); a teacher is never asked.
- Not on the phone: setting the bus fee, giving a discount, own fees, the late fine rule, money given back, deciding on special fees in a new session (the
  website does these). The notification about special fees shows on the phone too.

## Not built (ask first)

Online payment by parents, raising every class's fees by a percent at once, SMS. Collection by date range and by who took it is in the Day book.
