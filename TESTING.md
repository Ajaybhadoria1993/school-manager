# Testing: how every feature gets built

The goal is simple: every feature should be professional and hard to break, even for someone who is trying to break it.

This file is a method, not a log. No results are saved here. Results and suggestions go in the chat.

## The steps, in order

1. **Look at what already exists.** Find a similar module and see how it handles routes, guards, tests and screens. Follow the same pattern. Use a new one only when there is a good reason.
2. **List the cases.** Before writing code, list every case this feature has (see "Which cases to cover").
3. **Write the failing test first.** Write a test for each case and watch it fail. Then write the code until it passes.
4. **Check the wiring.**
   - The route is connected and has the right guard (login, role, permission).
   - One school never sees another school's data (`tenantScope`, plus an `<module>.isolation.test.ts`).
   - The frontend calls the right route.
   - If you added a route, error code or field, run `npm run test:contracts -- -u`, read the diff, and commit it with the change.
5. **Try to break it.** Behave like a real user, not a careful one (see "Break it like a real user"). When something breaks, write a test for it, then fix it.
6. **Load test it** (see "Load test").
7. **Check that nothing else broke.** Run the module's other tests, `npm run test:contracts`, and `npm run typecheck` for both backend and frontend. Also run the tests of any module it touches.
8. **Use it in the real app.** For anything with a screen, run it and click through: the normal path, the empty state, the error state, and a small screen. Phone app work is batched for later, when the owner asks.
9. **Review your own diff** with `/code-review`: bugs, missed cases, duplicated code.
10. **Give suggestions** in the chat (see "Suggestions").

A feature is done only when its cases pass, it survives the break-it round, and nothing else broke.

## Which cases to cover

Pick what applies to the feature.

- **The normal path.** Create, change, delete and restore all do what they should.
- **Bad input.** Empty, only spaces, very long, wrong type, negative, zero, huge numbers, Hindi text, emoji, special characters, the same record twice. The server is the real gatekeeper: never trust the frontend's checks, and give the same rule and the same message on both sides.
- **Who is allowed.** Test each role separately (admin, principal, teacher, accountant, receptionist, parent), plus no login at all, plus an admin from a different school. That last one must get a 404 and no data. Check the record exists (404) before validating the body (400).
- **Awkward situations.** Pressing a button twice, two people at once, using something after it was deleted, an old academic year (everything links to an academic year), inactive or departed students and staff, an empty list, a single item, thousands of items.
- **Money.** Exact to the paisa, amounts like 19.99, rounding, part payments, cancellations, discounts. The total must always equal the sum of the parts.
- **Dates.** Holidays, Sundays, year boundaries, midnight in IST, future days, very old days.
- **Failing halfway.** If a request fails in the middle, no half-written data may remain. We have no transactions, so check everything first, then write, undo on failure, and let unique indexes settle races.
- **Attacks.** Very large or deeply nested bodies, `$` operators, script text, wrong or oversized files, someone else's ids, tampered tokens, floods of requests (rate limits).
- **Old data and old apps.** A new rule must not break existing records (use a migration or a default). If the API changes, phone apps already installed with the old version must keep working.
- **The screen.** Loading, error, empty state, refresh, the Back button, a small phone, slow internet, double clicks, closing a popup halfway.
- **Everywhere it shows.** Web, phone app and parent app. Changes should appear without a refresh (live data tags), and notifications should reach the right people.

## Break it like a real user

Do what real users do, not what the designer imagined.

- Click Save five times quickly. Open the same thing in two tabs. Have two people edit one record at the same time.
- Fill in half a form, then refresh, press Back, and return.
- Log in with the wrong role and open a URL directly. Try another school's id.
- Paste anything: a very long text, a messy Excel file, `0`, `-1`, `99999999`.
- Lose the internet halfway, or make the request slow.
- Use data that existed before the new rule.

On the backend use `supertest` and the helpers in `src/test/` (`createSchool`, `addColleague`, `parentOf`). On the frontend use component tests.

## Load test

Test it the way a real school would use it.

- **When:** a new or heavy route (lists, reports, uploads, imports, payments, attendance, notifications), and anything everyone uses every day.
- **How:** many users on the same flow at once (log in, list, save). Twenty to fifty people changing the same record together, to expose races. Large data: 5,000 students, 100 classes, a full year of attendance.
- **Where:** only the test database (`school_erp_test`). Never the live database. There is no load tool installed yet, so use a `Promise.all` test, or run `npx autocannon` against a local server.
- **What counts as passing** (starting limits, the owner can change them):
  - No 5xx errors.
  - No duplicates (for example, one payment must never produce two receipts).
  - Counts and totals are correct.
  - With 50 users at once, a list returns within 1 second and a save within 2 seconds.
  - Memory does not keep growing.

## Make the tests themselves trustworthy

- A test must really catch a broken feature. Once, break the code on purpose and confirm the test fails. If it does not, the test is useless.
- Do not stop at "got a 200". Check the shape of the response and what was actually written to the database.
- Use the real route and the real test database, not heavy mocking. Use fixed dates (`src/test/schoolDay.ts`) instead of sleeping.
- If an old test fails, do not edit it just to turn it green. First work out whether the rule really changed or you made a mistake. Changing a rule is the owner's decision.

## What "professional" means here

- Error messages are clear, written for people and not for programmers, and the frontend and server use the same words.
- Every screen has a loading state, an empty state and an error state, and works on a small screen.
- Names, folders and structure match the existing modules, and each piece of logic lives in one place.
- A new rule, route or field gets a note in `docs/`, and in `README.md` or `CLAUDE.md` where it matters.
- Important actions (money, deleting, changing roles) leave a record or send a notification, as the other modules do.

## Checklist

- [ ] Tests for every case, written red first, then green
- [ ] Wiring checked: route, guard, school isolation, contracts
- [ ] Tried to break it; every break has a test
- [ ] Load test passes
- [ ] The module's other tests, contracts and typecheck are clean
- [ ] Used it in the real app (web)
- [ ] Reviewed my own diff
- [ ] Gave suggestions

## Suggestions

At the end of every feature, tell the owner in the chat, in three short parts:

- **Important:** what is still weak or not covered.
- **Nice to have:** what could be added later.
- **Not done, and why:** for example, phone app work is batched for later, or no load tool is installed.

Keep it to three to five points.

## Full run

Only when the owner writes **SAB TEST CHALAO**: run the full frontend (`npm test`, `typecheck`, `lint`, `build`) and backend (`npm test`, `typecheck`) checks. Report the result in the chat.

- A test that fails is re-run on its own first. A failure caused only by load does not count.
- MongoDB must be running on port 27017, and only one backend run at a time.

Things that must be checked by eye on a phone or in a browser are listed in [docs/testing-details.md](docs/testing-details.md).
