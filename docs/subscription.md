# Subscription: what a school pays for the software

Built 2026-12-05. Backend `backend/src/main/subscription`, web `pages/superAdmin/Plans.tsx` and `pages/subscription/Subscription.tsx`.
Online payment is a **test step** for now; Razorpay comes later.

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
- **Who.** The price and the list are the super admin's. A school's subscription is its administrator's alone (not a permission).

## API

| | |
|---|---|
| `GET/PUT /plans` | slabs, yearly discount, free months (super admin) |
| `GET /plans/schools` | each approved school: students, monthly charge, state, free and paid till |
| `PUT /plans/schools/:id/free-till` | `{ freeTill }` |
| `GET /subscription` | the school's state, price, next periods and payments |
| `POST /subscription/orders` | `{ cycle: "monthly" \| "yearly" }`: the server works out the amount |
| `POST /subscription/orders/:id/confirm` | marks it paid and extends the cover |

`/auth/me` gives the administrator of an approved school `tenant.subscription` (`state`, `plan`, `validTill`, `daysLeft`, `warn`), so the
home page, the window and the bar cost no request. `POST /tenants/:id/approve` takes `freeMonths`.

An order replaces any unpaid one, keeps its amount, and cannot be paid after 30 minutes. A payment is counted once.

Stored: `PricingPlan` (platform's, one), `SchoolSubscription` (one per school), `SubscriptionPayment` (orders and receipts). Neither of the
school's two belongs to an academic year: billing goes by calendar months.

## The test payment, and Razorpay later

`env.paymentTestMode` is on in development and tests. On a live server it is **off** (orders are refused, the buttons are disabled) unless
`PAYMENT_TEST_MODE=true`, because the test step lets a school cover itself without paying. Do not set it on a server real schools use.

To add Razorpay: `order()` creates a Razorpay order and stores `gatewayOrderId`; the web opens Razorpay checkout; `confirm()` takes the
payment id and signature and verifies the signature **before** anything is written; a webhook covers a browser that closed in between.

**Not built:** GST invoice or PDF receipt, email reminders, automatic monthly debit, refunds.
