# Testing: how every feature gets checked

We do not write new tests. We test: run the tests that already exist and try to break the feature by hand, like a real user. The goal is a feature
that is professional and hard to break. No results are saved in this file; they and the suggestions go in the chat.

## The steps, in order

1. **Look at what already exists.** Find a similar module and follow its pattern for routes, guards and screens.
2. **Think through the cases** (below) while building, so the feature handles each one. Nothing is written down: no test cases, no case lists.
3. **Check the wiring.** The route is connected and has the right guard (login, role, permission); one school never sees another's data
   (`tenantScope`); the frontend calls the right route. For a new route, error code or field run `npm run test:contracts -- -u`, read the diff
   and commit it with the change.
4. **Run the related existing tests** of the module, `npm run test:contracts`, and `npm run typecheck` (backend and frontend).
5. **Try to break it** (below), on the running app or with a quick throwaway request; nothing from this is saved as a test file.
6. **Use it in the real app.** For a screen, click through: the normal path, the empty and error states, a small screen. Phone app work is batched
   for later, when the owner asks.
7. **Review your own diff** with `/code-review`.
8. **Give suggestions** in the chat (below).

## Which cases to think about

- **The normal path:** create, change, delete and restore all do what they should.
- **Bad input:** empty, only spaces, very long, wrong type, negative, zero, huge numbers, Hindi text, emoji, special characters, the same record
  twice. The server decides, not the frontend: same rule and same message on both sides.
- **Who is allowed:** each role (admin, principal, teacher, accountant, receptionist, parent), no login, and an admin of another school (404 and no
  data; check the record exists before validating the body).
- **Awkward situations:** a button pressed twice, two people at once, use after delete, an old academic year, inactive or departed people, an empty
  list, one item, thousands.
- **Money:** exact to the paisa, rounding, part payments, cancellations; the total equals the sum of the parts.
- **Dates:** holidays, Sundays, year boundaries, midnight in IST, future and very old days.
- **Failing halfway:** no half-written data (no transactions here: check everything first, then write, undo on failure, unique indexes settle races).
- **Attacks:** huge or deeply nested bodies, `$` operators, script text, wrong or oversized files, someone else's ids, tampered tokens, floods.
- **Old data and old apps:** a new rule must not break existing records; an API change must not break phone apps already installed.
- **The screen:** loading, error, empty, refresh, Back, small phone, slow internet, double click, closing a popup halfway.
- **Everywhere it shows:** web, phone app and parent app; changes appear without a refresh (live data tags); notifications reach the right people.

## Break it like a real user

- Press Save five times quickly; open the same thing in two tabs; two people edit one record at once.
- Fill half a form, refresh, press Back, come back.
- Log in with the wrong role and open a URL directly; try another school's id.
- Paste anything: very long text, a messy Excel file, `0`, `-1`, `99999999`.
- Lose the internet halfway, or slow the request.
- Use data that existed before the new rule.

## Load

For a new or heavy route (lists, reports, uploads, imports, payments, attendance) try many users at once on the test database (`school_erp_test`, never
live), for example with `npx autocannon` on a local server. Look for: no 5xx, no duplicates (one payment must never make two receipts), correct
totals, and with 50 users a list within 1 second and a save within 2 (starting limits, the owner can change them).

## Suggestions

At the end of every feature, tell the owner in the chat, in three short parts: **Important** (what is still weak), **Nice to have**, and **Not done 
and why**. Three to five points.

## Full run

Only when the owner writes **SAB TEST CHALAO**: the full frontend (`npm test`, `typecheck`, `lint`, `build`) and backend (`npm test`, `typecheck`)
checks, reported in the chat. A test that fails is re-run on its own first; a failure caused only by load does not count. MongoDB must run on port
27017, one backend run at a time.
