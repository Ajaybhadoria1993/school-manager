# Subscription: what a school pays for the software

Built 2026-12-05. Backend `backend/src/main/subscription`, web `pages/superAdmin/Plans.tsx` and `pages/subscription/Subscription.tsx`.
Online payment goes through **Razorpay** when its keys are set (below); without them it is the **test step**.

## Rules

- **Price.** The super admin sets slabs of students with a price per student per month (for example up to 500: ₹15, above: ₹12). **Every**
  student is at the rate of the slab the count falls in: 600 students pay 600 × ₹12. So just over a boundary can cost less than just under it.
- **Who is counted.** Active students of the whole school, all its boards, mediums and branches: one school, one bill.
- **Yearly.** 12 months less the discount the super admin sets, in whole rupees.
- **Free time.** It starts on the day of approval, by itself. In the approval window the super admin says how many months THIS school is free
  (it starts with the plan's usual number, 3 to begin with; 0 for none; at most 24). Changing the usual number does not touch schools
  already started. The super admin can change one school's "Free till" day later.
- **Subscribing during the free time.** Allowed; the paid days begin the day after the last free one. The page, the payment window and the
  "Subscription done" window say since when and till when it is free, and when the plan starts (`components/subscription/PlanNote.tsx`);
  a plan already paid for is marked "Starts <day>", not "Current plan". `GET /subscription` gives `freeFrom` (the day of approval).
- **Monthly to yearly (or back).** Just subscribe to the other one: the running plan is not cut short or refunded, the new one starts the day
  after what is covered. `GET /subscription` gives `running` and `upcoming`; the session gives `change` (running, next, on), so the top bar keeps
  the running plan's name and says "Yearly from <day>".
- **Plan in the top bar.** The administrator's account menu begins with the plan: "Free tier" (blue), "Monthly plan" / "Yearly plan" (gold)
  or "Payment due" (red), the day it lasts to and "Manage". The account picture wears the same colour (`components/layout/planLook.ts`).
- **What the school sees.** On the administrator's home page: "Free till ..., N days left". The Subscription page says what the subscription
  is, how it stands, the monthly and yearly price, everything included (`constants/subscriptionFeatures.ts`: add a module there when one is
  built) and the payments.
- **Paying.** A payment covers one month or one year from the day after what is already covered (free or paid), or from today once that is
  over. Paying early loses nothing.
- **Not paying.** Only warnings: a window when the administrator comes in ("Later" or "Pay now") and a bar across their screens, from 7
  days before the free time or a yearly payment ends, from 3 days before a monthly one, and after. "Overdue" in the super admin's list.
  Nothing is switched off. No warning before a price is set.
- **No slip changes a setting.** On the Plan page the values are only shown; each is changed in a window that then asks again with what
  is there now and what it will be.
- **Two plans.** *Pro*: every feature, the slab price per student (monthly or yearly). *Basic*: one flat price a year for the whole school
  (`basicYearly`, 20,000 to begin with; yearly only), with **photo upload, document upload, WhatsApp and the bus tracking map off**
  (`BASIC_OFF_FEATURES`). The **add-on** (one for all four, `addonRate` per student per month, 5 to begin with) switches them on:
  Basic + add-on yearly = `basicYearly + students × addonRate × 12`. A price left empty (null) is not offered.
- **The add-on after Basic is paid (month by month, or the rest of the plan).** Basic is paid once: while a Basic plan is paid (running, or
  paid and starting later, as for a school still in its free time) it is not sold again (`BASIC_ALREADY_PAID`); only the add-on can be added:
  `POST /subscription/orders` `{ cycle: "monthly" | "yearly", tier: "basic", addonOnly: true }`. `monthly` covers one month, `yearly` covers all
  the rest of the Basic plan. Each begins on the first day not covered yet (today, the plan's first day, or the day after the add-on paid
  already), so months can follow one another. It costs students × `addonRate` × the months (GST on top) and covers no new days: the payment has
  `kind: "addon"`, `from`, `to`, and `paidTill` is not touched. Refused with `NO_BASIC_PLAN` or `ADDON_ALREADY_ON` (covered to the plan's end).
  `GET /subscription` gives `basicPaid` (from, to, `addonTill`, `addonTaken`) and `addonNow` (the rest of the plan, and `monthly`) while there is
  something to add. Basic with the add-on bought together is for the whole year. An open Razorpay order for the same thing is given again, not made
  twice, so one thing cannot be paid twice by two orders.
- **New students on a yearly plan** (2026-12-25, owner). A yearly payment is made for the students of that day. Students added after it are
  paid for **now**, within **15 days** (`EXTRA_PAY_DAYS`): each yearly payment still running or to come that is charged per student (Pro yearly,
  Basic yearly with the add-on, the add-on for the rest of a Basic plan) gets a line: today's active students over what it covers (its own
  `students` plus the "students" payments made for it since) × **its own rate** for a student a month × its months left, a part of a month a
  whole month, **no yearly discount**, GST on top. **A yearly plan's first 15 days are free of it** (2026-12-25, owner: schools add students as a
  session starts, and a plan bought in the free time starts after it): its new students are counted on its 15th day (plan from 16 Mar: 31 Mar),
  from its first day, and are then to be paid within 15 days (15 Apr). Students added later in the plan are billed from the day they come. The months count from the first day there were more students (`SchoolSubscription.extraSince`),
  so paying late never costs less. A student who leaves before it is paid lowers it; only students over what is paid count. A monthly plan
  pays nothing now: its next payment is for the students of that day. Basic without the add-on does not depend on students.
  `ExtraStudents` (`extraStudents.service.ts`) works it out; `extraSince` is kept by the half-hourly job (with `PlanFeatures`), the Subscription
  page and the order, and cleared once nothing is owed (a payment that leaves students still owed starts their 15 days again).
  `POST /subscription/orders` `{ cycle: "yearly", extraStudents: true }` makes a payment `kind: "students"` with `extraFor` (one line per
  yearly payment: students, rate, months, from, to); it covers no new days. `NO_EXTRA_STUDENTS` when nothing is owed. `GET /subscription` gives
  `extraStudents` (lines, quote, since, payBy, overdue); the session gives `subscription.extra` (students, amount, payBy, overdue).
  `GET /subscription` also gives `newStudents`: the active students added since the last payment that counted them (the latest 50 and the total,
  each with the day it was added). On a Pro monthly plan the page says they are in the next monthly payment (its day, students and price), with
  nothing to pay now; on a yearly plan, the day they are counted (`billOn`, in its first 15 days) or that they are billed below.
  **Not paying: warnings only** (the owner's choice): a bar for the administrator from the first day ("Pay now" opens the page's "New
  students to pay for" card), red after the 15 days, and then the window at sign-in too; the super admin's Schools table shows "N new students
  unpaid" (", overdue"). Nothing is switched off.
- **How Basic switches features off.** `Tenant.planDisabledFeatures`, kept by `PlanFeatures` (`planFeatures.service.ts`) after each payment and
  every 30 minutes. `disabledFeaturesOf()` gives it together with the super admin's own switches (`disabledFeatures`), so the two never
  overwrite each other. Free time and a lapsed Pro plan switch nothing off; a Basic plan that has ended without the add-on keeps the four off (the school never paid for them).
- **GST.** `gstPercent` (0 to begin with) is added **on top** of every price. A payment keeps `base`, `gst`, `gstPercent` and `amount` (the
  total charged); the receipt shows the rows.
- **The school's page.** Top to bottom: the Pro and Basic cards (price, GST in small print, what is in and out, active students), the add-on card (only when Basic is paid), the comparison table, then the descriptions and the payment history. A paid Basic shows as one highlighted card with a disabled Paid button.
- **Super admin's Plan page.** Money cards, the schools table with each school's plan, add-on and renewal day, and the list of payments (`GET /plans/payments`).
- **Who.** The price and the list are the super admin's. A school's subscription is its administrator's alone (not a permission).

## API

| | |
|---|---|
| `GET/PUT /plans` | slabs, yearly discount, free months (super admin) |
| `GET/PUT /plans/offers` | `{ basicYearly, addonRate, gstPercent }` (super admin); null = not offered |
| `GET /plans/payments` | super admin's money page: totals (all time, this month, GST), each school's plan (Pro / Basic / add-on), the day it renews, and every paid payment with the Razorpay payment id |
| `GET /plans/schools` | each approved school: students, monthly charge, state, free and paid till |
| `PUT /plans/schools/:id/free-till` | `{ freeTill }` |
| `GET /subscription` | the school's state, price, next periods and payments |
| `POST /subscription/orders` | `{ cycle, tier?: "pro" \| "basic", addon? }`: the server works out the amount; with Razorpay it answers `razorpay: { keyId, orderId, amountPaise }` |
| `POST /subscription/orders/:id/confirm` | `{ razorpayPaymentId, razorpaySignature }` (nothing in the test step): checks the signature, marks it paid, extends the cover |
| `POST /subscription/webhook/razorpay` | public; checks `x-razorpay-signature` over the raw body; `payment.captured` / `order.paid` settle the order |

`/auth/me` gives the administrator of an approved school `tenant.subscription` (`state`, `plan`, `validTill`, `daysLeft`, `warn`), so the
home page, the window and the bar cost no request. `POST /tenants/:id/approve` takes `freeMonths`.

**Staff app (2026-12-25):** the same two bars (the time running out, new students to pay for) on top of every home page, for whoever pays
(`maySubscribe`), from the session's `tenant.subscription` (`features/home/renewal.ts`, `ui/RenewalBars.tsx`). Pressing a bar opens the website's
`/subscription` in the phone's browser: paying stays on the website. The phone reads the session again when it comes back to the front, on pull
to refresh of a home page, on a `subscription` or `plans` change, and (the payer's phone only) on a `students` change.

An order replaces any unpaid one, keeps its amount, and cannot be paid after 30 minutes. A payment is counted once.

Stored: `PricingPlan` (platform's, one), `SchoolSubscription` (one per school), `SubscriptionPayment` (orders and receipts). Neither of the
school's two belongs to an academic year: billing goes by calendar months.

## The test payment, and Razorpay later

`env.paymentTestMode` is on in development and tests. On a live server it is **off** (orders are refused, the buttons are disabled) unless
`PAYMENT_TEST_MODE=true`, because the test step lets a school cover itself without paying. Do not set it on a server real schools use.

**Razorpay** (built): the account is Alpha Techno IT's own; EduCentrex is one more website in it and every order carries `notes.product="educentrex"`.
`order()` creates the Razorpay order (`razorpay.service.ts`) and stores `gatewayOrderId`; the web opens Razorpay checkout
(`utils/razorpayCheckout.ts`); `confirm()` verifies the signature (HMAC-SHA256 of `orderId|paymentId` with the key secret) **before** anything is
written; the webhook covers a browser that closed in between, and a payment is counted once whichever arrives first. A Razorpay order has no
30-minute expiry (money may already be taken).

The web server's Content-Security-Policy (`deploy/Caddyfile.app`) must allow Razorpay (`checkout.razorpay.com` for the script, `*.razorpay.com` for frames, requests and the bank redirect), or checkout shows "Razorpay did not load". It does since 2026-12-25.

Dashboard steps: add `educentrex.in` under Website and app; create the webhook with the URL above and the events `payment.captured` and
`order.paid`; put the same secret in `RAZORPAY_WEBHOOK_SECRET`; set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` (test keys first).

**Not built:** GST invoice or PDF receipt, email reminders, automatic monthly debit (Phase 2: Razorpay e-mandate, ₹15,000 limit, 24 h notice before each debit), refunds, a GST invoice number.
