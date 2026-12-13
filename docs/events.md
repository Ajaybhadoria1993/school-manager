# Events and functions

2026-12-07, the owner: "Event & Function ka tab banao... annual function mein per student 500 rupaye... ise school fees se alag rakhna".
A school program (annual function, picnic, sports day) and the money it asks from each child. This money is kept apart from Fees.

## The owner's choices

- **Who pays, and where:** only at the office. The parents' app does not pay yet.
- **Who it is for:** the whole school or some classes. Every child takes part (compulsory), or only those who say yes (optional).
- **No form:** there is no form to fill before paying.
- **Special day:** the event is separate from a special day. It shows on the calendar ("Event & function"). The "money to bring" box on a special day is removed
  (see docs/timetable.md).

## Rules (server: `backend/src/main/schoolEvents`)

- An event belongs to an academic year. A closed year is read only (`YEAR_CLOSED`).
- **Its children** are the children enrolled in its classes in that year (every class when none is chosen). A child who paid, or whose answer was
  written, stays on the list.
- **Status of a child:**
  - **paid**, **part** or **due** when there is money;
  - **not_joining**, **not_asked** or **joining** for an optional event;
  - **free** when there is no money.
- **Taking money:**
  - The amount must be a whole rupee amount, up to what is still to pay ("Only ₹X is still to pay").
  - A cheque or a bank transfer needs its number.
  - The day can be any day up to today.
  - A child not asked yet owes the whole amount. Paying for an optional event writes the child's answer as yes.
- **Receipt:** its own series `EV/<year>/0001`, never a fee receipt. Cancelling one needs a reason, and it stays on the list as cancelled
  (`events.manage`).
- **Once money is taken:**
  - The amount, who takes part, and a class with a paying child cannot change (`EVENT_HAS_MONEY`).
  - The event cannot be taken off.
  - A child who paid cannot be marked not joining.
- **Day book:** the money comes in as type `event`. `totals.events` is part of `totals.in`, so the Day book, its PDF and the dashboard balance include it.
  A student's fee account never changes.

## Who may (Permissions > Events and functions)

| Key | What |
| --- | --- |
| `events.view` | See the events, their children and their receipts |
| `events.collect` | Take the money, give the receipt, note who takes part |
| `events.manage` | Add, change and take off events, and cancel a receipt |

- Defaults:
  - **Accountant:** all three.
  - **Receptionist:** view and collect.
- A school that has already saved a list for a role must tick these keys itself.

## API (`/api/v1/school-events`)

| Method and path | What it does |
| --- | --- |
| `GET /` | The session's events, each with its `figures` |
| `POST /`, `PUT /:id`, `DELETE /:id` | Add, change, take off |
| `GET /:id` | One event |
| `GET /:id/students?classId&show&q` | Its children |
| `POST /:id/students/:studentId/payments` | Take money |
| `POST /:id/students/:studentId/choice` `{ joining: true\|false\|null }` | Yes, no, or not asked |
| `GET /:id/receipts` | The event's receipts |
| `POST /:id/receipts/:receiptId/cancel` | Cancel a receipt |

The receipt PDF is the paper kind `event-receipt` (`/accounts/papers/event-receipt/:id`).

## Screens

- **Website:**
  - Menu: Finance & transport > **Events & functions** (`/events`, `/events/:id`).
  - Cards on the list.
  - On an event: the Children tab (Yes/No, Take money) and the Receipts tab (Receipt, Cancel).
- **Phone app (2026-12-07):**
  - More > Money and transport > **Events** (`features/events`).
  - The list; one event with Children (search, chips, class, Yes/No, Take ₹X) and Receipts (tap = PDF).
  - Take money ends with Open PDF / WhatsApp.
  - Add / Change event and Take off.
  - Cancelling a receipt is on the website only.

Not built: the parents' app (paying and seeing an event), and a form before paying.
