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
- **The add-on in the middle of the year.** A school on a running Basic plan can take the add-on any day: `POST /subscription/orders`
  `{ cycle: "yearly", tier: "basic", addonOnly: true }`. It costs students × `addonRate` × the months left of the plan (a part of a month
  counts as one; GST on top) and covers no new days: the payment has `kind: "addon"`, `from` = the day it is paid, `to` = the Basic plan's last
  day, and `paidTill` is not touched. The four features come on at once. Refused with `NO_BASIC_PLAN` (no Basic plan running) or
  `ADDON_ALREADY_ON`. `GET /subscription` gives `addonNow` (until, months, rate, quote) while there is something to add. At the next renewal
  the school chooses Basic or Basic + add-on again.
- **How Basic switches features off.** `Tenant.planDisabledFeatures`, kept by `PlanFeatures` (`planFeatures.service.ts`) after each payment and
  every 30 minutes. `disabledFeaturesOf()` gives it together with the super admin's own switches (`disabledFeatures`), so the two never
  overwrite each other. Free time and a lapsed plan switch nothing off.
- **GST.** `gstPercent` (0 to begin with) is added **on top** of every price. A payment keeps `base`, `gst`, `gstPercent` and `amount` (the
  total charged); the receipt shows the rows.
- **"Your price" on the school's page.** In plain words: the active students today, and the final amount of Pro (monthly and yearly), Basic and Basic + add-on worked out for them, with the GST.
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
