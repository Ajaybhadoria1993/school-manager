# EduShiksha web app: React version

The same app as [`../frontend`](../frontend) (Next.js), rebuilt as a **React + TypeScript + Vite** single-page app with
**Redux Toolkit / RTK Query**, laid out like the Infinity Medisetu web app. Same screens, same look, same behaviour, the
same backend (`../backend`, unchanged). The Next.js app is untouched and keeps working.

| Layer | Choice |
| :-- | :-- |
| UI | React 19, TypeScript, Tailwind CSS v4, HeroUI v3 (the dropdowns and the review page), lucide icons |
| Build | Vite 7 |
| Routing | React Router 7 (data router, every page is its own lazy chunk) |
| State and API | Redux Toolkit, RTK Query (one API slice per backend feature) |
| Fonts | Plus Jakarta Sans and Merriweather, bundled with `@fontsource` (nothing loads from Google) |

## Run it

```bash
# backend and MongoDB as described in ../README.md (the API on http://localhost:5000)
cd FrontEnd-React
npm install
npm run dev          # http://localhost:5173
```

In development the Vite server forwards `/api` to `http://localhost:5000`, so the browser only ever talks to
`localhost:5173` (no CORS to configure). Use `VITE_DEV_API_TARGET=http://localhost:5001 npm run dev` if the backend runs
elsewhere.

**Links in emails:** the backend builds them from `CLIENT_URL` in `backend/.env` (its first entry): sign-up confirmation,
invitations, password reset and sign-in links. In development it is `CLIENT_URL=http://localhost:5173` (the default too), so they
open this app. The backend reads `.env` when it starts: restart it after changing it.

| Command | What it does |
| :-- | :-- |
| `npm run dev` | dev server with hot reload |
| `npm run build` | type-check (`tsc -b`) and build to `dist/` |
| `npm run preview` | serve the production build (also proxies `/api`) |
| `npm run typecheck` / `npm run lint` | checks |
| `npm test` / `npm run test:watch` | the tests (Vitest, once / while editing) |

### Tests

Vitest with jsdom and Testing Library (`vitest.config.ts`, `src/test/setup.ts`); a test sits in a `__tests__` folder next to what it
tests. No server and no database: the backend's own tests (`backend/`, `npm test`) cover the API against a real MongoDB.

- **Unit** (`src/utils/__tests__`): the pure helpers, where the rules live. `studentImport.test.ts` reads values as people write them
  (days, genders, mobiles, states, blood groups...), matches classes ("V", "5th Std", "5-A", "KG 1"), recognises columns (the school's
  export headings and own fields first), adds the columns a file lacks, prepares a row (every problem in its own cell, the school's own
  fields by kind, the needs that never stop a row), finds repeats in a file, names the server's problems by column, and makes the CSV.
  `exportLayout.test.ts`: the Export page's list (On / Off in place, Mandatory, ↑ ↓, drag, own fields, headings, the default layout).
- **Component** (`components/students/import/__tests__`): `PreviewGrid` fed by the real `prepareRow` (red boxes and their message,
  Status labels that move the focus, Enter / Escape, suggestions, the heading's dropdown, the "+"), and the panels (the "+" panel, the
  same-change offer, the tabs). `components/students/export/__tests__`: the fields list (collapsible or not, what Mandatory says for a
  field that is off, the note under the name fields). `components/students/form/__tests__`: the parents card (one father and one mother, the relations greyed out, the one added next).
- **Page** (`pages/school/__tests__`): whole pages with the real store and router, every request answered by a pretend API (`src/test/fakeApi.ts`,
  `fetch` stubbed; the school's fixtures are in `src/test/fixtures.ts`). `StudentImport`: a file opened as just the table, fixes in
  place, Need a fix, a new field made from the "+" (one PUT) and sent with the rows, a change made while uploading kept. `Students`: the
  empty page (the card offers only Add your first student and Check your classes and sections; the header is the same four buttons as with students, Export included). `ManageFields`: the page (list open, only the
  settings read, Save sends only what changed, Back goes where the person came from and asks before throwing changes away, a refused
  save, the default). `StudentAdmit`: Manage fields from the form (it asks before clearing what was typed; the form follows what was
  saved). `StudentExport`: Save, Export, headings, the default. `VITE_API_BASE_URL` is a whole address in tests.

The browser journeys (real Chrome against a throwaway backend, `docs/students.md` > Tests) are run by hand and are not in the repository.

### Environment

Only one variable (see `.env.example`): `VITE_API_BASE_URL`, default `/api/v1`. For a production build, set the full API
address, for example `https://api.example.com/api/v1`, and serve `dist/` with the usual single-page fallback (every unknown
path returns `index.html`).

**Feature guides:** [Classes & Sections](#manage-school-classes--sections) and [Students](#manage-school-students) (how the pages and
their API work, at the end of this file).

## Signing in, and what happens when the token expires

The access token lives 15 minutes, the refresh token 30 days, both in cookies (`utils/auth.ts`, the same cookie names as the
Next.js app). The rules live in one place, `src/redux/api/baseQueryWithReauth.ts`, which every API slice is built on:

1. A request that comes back **401** triggers **one** refresh (`POST /auth/refresh`), then the **same request is sent again**
   with the new token. The person sees nothing: the page, the form or the invite they were sending just carries on.
2. Requests that fail at the same moment (a page load fires several) **share that one refresh**; requests started while it
   runs wait for it and go out with the new token. The refresh token rotates, so two refreshes at once would sign someone out.
3. **Two tabs** take turns (a Web Lock), and the second adopts the token the first just got instead of refreshing again.
4. If the **refresh token is refused** (revoked, expired), the session ends: cookies are cleared, every cached response is
   dropped, and the person lands on `/login?reason=expired` with a note.
5. If the server is **unreachable** during a refresh, the session is kept, the request shows its error, and the next try
   (for example "Try again", or coming back online) refreshes and recovers.
6. A disabled account or a suspended school (`ACCOUNT_DISABLED`, `TENANT_INACTIVE`) ends the session with its own message.
   Signing out in one tab signs out the others.

## Layout of `src/`

```
main.tsx, index.css          entry, Tailwind + HeroUI + design tokens (the one block of colours)
routes/                      AppRoutes (the route table), RootLayout, SuperAdminRoute (guard)
Layouts/                     MainLayout (signed-in shell), OnboardingLayout (setup frame)
pages/                       auth/, onboarding/, dashboard/, school/, modules/, superAdmin/, NotFound
components/                  ui/ (Button, Input, Select, Modal...), auth/, brand/, layout/, dashboard/,
                             onboarding/, review/, tenants/, classes/, shared/
redux/
  store.ts, hooks.ts
  slices/authSlice.ts        who is signed in (user, school, loading, why a session ended)
  api/                       baseQueryWithReauth.ts, authApi.ts, tenantApi.ts, onboardingApi.ts, academicsApi.ts, studentsApi.ts, apiRoot.ts
  middlewares/               logoutMiddleware (forget cached data when a session ends)
hooks/                       useAuth, useAuthSession, usePending, useSchoolProfile, useSidebarCollapsed, useMotion...
types/                       api, auth, tenant, onboarding, academics, students (one barrel: types/index.ts)
constants/                   schoolOptions, modules, tones, academics, students
utils/                       auth (cookies), apiErrors, helpers, status, validators, review, postLoginPath
```

Imports are relative (no `@/` alias), types live in `src/types/`, and a new API slice must be added to
`redux/api/apiRoot.ts`: the store builds its reducers and middleware from that list.

## Text: one font, one set of sizes (Medisetu's)

The whole app is set in **Outfit** (`@fontsource/outfit`, weights 400 to 700, loaded in `index.css`). Text sizes are not
written per page: use the classes from the `@layer utilities` block at the end of `index.css`.

| Class | Where | Size / weight |
|---|---|---|
| `text-app-title` | top bar title | 18px / 600 |
| `text-page-heading` | the page's one `h1` | 18px up to 26px / 600 |
| `text-section-heading` | card titles | 15px up to 16px / 600 |
| `text-metric-headline` | the big figure of a chart card | large / 700 |
| `text-stat-value` | the number on a stat tile | 17px up to 22px / 700 |
| `text-body-label` | labels, stat captions | 12px up to 13.5px / 500 |
| `text-caption-subtle` | hints under a figure, small notes | 11px up to 12px |
| `text-action-link` | links such as "View" | 12px up to 13.5px / 500 |

Table headings are sentence case, 13.5px, semibold (never upper case). Cards have a flat hairline shadow (`--elev-card`).
Only the typography and the plainness changed: the colours (blue brand, navy sidebar) are the same as before.

## What differs from the Next.js app

Nothing you can see. Under the hood:

- No server: the home address (it leads to /login; there is no landing page) and the `Referrer-Policy: no-referrer` header on
  `/reset-password` and `/accept-invite` are done in the browser (`getToken()` check, `hooks/useNoReferrer.ts`).
- `next/image` became `<img>` (the photos are served as they are, not resized per screen).
- `next/font` became `@fontsource` packages.
- Data comes through RTK Query instead of a hand-written `fetch` wrapper. Lists and dashboards are asked again on every
  visit, and an invite or a decision marks the lists as stale (tags), so the sidebar badge and the dashboards update on their own.
- `PendingProvider` (the sidebar's "waiting for approval" number) is now the hook `usePending()`.

---

# Manage school: Classes & Sections

The **Classes** page (`/school-class`) is the single sidebar entry for the school's classes. It shows class cards and student counts, and it
is where the principal or school admin builds the layout of the school: each department has **Manage <department>** (its own screen,
`/school/classes/departments/:departmentId`, where classes are added too), the header has **Create department**, the inactive ones wait at the bottom, and a
school with no classes sees the quick setup there. (Since 2026-11-29 there is no separate Classes & Sections page: its old address
`/school/classes` goes to `/school-class`, and its Guide card, seats tile and "Use quick setup" link are gone.) Students, attendance,
timetable and fees all point at these sections.

Who can use it: **school admin** and **principal** (they can read and change). Teachers and accountants can read the
data through the API (they will need it for attendance and marks) but have no page for it yet. The platform owner
(super admin) has no school, so the API refuses it.

## The three levels

```
Department   a heading that groups classes          Primary          (optional)
  Class      one year of study                      Class 5
    Section  a group of students who sit together   Class 5 - A, Class 5 - B
```

- A **department** is only a label. **A department and a class are never deleted** (a class holds students and their history): the school makes
  them **inactive**, and active again. An inactive one leaves every picker and list (admission, timetable, promotion, fees, the dashboard) and
  waits in the **Inactive** list at the bottom of the Classes page, with who made it inactive and when, and a Make active button.
  Their names stay taken ("Class 5" cannot be made again while an inactive Class 5 exists; the message says to make it active instead).
- A **class** has a name, a place in the teaching order and its **seats**: how many students the whole class can take, **with or without
  sections**. The seats are decided when the class is made (the *Add class* dialog and the department screen's *Add class* box ask for
  them; the server refuses a new class without them, `400` with `details: [{ path: "capacity" }]`) and can be changed later from the class's
  screen. **A class with sections has as many seats as they do together** (2026-11-30): its screen has no seats box, and the server sets
  its number after a section is added, changed, deleted or the class is divided (`seatsFollowSections`; when a section has no seats of its own
  the class only grows). A new section is never refused for want of seats, only past 2000 in all (`CLASS_SEATS_TOO_MANY`); the API still refuses
  to lower a class below its sections (`CLASS_SEATS_BELOW_SECTIONS`). A class made
  in bulk (quick setup, the classes made when a school is approved) or before seats existed has **no seats yet**: it says *Seats not
  set* and is held to nothing until the school enters them. Class names are unique in a school ("class 5" and "Class  5" are the same name).
- A **section** has a name (A, B, or a stream like *Science*; its first letter is always a capital), **seats** (the most students it should hold)
  and a **room**. Seats and room are **required by default**; the school can make them optional with the switch above the sections (see
  *Seats and room required* below). Section names are unique inside a class.
- A class is **not tied to a school year**: Class 5 exists every year. Its **sections are**: they belong to the school's
  current academic year (the *Sections* tile and a class's *Sections* heading name it), so next year's Class 5 can have its own
  sections while last year's stay as they were. See `docs/academic-years.md`.

## What you can do on the page

| You want to | Do this | What happens |
| :-- | :-- | :-- |
| Create every class at once | Empty page: pick the first and last class and the number of sections, press **Create N classes** | A preview shows exactly what will be made. Classes you already have are left alone, so it is safe to run again. The range is filled in from what the school told us when it registered. |
| Add one class | **Add class** (header) | Everything is picked with one click on chips: the usual classes of a school in India (Pre-Nursery, Nursery, LKG, UKG, Class 1 to 12; the ones the school already has are left out) or **Other...**, which opens a box for a name of your own; then the department (it follows the class you pick, until you pick one yourself) and how many sections to start with (None, or 1 to 10), with what they will be called written right under it ("Class 5 will have 3 sections: A, B, C."). When the school already has every usual class, the box for a name of your own is open at once. See *Adding a class* below. |
| Group classes in a department | **Create department** in the header | One dialog: pick the department with one click on a chip (Pre-Primary, Primary, Middle, Secondary, Senior Secondary, Kindergarten, the NEP stages...; the ones the school already has say *In school*) or choose **Other...** and type a name of your own, then tick the classes that go in it. Picking a usual name ticks its usual classes (Primary: Class 1 to 5, Pre-Primary: Nursery to UKG); a name of your own ticks every loose class, and the ticks can be changed. A department the school already has is reused, so the same dialog also moves classes into it. See *Adding a department* below. |
| Rename a department | **Manage** on its heading, then the small **pencil** beside its name | A small window: pick a usual name from the dropdown (the ones no department uses yet) or choose **Other...** and type your own. Picking renames it at once; a name another department already has is refused with a message and the box stays open. It is only a heading, so nothing else changes. |
| Make a department inactive | **Manage** on its heading, then the small **pencil** beside its name, then **Make inactive** in the window | Asks first. Only when none of its classes is active (the window says how many are, and the button is off): the order is the student, the class, the department. Nothing is deleted; it comes back from the Inactive list. |
| Change a department's classes, or any class or section in it | **Manage <department>** on the department's heading | Opens the department's own screen: everything below is done there, see *One department's own screen*. |
| Put the classes that are in no department somewhere | **Manage other classes** on that heading (a department dropdown on each class), or **Create department** and tick several at once | |

A school with no departments at all has **Add class** in the header. Every form has its hint written under the field.

## One department's own screen (the workspace)

On the Classes page a class card opens that class; each department's heading has **Manage <department>** and **View students** (they wrap on a phone). Renaming or deleting a department is done inside Manage (the small pencil beside its name). Manage
opens `/school/classes/departments/:departmentId`, the one place where the classes in a department and their sections are changed. The
"Other classes" heading has Manage too: its address ends in `none` instead of an id and it lists the classes that are in no
department. The page is a **list with a detail**, like a patient list with the patient's tests: pick a class on the left and it
opens on the right. **Nothing is sent to the server while you type**: the class has **one Save** (in its header, dimmed until something is
changed) that saves the class name and every changed section together, and a chip or a bin acts when you press it.

```
+--------------------------------------------------------------------------------------------------------------+
| Primary (pencil)                                                                [ < Pre-Primary ] [ Middle > ] |
| 5 classes . 3 sections . 300 seats        (a plain header, as on Students)                                   |
| ( <- ) Classes > Primary                                                                                     |
+--------------------------------------------------------------------------------------------------------------+
| [ search class name ............................................. ]  [ Sort: Order v ]  [ ^ Lowest first ]  |
+--------------------------------------------------------------------------------------------------------------+
+-- 5 classes            [+ Add class] --+   +-- the class you picked -----------------------------------------+
|| 1 Class 1    3 sections . 120 seats   |   | [1] CLASS NAME [ Class 1 ]  SEATS [ 120 ]      [ Save ] | Delete |
|   2 Class 2    No sections . 60 seats  |   | 80 of 120 seats are in sections, 40 free.                         |
|   3 Class 3    No sections . Seats not set | Sections  3 sections                            [ + Section D ] |
|                                        |   | +-- [A] Section [ A ]   bin --+  +-- [B] Section [ B ]   bin --+ |
|                                        |   | | Seats [ 40 ]  Room [ 101 ]   |  | Seats [ 40 ]  Room [ 102 ]  | |
| (no paging for a short list)           |   | | Unsaved changes    [ Save ]  |  |                [ Save ]     | |
+----------------------------------------+   | +------------------------------+  +-----------------------------+ |
                                             +-----------------------------------------------------------------+
```

This screen is for **changing what exists**. A new department is made on the list page (**Create department**), and a new class
with **Add class** there or with the small **Add class** button above this list (it adds to this department). You arrive here by
choosing a department, so there is no department to pick and no seats filter: the bar holds only the search and the sort, in one
slim row with no card and no titles above the boxes. The sort button says what its direction means for the sort picked (*Lowest
first* for the order, *A to Z* for the name, *Fewest seats first* for the seats). The paging controls (*Showing 1 to 10 of 16*, rows
per page, the arrows) appear only when there is more than one page, or when a page size other than 10 was picked.

- **The header** (`components/classes/department/DepartmentHeader.tsx`) is plain, like the Students page and the list page (no
  banner): the department's name with the small pencil, one line that counts what is in it (classes, sections, and seats once any
  class has them: the classes' own seats added up), the round Back arrow with the trail *Classes > Primary* under it, and the
  departments before and after it at the right. "Other classes" has no pencil. The line is counted from the same `getStructure` data,
  so it follows every change at once.
- **Going back** (`components/ui/PageBackNav.tsx`) is one pattern in the whole app, as on a new-patient page: under the page title, a
  round arrow and where the page sits (`Students > Add student`). `<PageBackNav crumbs={[{ label: "Students", to: "/school/students" }, { label: "Add student" }]} />`:
  the arrow goes to the crumb before the last (or `onBack`, or one step back in history); every crumb but the last is a way back; a
  crumb may be an in-page step (`onClick`). `onDark` is for a deep-blue banner (a department's workspace).
- **The marks** (`departmentIcon()` in `utils/academics.ts`): Pre-Primary, Kindergarten and Pre-School a baby, **Primary a school bag**
  (it was a pencil, which looked like an edit button beside the name), Middle an open book, Secondary a flask, Senior Secondary a cap,
  any other name the plain layers icon. The same mark is used on the list page, in the dialogs' chips and in this heading.

- **The class list is asked of the server** (`GET /academics/classes`, below): the name search, the sort, the page and the page size are
  query parameters, together with the department this screen is about; nothing is filtered in the browser. The search, the page and
  the open class are kept in the address (`?q=&sort=&dir=&page=&limit=&class=`), so a reload, a link and the back button keep them
  (`hooks/useClassFilters.ts`). The search box waits 300 ms after the last key, so typing "class 5" is one request, not eight; while
  you type in it it shows your text, otherwise what the address says. (The endpoint can also filter by department and by seats, for
  the screens that will need it; this screen does not offer them.)
- **The class on the right** is read by its id (`GET /academics/classes/:id`), so it stays right whatever the list shows: it can
  be renamed, and it stays open after it leaves this list (a class put in a department from the Other classes screen is pinned open
  in the address). The first class of the list opens by itself.
- **One Save for the whole class, never by leaving a box.** At the right of the header, level with the name box, are **Save** and, set
  apart by a thin line, **Delete**. Save is dimmed while nothing differs from what is saved. Typing only edits the screen
  (`hooks/useClassDraft.ts` keeps what was typed): there is no "unsaved changes" message; the Save button turns on, and a
  card with something typed in it is outlined in amber and says *Not saved yet*. Save, or Enter in any box, sends the class name (if
  it changed, together with the class's seats, in **one** request) and then one request for each changed section, one after another, each with **only its changed boxes** (`PATCH` takes
  partial bodies, so saving the seats can never put back an old room saved a moment earlier); then the line says *Saved*. A wrong value
  (no name, empty seats for the class, seats that are not 1 to 2000 for a class or 1 to 200 for a section, sections that would hold more than the class has) is shown under its box before anything is sent.
  When the class's seats are lowered its sections are saved first, otherwise the class first, so the server never sees the sections hold more than the class has. If the server refuses one change (a name already
  used), the others are still saved, the line says *One change could not be saved*, and the refused card keeps its text and its message
  so it can be fixed and saved again. Escape in a card puts that card's saved values back (in the name box, the saved name). A box shows what was just saved until the server's answer arrives, so it never flashes back to the old value,
  and an answer arriving while something is being typed never overwrites it (only the boxes that were typed in are kept).
- **A section is a card** (`department/SectionCard.tsx`, which only shows and edits what the draft holds): a badge with its letter, boxes
  for **Section**, **Seats** (with a **?** that explains them) and **Room**, each with its small title always visible, and a bin at its
  top right. The cards have no Save of their own. Cards sit two across when there is room beside the list and one under the other when
  there is not (a container query, so it follows the width of the panel, not of the screen).
- **Seats and room required** is a switch beside the *Section A* button, on by default (`components/ui/Switch.tsx`; the **?** next to it explains
  it). **It is the school's setting, kept on the server** (`Tenant.settings.sectionDetailsRequired`, `GET` and `PUT /academics/settings`),
  and **the server enforces it**, not the browser: creating a section without both, or changing a section so that it ends up without
  one, is answered `400 SECTION_DETAILS_REQUIRED` with `details: [{ path: "capacity", message: "Enter the seats" }, { path: "room", ... }]`,
  whoever sends it (`SectionService`). The screens check the same rule first, with the same words, so the person gets the message
  before anything is sent: the *Add section* dialog and the one Save (a changed section must end up with seats and room). While it is on
  the titles carry a red star; when it is off they say *(optional)* and empty boxes are fine. Flipping the switch acts at once (it is not
  part of Save), changes no data, and a toast says what it is now. Sections that have neither (made together with their class by *Add
  class* or quick setup, or before the rule) are not blocked while they are left alone, but they say *Add the seats and the room* and
  cannot be changed (not even renamed) until they have both.
- **Make inactive** is in the header, beside Save (a class has no Delete): it asks first and says nothing is deleted. The server refuses it while
  students are still in the class (the window shows its sentence: "Class 1 has 12 students. Move them to another class, or make them inactive,
  first."). An inactive class opened by a link is shown read-only (`department/InactiveClassView.tsx`): who made it inactive and when, its
  sections as they were, and Make active. A section still has its bin (`RemoveSectionDialog`): a section with students is never just deleted. The window says how many it has and
  moves them to another section of the class (the only other one is chosen already) in the same request, then deletes it:
  `DELETE /academics/sections/:id?moveTo=<sectionId>` (`students/services/sectionMove.ts`: free roll numbers are kept, taken ones numbered
  after the highest, the target's seats grow to hold everyone, each move is in the student's history; 200 at most in a section).
  **Fewer seats than students** (Save): with another section, `MoveStudentsDialog` lists the section's students
  (`GET /academics/sections/:id/students`), the last roll numbers ticked, and saves with `PATCH /academics/sections/:id`
  `{ capacity, move: { to, studentIds } }` in one request; with only one section (or none) the refusal is only shown.
- **A class's department is not asked for here.** You came in through a department, so the class is already in it and nothing about
  departments is shown on the right. Only a class that is in no department (the **Other classes** screen) shows a row of the school's
  departments as chips, each in its colour, under the name: one click puts the class in it (the chip shows as picked straight away) and a
  toast says so; the class then leaves that list but stays open on the right. A department is never made here: that is **Create department**
  on the list page.
- **Renaming or deleting the department** (`department/DepartmentSettings.tsx`) has no button of its own on the page, because it is
  rarely needed: a small pencil beside the department's name opens a window with the name as a dropdown (a usual name, or
  **Other...** to type your own; picking renames it at once; a name another department uses is refused with a message and the box
  stays open) and **Make inactive** (asks first; needs all its classes to be inactive). The window is
  `department/RenameDepartmentModal.tsx`. This pencil is the only way to rename or make a department inactive: the list page's heading has
  just Manage.
- **Few notes on this screen, on purpose.** Under the class's name there is one line only when it has something to say: *Seats not set.
  Enter them and press Save.* (a warning), or *42 of 100 seats are in sections, 58 free.* A class with no sections has no such line (the
  box says its seats), and its empty Sections area is a small box: *No sections yet*, one line (*Add sections (A, B, C) only if this class
  is split into groups.*) and the **+ Section A** button in the middle of it (the header's copy of the button shows only once the class
  has sections, so it is never on screen twice). The explanations are in the **?** tips, not on the page.
- **Add a class** (`department/AddClassBar.tsx`): the small **Add class** button above the list opens a box that is already focused and
  already shows its list: the classes **the school already has come first** (each says where it is: "In school . already here",
  "In school . Middle", or "no department: moves here"), then the usual classes it does not have yet ("New class"). **Picking a class
  the school already has moves it here at once** and it keeps its seats. **A class that is new needs its seats first**: when the name in
  the box is not one the school has, a small **Seats** box appears beside it (the cursor goes there when a row was picked); fill it and
  press **Add** (or Enter). Without seats nothing is sent and the box says so; the server refuses it too. It uses
  `POST /academics/departments/:id/classes` (or, on the "Other classes" screen, `POST /classes` with no department).
- **A standard class goes where it belongs in the teaching order**, on the server (`ClassService.placeInTeachingOrder`): adding
  Class 3 to a school that has Class 2 and Class 4 puts it between them, and adding Class 12 puts it right behind Class 11 even
  if the school has classes of its own after that. A numbered class ("Class 13") continues the count; a name of its own
  ("Hobby Club") goes last. The same applies to the header's **Add class**. There is no re-order screen: the order is always the teaching order.
- **Deleting a section, and making a class or a department inactive,** are what ask first. The question keeps its own copy of what it asks
  about, so "this class has students" stays on screen.
- On a phone the list is above and the class below it; picking a class scrolls it into view.
- The screen reads the same `getStructure` query as the list page for the department names, so the two always agree.

## Adding a department (and putting classes in it)

```
"Other classes"  3 classes . 0 sections                                  [ Add department ]
```

The classes that are in no department are listed under **Other classes**, and that heading carries the **Add department**
button (the header's **Create department** opens the same dialog). In the dialog (`AddDepartmentModal.tsx`):

- The **Department** is a row of chips (`components/ui/ChipPicker.tsx`): one click picks it, no list to open and scroll. The
  usual names live in `DEPARTMENT_SUGGESTIONS` (`constants/academics.ts`), with the span of classes each normally holds; a chip
  says *In school* (and has the colour of its heading on the list page) when the school already has that department. The last
  chip, **Other...**, opens a box for a name of your own, so a school is never stuck with the usual names. Whatever is picked or
  typed ends up as the same text, so the form treats both alike.
- A line under the box says what will happen: *"Primary" is new. It is created...* or *You already have "Primary"...*.
- **Classes to put in it** lists every class that is in no department, as tick buttons (Tick all / Clear). The ticks follow the
  name until you change one yourself; after that they are yours. A name with no usual span (your own, or "Junior Wing")
  ticks all of them, because the person came here to put these classes somewhere.
- One request does it all: `POST /academics/departments/assign` with `{ name, classIds }`. The server checks the classes are
  the school's, creates the department unless one with that name exists (the name is compared without regard to case or
  spacing), and moves the classes in, including out of any department they were in. The page redraws from the refreshed
  `getStructure`. The button says what it will do: *Create and add 3 classes*, *Put 1 class in Primary*, or is disabled
  (*Tick a class first*) when the department exists and nothing is ticked.

## Adding a class

The header's **Add class** (`ClassModal.tsx`) is three questions, each answered by one click on a chip (`ChipPicker`, a group of
radio buttons, so the arrow keys and a screen reader work too):

- **Class name**: the usual classes this school does not have yet, then **Other...** (a box for a name of your own; Enter adds the
  class). With every usual class already there, only the box is shown, already open and focused.
- **Department**: the school's departments and **No department**, each in its colour. It follows the class you pick (Nursery picks
  Pre-Primary when the school has it) until you pick a department yourself; from then on it is yours and never changes by itself.
  A department is never created here; that is **Create department**.
- **Sections to start with**: None, or 1 to 10. A line right under the chips says what will be made: *Class 5 will have 3
  sections: A, B, C.*

A name the school already has is refused by the server (*CLASS_EXISTS*) and the message appears under the name, with the dialog
still open.

## How it works, step by step

Take "move Class 5 to Middle" as an example.

```
 you press Manage on the Primary heading
        |
 DepartmentManagePage (pages/school/DepartmentManage.tsx): the list on the left is GET /academics/classes?departmentId=...&page=1
        |
 you press Class 5 in the list: ?class=<id> goes into the address and ClassDetail reads GET /academics/classes/:id
        |
 you open the Department dropdown of the class on the right and pick "Middle"        (components/classes/department/ClassDetail.tsx)
        |
 useUpdateClassMutation  ->  PATCH /api/v1/academics/classes/:id  { departmentId }      (redux/api/academicsApi.ts)
        |                              |
        |                       the server checks who you are, validates the body (Zod), and saves it
        |                       only inside YOUR school (backend/src/main/academics)
        |
 the mutation "invalidates" the Structure tag  ->  RTK Query asks again for the list, the class and the structure
        |
 the list redraws without Class 5, the class on the right shows Middle, a toast says "Class 5 moved to Middle"
```

The key idea: **the whole layout of a school is one small piece of data** (a few dozen rows), so the page asks for all
of it in one request (`getStructure`) and every change just marks it stale. The screen is always drawn from what the
server says, never from a local guess.

### Where things live

```
pages/school/Classes.tsx            the list page: loads the data, decides which dialog is open, draws the groups
pages/school/DepartmentManage.tsx   a department's workspace: a list of classes and the class picked (/school/classes/departments/:departmentId, or "none")
components/classes/
  DepartmentGroup.tsx               a department band in its colour with its classes below as cards; its one button is Manage ("Other classes" has Add department and Manage)
  ClassCard.tsx                     one class as a coloured card: mark, name, section chips (none for a class without sections). Only shows, no buttons
  ManageLink.tsx                    the "Manage" button of a department heading
  AddDepartmentModal.tsx            pick a department (chips, or Other... to type one) and tick the classes that go in it
  ClassModal.tsx                    the header's Add class: chips for the class, the department and the number of sections
  QuickSetupPanel.tsx               what a school with no classes sees first (navy side panel + the form)
  QuickSetupForm.tsx                "create all my classes" with the live preview (page and dialog use it)
  GuideCard.tsx                     the "how this page works" card
  ConfirmModal.tsx, useSave.ts      "are you sure?"; the "Save" logic every dialog shares
  department/RenameDepartmentModal.tsx the rename window (usual names / Other...) with its Make inactive part; opened from the workspace's
  department/DepartmentSettings.tsx the pencil beside the name on the workspace and the window it opens (rename + Make inactive)
  department/InactiveClassView.tsx   an inactive class, read-only, with Make active
  InactiveList.tsx                  the Inactive list at the bottom of the list page: inactive departments and classes, Make active
  department/ClassFilters.tsx       the slim row across the top: the class-name search (waits 300 ms after typing), the sort and its direction
  department/ClassList.tsx          the page of classes the server sent; with more than a page, "Showing 1 to 10 of 16", the arrows, rows per page
  department/DepartmentHeader.tsx   the plain top of the screen (as on Students): the name, what is in it, the Back trail, the neighbours
  department/ClassDetail.tsx        the picked class: name form, the bin, the sections as cards, the departments row for a class in none
  department/ClassNameField.tsx     the class name box (it edits the draft; the header's Save saves it)
  department/ClassSeatsField.tsx    the class's seats box beside its name (same: it edits the draft)
  department/SectionCard.tsx        one section as a card: name, seats, room and a bin; edits the draft
  department/fieldStyles.ts         the small grey title over a box
  department/OtherSelect.tsx        a dropdown with an "Other..." row that opens a box for a name of your own
  department/AddClassBar.tsx        the "Add a class" box (the school's classes first, then the usual ones, or type your own)
hooks/useClassDraft.ts              what is typed and not saved on a class screen (name + sections), and the one Save that sends it
hooks/useClassFilters.ts            the filters, sort, page and picked class, kept in the address and turned into the server's query
components/ui/PageBackNav.tsx       the app's one way back: a round arrow and the breadcrumb, light or on a dark banner
components/ui/StickyAside.tsx       the column beside a long form: scrolls until it is all in view, then stays put
components/ui/ComboBox.tsx          a dropdown you can search and also type your own answer into (next to Select)
components/ui/ChipPicker.tsx        "pick one" as a row of chips (radio buttons underneath): one click, every choice visible
components/ui/AppModal.tsx          the frame of every dialog (HeroUI Modal)
components/ui/Hint.tsx              InfoTip (the ?), WithTip (tooltip on a button), TipButton (icon button with a label)
components/ui/ComboBox.tsx          a dropdown you can search and also type your own answer into (next to Select)
redux/api/academicsApi.ts           every request of this page (RTK Query): one query and the mutations
types/academics.ts                  the shapes of the data
constants/academics.ts              standard class names and which department each belongs to (mirrors the server)
utils/academics.ts                  small pure helpers: grouping, next section letter, quick-setup preview, plural()
routes/SchoolManagerRoute.tsx       lets only school admin / principal in
```

How a few details work:

- **Dialogs.** The page keeps one value, `dialog`, that says which dialog is open and for what. A dialog is mounted
  only while it is open, so its form always starts fresh. Each dialog calls its own mutation through `useSave`, which
  keeps the dialog busy while the request runs, closes it on success, and keeps the server's message on failure.
- **Errors.** `getApiError()` turns a failed request into `{ message, code }`. A name that is already taken
  (`CLASS_EXISTS`, `SECTION_EXISTS`, `DEPARTMENT_EXISTS`) is shown under the name field; anything else is shown in a red
  box in the dialog. The server's messages are written for people, so they are shown as they are.
- **Grouping.** The server sends departments already in display order (by where their first class sits) and classes in
  teaching order. `groupClasses()` only lays them out wing by wing and adds an "Other classes" group when needed.
- **Menu highlight.** `activeNavItem()` in `nav-config.ts` picks the *longest* matching address, so when one menu address is
  the start of another only one item lights up. Classes overview and class setup share the **Classes** entry; Students remains separate.
  The planned modules in `constants/modules.ts` keep their preview pages but are not in the menu.
- **The menu's headings (2026-11-29).** In this order: Main (Dashboard, Calendar), People (Students, Teachers, Staff), Academics
  (Classes, Timetable, Teacher Daily Report, Exam), Attendance & leave (Attendance, Leave & arrangements, Student leave), Finance &
  transport (Fees, Transport), Office (Letters, Documents), School setup (Academic years, Promotion, Permissions), My work (My leave,
  My letters) and Account (Settings). Each entry names its own heading (`group`, a `MenuHeading` in `nav-config.ts`), and the top
  bar's small label is that heading (the school's name for Main and Account). A person sees only the headings that have a page of theirs.
- **Submenu rows open.** Pages with a `submenu` (Timetable, Attendance, Fees, Transport) are drawn as one row with a chevron:
  click it and its pages slide open underneath. A row is open by itself when you arrive on one of its pages (a reload, a link,
  the back button), and after that it stays as you leave it. Closed pages are `invisible` and `inert`, so Tab and screen readers
  skip them. In the icon-only menu the pages are plain icons.
- **The classes come from sign-up.** When the platform approves a school, the backend creates the classes between the lowest
  and the highest class the school gave at sign-up (`StructureService.startFromProfile`), with their departments and **no
  sections**, so this page opens as a ready list. A school that has no classes (older, or all deleted) sees the "Add your
  classes" panel instead, pre-filled with that same range.
- **Sections are optional for a class.** A class does not need sections ("No sections"). In a department's workspace the
  "Section A" button (the next free letter, `nextSectionName()`) opens a dialog (`department/AddSectionModal.tsx`) with the name filled in
  and boxes for the seats and the room (see below); "Sections" shows the boxes of each section's name, seats and room. Students of a class without sections will belong to the
  class itself (see the note in `services/usage.ts`).
- **The guide** is open for a school with no classes and out of the way once there are classes; the Guide button opens it again.
- **Colours and motion.** The page uses the dashboard's look: a plain header like Students, the same `KpiCard` tiles (count-up
  numbers, glow, a line that draws on hover) and the same stagger / float animations, all switched off for people who ask
  for less motion. Each department gets one colour from `TONES` (`constants/tones.ts`: `gradient`, `chip`, `wash` were
  added for this) in the order the departments are listed, by `groupClasses()`, so Primary is the same green on the
  heading, the class marks, the section chips, and the quick-setup preview. The big mark on a class card
  is `classMark()` ("5" for Class 5, "LKG", "PN" for Pre-Nursery).

## The API (`backend/src/main/academics`)

Everything is under `/api/v1/academics` and works on the **signed-in user's own school**: the school id comes from the
login, never from the request, and every query filters by it, so one school can never see or change another's data
(it gets a 404, as if the thing did not exist).

| Method and path | What it does | Who |
| :-- | :-- | :-- |
| `GET /structure` | departments, classes with their sections, totals | school admin, principal, accountant, teacher |
| `GET /classes` | the class list, each with its sections, filtered, sorted and paged by the database (one aggregation): `search` (part of the name), `departmentId` (an id or `none`), `seatsMin` / `seatsMax` (a class's own seats; a class with no seats set is left out when filtering by seats), `sort` (`order`, `name`, `seats`; names in natural order, Class 2 before Class 10), `dir`, `page`, `limit` (1 to 50, default 10). Answers `{ items, page, limit, total, totalPages }` | school admin, principal, accountant, teacher |
| `GET /classes/:id` | one class with its sections | school admin, principal, accountant, teacher |
| `POST /quick-setup` | `{ fromClass, toClass, sectionsPerClass }` (0 to 6; 0 makes the classes only) creates the usual classes, skipping those that exist | admin, principal |
| `POST /departments`, `PATCH /departments/:id` | create, rename (an inactive department is not renamed: 409 `DEPARTMENT_INACTIVE`) | admin, principal |
| `POST /departments/:id/deactivate`, `POST /departments/:id/reactivate` | make it inactive (409 `DEPARTMENT_HAS_CLASSES` while it has an active class) or active again. **There is no DELETE** | admin, principal |
| `POST /departments/assign` | `{ name, classIds }`: put those classes in the department with that name, creating it if the school has none; answers `{ department, created, assigned }` | admin, principal |
| `POST /departments/:id/classes` | `{ classIds, names, capacity, sectionCount }` (`capacity`, the seats of each new class, is asked for when `names` is not empty): move those classes into the department and create the named ones in it (standard classes land in teaching order); answers `{ department, moved, created }` | admin, principal |
| `POST /classes`, `PATCH /classes/:id` | create (with `capacity`, the class's seats, and `sectionCount`), change its name, department or seats (seats can be changed, never cleared, and not below what its sections hold). An inactive class is not changed (409 `CLASS_INACTIVE`), nor are its sections | admin, principal |
| `POST /classes/:id/deactivate`, `POST /classes/:id/reactivate` | make it inactive (409 `CLASS_HAS_STUDENTS` while an active student sits in it, this year or in the year that waits; history does not stop it) or active again (409 `DEPARTMENT_INACTIVE` when its department is inactive). **There is no DELETE**; `GET /classes?status=active|inactive|all` (active by default) | admin, principal |
| `POST /classes/:id/divide` | `{ count, capacity, rooms? }`: a class with no sections is divided into `count` sections and the students sitting in the class are shared out between them by name (see "Seats" below) | admin, principal |
| `POST /classes/:id/sections`, `PATCH /sections/:id`, `DELETE /sections/:id` | add, change (name, seats, room), delete. Seats and room are required unless the school made them optional (400 `SECTION_DETAILS_REQUIRED`, per missing box) | admin, principal |
| `GET /settings`, `PUT /settings` | the school's switches: `{ sectionDetailsRequired }` (also in `GET /structure` as `settings`) | read: everyone at the school; change: admin, principal |

Good to know:

- Names are trimmed, inner spaces collapsed, and compared without regard to case. A section's seats are a whole number from 1 to 200
  (or empty), a class's from 1 to 2000. Limits: 15 departments, 60 classes, 30 sections per class.
- **A class with students cannot be made inactive** (`CLASS_HAS_STUDENTS`) and **a section with students cannot be deleted**
  (`SECTION_HAS_STUDENTS`): the Students module counts them (`backend/src/main/academics/services/usage.ts`), by section and by class (a class
  without sections holds its students itself). Students who left, and the students of past years, are history: they stay with the class and do
  not stop it. The dialog shows the server's sentence. The structure answer (`GET /structure`) holds the active classes and departments in
  `classes` / `departments` (so every picker offers only those) and the inactive ones in `inactiveClasses` / `inactiveDepartments`; looking at a
  past year it holds all of them in `classes`, because that year's students sat in them.
- **Seats.** A class that has no sections is held to its own seats when a student is admitted, moved, brought back or imported: a full one
  answers 409 `CLASS_FULL` (a section: `SECTION_FULL`) with `{ capacity, enrolled, classId, sectionId }`. Add student then asks what to do
  (`components/students/form/SeatsFullDialog.tsx`): **Add seats** (`raiseSeatsTo` on the admission or the move; the server raises the seats only when
  the place really is full, and puts them back if the admission fails) or, for a class with no sections and someone who may manage classes,
  **Make sections** (`POST /classes/:id/divide`, with the students shared out and a preview of how many go where). A bulk upload raises a full
  class's seats and says so. **It is asked in the Academic step** (2026-11-13): picking a full section on the page asks at the pick, and a place a
  link chose (`?class=&section=` from a class's page) is asked when **Next** is pressed on the Academic step (`fullPlaceOf` in `utils/placeSeats.ts`,
  `goNext` in `StudentAdmit.tsx`; the dialog is opened with `next: true`, so once a seat is added or sections are made the form goes on to the next
  step; Cancel stays on the Academic step and Next asks again). A place already answered (`raise` for that place) is not asked again, and
  the server's `SECTION_FULL` / `CLASS_FULL` at Admit stays as the last word (a place that filled up while the form was open).
  **A class with one section has it picked** with the class (`PlacementFields.pickOnlySection`: Add student "always", even a full one, which is then
  asked at Next; a student's page and a transfer "withRoom"), and a link that names only the class (`?class=`) picks it too; a class with several
  sections still asks. **The seats a person added show at once**: the picked section's card and note say "30 of 31 seats", not "Full" (the seats are
  written when the student is admitted). **A full section's window has a second answer for someone who may manage classes: Add a section**
  (name = the next letter, seats = the full section's, room only when the school requires it): `POST /classes/:id/sections` with
  the class's seats grow when the new section does not fit beside the others (refused above 2000, put back if the section cannot be made;
  `raiseClassSeats` is still accepted and no longer needed). The new section is picked for the student and the form
  goes on; the seat counts are read again (`createSection` invalidates `Capacity`). A class with no sections still offers **Make sections** (divide).
- Quick setup uses these departments: Pre-Primary (Pre-Nursery to UKG), Primary (1-5), Middle (6-8), Secondary (9-10),
  Senior Secondary (11-12). The names must match `backend/src/main/academics/constants.ts`.
- Tests: `backend/src/main/academics/__tests__/academics.test.ts` (66 cases: permissions, every rule above, and that one
  school cannot reach another's data). The list page was checked in a real browser (27 steps): the folding menu
  (closed, opened by click, opened by itself on its page, icon-only, phone drawer), quick setup, every dialog, duplicates,
  deleting, the guide and tooltips, and a phone-width layout. The department workspace was checked the same way (14 steps, repeated until it was stable: one bar with only the search and the sort and no department or seats filter, a pencil beside the name instead of a settings button, a class opening on the right and in the address, search sent to the server once after typing stops, sorting by seats, pages and rows per page on twelve extra classes, the search surviving a reload and Clear taking it away, renaming and moving the open class (only existing departments and No department offered), the Add class box opening with its list already showing the school's own classes first, deleting the open class, renaming by a usual name and by Other... in the window, a taken name refused, deleting from that window, the Other classes screen, a phone width with no sideways scrolling).

The redesigned workspace was checked again (the 14 steps above, with the department step now clicking a chip, and 8 more: the heading naming the department with its pills counting classes, sections and seats and following every change; the Other classes screen in navy with no pencil; adding Section A at once, seats and room saving on their own and surviving a reload, a wrong seat count refused; deleting a section; moving a class by chip and the chip showing as picked at once; the delete strip asking first and Cancel keeping the class; a phone width with no sideways scrolling).

The one-Save version of the class screen was checked in real Chrome (9 steps: a single Save in the header, dimmed, with Delete beside it at the right and no Save in any card; typing sending no request, even after leaving the boxes, and the header counting what is unsaved; Escape reverting one card and Discard everything; one click on Save sending the class name and each changed section as separate requests with only what changed, and the boxes not flashing back; Enter saving; a wrong value refused before sending, and a refused name keeping its text while the other changes still saved; the ? not saving; both kinds of bin asking first; a phone width with Save and Delete on screen).

The required seats and room were checked in real Chrome (9 steps: the switch on by default and the server saying so, no unsaved-changes message; the Add section dialog asking for both and sending nothing while they are missing; a section added with them; the server itself refusing a request that skips the form, box by box; a section that cannot be saved with seats or room emptied; sections made with their class marked as incomplete and refused a rename until completed; switching it off, then optional everywhere and remembered after a reload; switching it on again changing no data; a phone width). The backend has its own tests for the rule (`academicSettings.test.ts`).
The requests were counted in real Chrome, action by action (9 steps: opening a department makes its three reads once; the switch is a single PUT; picking another class asks for that class only and a class just seen asks for nothing; typing asks for nothing; one Save with three changes is three writes and one refresh; one section's change and adding a section are one write and one refresh; renaming a department re-reads only the layout; going back to the list page and into the department again asks for nothing; the dashboard asks for the academic year once).

The list page headings were checked the same way (5 steps: a pencil, a bin and Manage on every department heading, none on the class cards, none of the pencil and bin on Other classes; renaming by a usual name and by Other... with a taken name refused; the bin asking first, Cancel keeping the department, Delete moving its classes under Other classes; Manage and the workspace pencil still working; a phone width where the buttons drop under the name and nothing scrolls sideways).

The two dialogs were checked the same way (9 steps: no Re-order button on the page and no route for it on the server; Add class with the usual class as a chip bringing its department and a live line about its sections, the box for a name of your own open at once when every usual class exists, a department you picked not taken back when the name changes, an empty name asked for, a name the school has refused with the dialog kept; Add department with the 15 usual names and Other... as chips marked In school, Primary ticking exactly Class 1 to 5, a name of your own with the classes you tick, a name the school has reused with nothing to tick doing nothing, Enter making an empty department; both dialogs on a phone width with no sideways scrolling).

## Which requests a screen makes (and why no more)

A request is made only when the thing it reads or writes changed or is not known yet. The classes API (`redux/api/academicsApi.ts`) has
three reads with their own tags and each change names exactly what it touches:

| Read | Tag | What it is |
| :-- | :-- | :-- |
| `GET /academics/structure` | `Structure` | the whole layout: the list page, the headings, the counts, the year, the settings |
| `GET /academics/classes` | `ClassList` | one page of a department's class list (rows with section and seat counts) |
| `GET /academics/classes/:id` | `Class` | the class on the right, with its sections |

| You do | Requests |
| :-- | :-- |
| Flip the *Seats and room required* switch | **1**: `PUT /settings`. The cached layout is updated from the answer; nothing is read again |
| Type, or leave a box | none |
| Save (a name and two sections changed) | 3 writes, then **one** refresh of the layout, the list and the class (the writes are sent with `refresh: false`, and `refreshClass()` asks once at the end) |
| Add / delete a section | 1 write, then those three reads |
| Rename a department | 1 write, then the layout only (a row of the list does not carry its department's name) |
| Pick another class | the class only; one seen less than a minute ago and not changed since is shown from what is known |
| Go to the list page and back into a department | none while what is known is younger than a minute |
| Open the list page of a school that has classes | no `GET /onboarding` (it only fills the first-time panel of a school with no classes) |

`refetchOnMountOrArgChange: 60` keeps a screen that comes back from asking again for what it just had; our own changes already refresh
what they touch, and a copy older than a minute is read again. A read that is not on screen is not fetched after a change: RTK Query
drops its cached copy and reads it when it is next needed. `chatter.mjs`-style checks (count the requests each action makes) are the way
to keep this true when a screen changes: a new mutation must list the tags it touches, never "everything".

## Adding the next school page

To add a page of the school to the app:

1. Backend: a feature folder in `backend/src/main/<name>/` (copy the shape of `academics`) and one line in `backend/src/routes/index.ts`.
2. Frontend: an API slice in `redux/api/<name>Api.ts` (add it to `apiRoot.ts`), types in `types/<name>.ts`.
3. A page in `pages/school/`, its components in `components/<name>/`, and its route in `routes/AppRoutes.tsx` (inside the
   `SchoolManagerRoute` block if it is for the people who run the school).
4. A menu entry in `components/layout/nav-config.ts` with the heading it belongs to as its `group`, placed beside the other
   entries of that heading.
5. Reuse `AppModal`, `Field`, `Select`, `InfoTip`, `WithTip`, `TipButton` and `useSave`, and put the first-time help in the
   page the same way (guide card, `?` tips, hints under fields).

The Students pages below were built this way.

---

# Manage school: Students

The second page under **Manage school**: click the **Manage school** row in the sidebar and **Students** (`/school/students`) opens
under Classes & Sections. It is where the school admin or the principal **admits** students for the current academic year and finds,
reads and changes them later. Design, data model, API and rules: [`../docs/students.md`](../docs/students.md).

Who can use it: **school admin** and **principal** (the people who admit; `STUDENT_WRITERS` in `constants/students.ts` is the same
one list as the server's, so a reception role is one line later). The accountant can read students through the API but has no page yet.
The dashboard's **Students** tile and its **Add a student** shortcut open these pages for them (other roles still see the preview).

## The three ideas

```
Student     the child: name, birthday, address, admission number            ADM-2026-0001, Asha Verma   (stays every year)
  Parents   one record per parent, found by mobile number, linked to       Ravi Verma, 98765 43210      (stays every year)
            every child of theirs (a brother or sister is linked, not typed again)
  Place     the class and section in ONE academic year (an enrolment)       2026-2027: Class 5 - A, roll 7
```

## The list (`pages/school/Students.tsx`)

A plain page in the style of a list screen (no banner), modelled on the appointments list of Infinity Medisetu:

```
Students (?)                        [ ? Guide ] [ Fields ] [ Export ] [ Bulk upload ] [ + Add student ]
View and manage every student of 2026-2027.
[ Students 20 ] [ Classes with students 3 ] [ Seats left 53 ] [ Full sections 1 ]     (the dashboard's KpiCard)
[ Search by name or admission number ............ ] [<] [ All classes (20) v ] [>] [ Pick a class v ]   [ List | Grid ]
+--------------------------------------------------------------------------------------------------------------+
| STUDENT                 CLASS AND SECTION   PRIMARY PARENT              ADMITTED                              |
| [AV] Asha Verma         (Class 5 - A)       Ravi Verma (Father)         23 Oct 2026                         > |
|      ADM-2026-0001       Roll 7              98765 43210                 Female . 10 years                    |
+--------------------------------------------------------------------------------------------------------------+
Showing 1 to 12 of 20 students                                        Rows per page: [12 v]   <  [1] 2  >
```

- **The header** is only the title (with a **?** that says what the page shows), a line naming the year, and the buttons: **Guide**,
  **Export** (always, with or without students: a link to the Export page, the school's fields and Excel, carrying the filters as
  `?q=&class=&section=`; with nobody admitted it is where a new school chooses its fields, and its file button is dimmed), **Bulk
  upload** and **Add student**. No banner.
- **The guide** (`StudentsGuide.tsx`) is open for a school with no students yet and out of the way after that; the X closes it, **Guide**
  brings it back (remembered on this device). The controls and the cards have a tooltip where a first-time user may wonder.
- **The tiles** come from `GET /students/capacity`: students this year, classes that have students, seats left in the sections that
  have a limit, and full sections.
- **One row of filters** (`components/students/StudentToolbar.tsx`, `hooks/useStudentFilters.ts`), all of it the server's:
  - the **search** takes all the room the other controls leave, and waits 300 ms after the last key, so typing "zoya" is one request;
  - the **class** is a dropdown that says how many students each class has ("Class 5 (5)"), with **arrows** to step to the class before
    or after it (the date arrows of the appointments list, here for classes; they stop at "All classes" and at the last class);
  - the **section** of that class, with its students and seats ("Section B (2/1 seats)"); it waits for a class (it cannot name one section
    without the class, since A exists in many classes);
  - **List / Grid**, at the far right, switches how the same page is drawn: it asks for nothing, is kept in the address (`view=`) and
    remembered on this device.
  There is **no sort to pick**: the students come in the server's order (by class and section, then by name), and a `sort=` left in an old
  link is ignored (the API still accepts `sort` and `dir`, see `docs/students.md`). The two dropdowns are as wide as each other.
  Everything lives in the address (`?q=&class=&section=&page=&limit=&view=`), so a reload, a link and the back button keep it.
  **Clear** (shown when a search or a class is set) takes them away.
- **The table** (`StudentTable.tsx`): the student (initials, name, admission number), the class and section as a chip with the roll
  number, the primary parent with their number, and the admission date with gender and age. A row opens the student (the name is the real
  link; a click on the rest of the row follows it). On a phone only the student column stays, with the class and the parent under the name,
  so the page never scrolls sideways.
- **A card** (Grid, `StudentCard.tsx`) is a link to the student: initials on a colour that comes from the admission number (it never changes),
  the name and number, this year's class and section as a chip, the roll number, gender and age, the primary parent and their number. It
  lifts and takes a tint under the pointer, like the class cards.
- **The pages** (`StudentPager.tsx`): "Showing 13 to 20 of 20 students", **Rows per page** (12, 24, 48) and numbered pages with
  previous / next (`1 ... 4 5 6 ... 20` when there are many). A page number asks the server for that page.
- **Empty states** (`StudentsNotice.tsx`) say what to do next: a school with no current academic year is sent to the dashboard (and has
  no Admit button: the server would refuse); a school with no classes is sent to Classes & Sections; a school with classes but no student
  gets one plain card (*No students yet*, then only **Add your first student** and **Check your classes and sections**: no paragraphs,
  no other buttons; the header is the same four buttons as with students, so the sample Excel is in Bulk upload and the fields are on
  Export); a search that finds nobody offers **Clear**.

## Admitting a student (`pages/school/StudentAdmit.tsx`)

Laid out like a new-patient page of a clinic app (the Infinity Medisetu one), and filled in **in steps** like the school's onboarding
(`components/ui/Steps.tsx`: numbered circles, a tick on each step done, a line between them; below a laptop width "Step 2 of 4" and a bar):

```
Add student  Academic year 2026-2027
(<-) Students > Add student
(1) Academic ----- (2) Personal info ----- (3) Parents ----- (4) More details
+-- Class and section --------------------------+   +-- (o) New student ------------+
|  Class chips, section cards, roll number       |   |  Fill the form to see a live  |
+-- Admission (when asked) ---------------------+   |  preview here                 |
+-- Previous school ----------------------------+   +-- Form completion        33% -+
                                                    |  (v) Name  ( ) Gender  ...    |
                                                    +-- Quick tips -----------------+
[ Clear all ]                 [ Back ] [ Next step ]     <- pinned to the bottom of the screen; Admit student on the last step
```

- **The steps** (`utils/admitSteps.ts`): **Academic** (Class and section, the Admission card with the date when the school asks it, the
  Previous school), **Personal info** (the Student card, Address, IDs and records), **Parents** (Parents and guardians) and **More
  details** (More details, the school's own fields): the last one only when the school asks anything of it, so a school that asks nothing
  of health, fees or the bus has three steps and *Admit student* is on Parents. `stepKeyOfPath` says which step a box belongs to (by the
  path its message is shown under); `problemPathsOf` and `firstStepWithProblems` use it. **Next step** (also Enter in a box) checks only
  the boxes of its own step: `form.reveal(paths)` shows their messages and puts the focus on the first; when they are right the step is
  marked done and the next opens. Nothing is sent before the last step. **Admit student** checks everything (`form.check()`) and, when a
  box of an earlier step is wrong, opens that step and focuses the box (`focusFirst`); a refusal of the server opens the step of its
  first box the same way. The values live in `useStudentForm`, so going back (Back, or a step on the stepper that was visited) loses
  nothing. Clear all goes back to the first step. A new step starts at the top of the page. The student's **Edit** page is still one page.

- **The header** (`StudentFormHeader.tsx`) is plain, like a new-patient page: the title with the academic year beside it (or "A brother
  or sister of Asha Verma"), then the round Back arrow and *Students > Add student*. No banner. The same header heads a student's page
  (*Students > Asha Verma*), its edit form (*Students > Asha Verma > Edit*) and the bulk upload.
- **Left: the form**, one card per block, a few blocks in each step (above). The boxes sit in rows of three (`form/formGrid.ts`: as many columns as the card's width allows, one on a phone): *First
  name, Last name, Gender* (a dropdown), then *Date of birth, Admission date, Age* (worked out, green when it is 2 to 25); the parent's
  *Mobile number* and *Relation* (a dropdown) side by side; *House and street, Area, City*, then *State, PIN code*.
- **Right: the sidebar** (`form/AdmitSidebar.tsx`), read-only, drawn from what has been typed:
  - **Preview**: the initials and the name, the class and section, gender and age, the primary parent and number, and "Admission number is
    given when you press Admit". Empty, it says *Fill the form to see a live preview here*.
  - **Form completion**: a bar with a percentage and a checklist (name, gender, date of birth, class and section, parent and mobile number,
    address). A line is ticked when none of its boxes has a message, by the same rules as the boxes; only what is required is counted. At
    100% it says *Everything needed is filled in: press Admit.*
  - **Quick tips**: four short lines for a first-time user.
  It **scrolls with the page only until it is all in view, then stays put** while the form scrolls on (`ui/StickyAside.tsx`: a
  column taller than the screen stops when its bottom is in view, above the pinned bar). On a phone it goes under the form.
- **The pinned bar** at the bottom of the screen (it stays while the form is on screen) holds the one **Admit student** button at the right
  and **Clear all** at the left. Both are dimmed until something is typed. **Clear all** asks first (*Clear the whole form?*), then empties
  every box, the preview and the completion; nothing was saved, so nothing is deleted.

- **Nothing is sent while typing.** Admit is dimmed until something is typed. Admit (or **Enter** in any box) first checks every box
  with the **server's own words** (`checkStudentForm` in `utils/students.ts`, the messages in `constants/students.ts`); what is wrong shows
  under its box, the first wrong box gets the focus, and nothing is sent. A box shows its message once it was left, so a new form is not
  red. **Escape** in a box puts it back. If the server still refuses (something only it can know, such as a roll number already used),
  its message appears under the same box, in the same words.
- **Class and section** (`form/PlacementFields.tsx`): the classes as chips **grouped by the school's departments** (Pre-Primary,
  Primary, Middle...; *Pre-primary* and *School* for a school without departments), a numbered class shown as its number (read as
  "Class 5"); a live summary on the Class line (*Class 6 | Section B | Roll 34*). The sections of the picked class **of the current
  year only** are cards: the name, *Open* / *Almost full* (85% or more) / *Full* / *No limit*, *25 of 40 seats filled* and a bar; a
  full one is dimmed. When the cards do not fit, the row scrolls sideways with a fade at the edge. The **roll number** box shows *Next
  free* (the one after the highest given in that section, from `GET /students/capacity`: no extra request) and **Auto-assign** takes it. Picking a full section asks first (*Class 5 - B
  is full: 1 of 1 seats are taken... Put the student here anyway*); only a yes picks it, and the admission then says so to the server
  (`allowOverCapacity`). Under the class chips, the **section and the roll number share one row of a fixed height**: no class picked yet, a class without sections (*No section: joins the whole class*) and a class with sections take the same room, so nothing below moves when a class is picked. The line under the chips is always one line (the picked section's seats, or what the chips say). The roll number is optional.
- **A parent has every box from the start** (`form/GuardianFields.tsx`), in this order: Full name, Relation, Mobile number, Another
  number, Occupation, Email (nothing waits for the mobile number). The mobile box keeps digits only (+91 and a leading 0 are dropped when
  pasted). Nothing is asked while fewer than 10 digits are there; at exactly 10 valid digits, and only when the number changed,
  `POST /students/guardians/lookup` is sent once (a POST: the number never appears in an address). Then either
  - **the parent is already in your school**: a green card names them and their children (*Asha Verma (Class 5 - A)*) in place of the
    boxes (only the relation and the number stay), with **Use as is** (picked: their saved details are not touched) or **Update
    details** (the boxes come back, filled with their saved details; the changes are saved for every child of theirs). The new child is
    **linked** to the same parent record. If the number was a slip and is changed again, the card goes and the boxes hold what was
    typed before (`GuardianDraft.typed`); or
  - **new to your school**: a green line says so, and the boxes stay as typed.
  The relation (Father, Mother, Guardian, Other) is a dropdown; one parent is the **Primary contact** (badge; **Make primary** on the
  others); **Add another guardian** adds up to four, and a second parent's mobile number may be left empty (only the primary contact's is needed).
  **A child has one father and one mother**: the relation a guardian already has (Father, Mother) is greyed out for the others
  (`takenRelations`), the guardian added next starts as the father or the mother, whichever is missing, then as a Guardian
  (`freeRelation`), and a second one that gets through is named in its Relation box (`onlyOne`, `checkStudentForm`; an admission only, a
  saved student's page is not blocked by an older record). The server says the same (`guardians.N.relation`), also for a bulk-upload row
  (a Guardian written as a second Father is a problem in the *Guardian's relation* cell).
- **Manage fields** (header link, `components/students/export/ManageFieldsLink.tsx`): goes to the page of the school's fields
  (`pages/school/ManageFields.tsx`, `/school/students/fields`: the Export page's list, the same component and the same save, without the
  Excel's preview, so a school with no student can use it). The page has two cards the school arranges on their own (the user asked for the form and the
  Excel to be told apart, each changed by itself, with one Mandatory): **Add student form** (`FormFieldsCard`: the steps as the form
  has them, rows from `utils/formDetails.ts` `formSteps`: boxes the software always asks (lock), details with **Asked** and
  **Mandatory**, movable ones and own fields with a grip and a **Move** list (the app's `Select`, the other steps only, no up / down),
  "Not asked" ones dimmed under each step. Three buttons at the top: **Preview** (`AddStudentPreview`, a window with Add student as the
  page draws it: it renders `AdmitStepBody`, the same component as `StudentAdmit`, with the draft's rules and places, the stepper
  from `stepsFor` so a step with nothing asked is not there, the school's classes read once when it opens, the boxes `inert`),
  **Add a step** (`StepNameDialog`: a school's own step after Parents, 2 to 30 letters; the steps have ‹ › to change their order, a
  pencil and a bin; a deleted step's details go to More details) and **Add your own field**; the new defaults of a school that moved
  nothing make the four steps about as tall as each other: the blood group in Personal info, the SR number, PEN and Aadhaar number in
  Academic, the family's in Parents, the rest in More details, which is shown on Add student only if something is asked in it) and **Excel columns**
  (`ExportFieldsCard`, the same component as the Export page). The explanation is behind the **(i)** beside the title
  (`FieldsGuide`). Everything is one draft and one Save (`FieldsDraft`: `rows` for the Excel; `rules`, `custom`, `placements`, `steps` for the
  form); the two meet in `setRequired` / `switchRow` (`utils/exportLayout.ts`): mandatory asks the detail and puts its columns in the
  file, and a mandatory column cannot be taken out. A place the server derives by itself (a new own field at the end of More details, a
  deleted one gone) is not sent. It is a page, not a dialog (the user asked for that): what was typed on Add
  student would be cleared by leaving, so with something typed the link asks first (*Leave this form?*); Back on the page returns to the
  form, which starts again and asks what was saved. A school with no student reaches the same list on **Export** (always in the
  Students header), so the empty Students page has no link of its own.
- **The details every school keeps** (the user's list: Student Name, Gender, Date of birth, Age, Category, Class and Section, both
  parents' names and numbers, the address, the previous school) are always on in the Excel and on Add student, and cannot be switched
  off: `locked` in `EXPORT_COLUMNS` (the switch is disabled, title *Always in the Excel*) and `FIXED_RULES` / `ALWAYS_ASKED_RULES` in
  `constants/studentFields.ts`, the same as the server's. Every row of the list has **two names**: its heading in the Excel and, under
  it, *Add student: …* (`FORM_LABELS`, `addStudentLabel` in `utils/exportLayout.ts`; *Student Name* is *First name + Last name* on the
  form). **The address is always needed; the previous school follows the class**: needed for Class 1 to 12, optional for Nursery, LKG
  and UKG (`utils/classNumber.ts`, `effectiveRules` in `utils/fieldRules.ts`; `useStudentForm({ classNameOf })` on Add student and
  Edit, and the Previous school card says which). **The bulk upload is flexible instead** (the user's rule: an old register seldom has
  them): `prepareRow` holds a row to `LENIENT_FIELD_RULES` only, no address or previous school column is added to a file
  (`columnsToAdd`), and a detail that is given is still checked. The sample Excel colours only the five basics green.
- **The address** has a state dropdown (the app's `Select`) and the PIN code keeps digits only. **More details** (folded) is two compact rows: blood
  group and category as dropdowns (*Not known* / *Not given* clear them), and the previous school (name, last class, TC number, TC
  date) as one row of boxes; the columns follow the width (`auto-fill`), so a narrow card makes more rows, not cut-off boxes. All of it
  is optional, so its labels carry no star and no "(optional)" (`Field quiet`).
- **What the server may answer, and what the page does**: `SECTION_FULL` (the section filled up meanwhile) asks *Admit anyway*;
  `DUPLICATE_STUDENT` (same name, birthday and primary parent's number) shows the existing student as a link and asks *It is another child:
  admit* (Cancel saves nothing); `GUARDIAN_EXISTS` (someone saved that number a moment ago) shows the parent card as if the lookup had
  found them; `NO_ACTIVE_YEAR` and anything else show a red note at the top. The questions are `form/AskDialog.tsx`.
- **After Admit** the page opens the new student (`/school/students/:id`) with a green note: *Asha Verma is admitted, with admission
  number ADM-2026-0001, in Class 5 - A* and **Admit another student**.

## A student's page (`pages/school/StudentDetail.tsx`)

The pinned header shows the initials, the name, the admission number, the class and the roll number, with **Admit a sibling** and **Edit**.
Below, as coloured cards (`detail/StudentOverview.tsx`): *This year*, *About*, *Parents and guardians* (the primary one marked, the
number as a phone link with *not verified yet*), *Brothers and sisters* (chips that open each child), *Class history* (one row per
academic year, the current one marked *now*), *Address*, *Previous school*.

- **Admit a sibling** opens the admission form with the parents' numbers (looked up once each, so the green cards show at once) and the
  address filled in.
- **Edit** (`detail/EditStudentForm.tsx`) turns the page into a form laid out like the admission page: a plain header (**Back**, "Edit
  student", the name and admission number), the admission form's blocks on the left filled with what is saved, and on the right
  (`detail/EditSidebar.tsx`) the student **as saved** (initials, name, a green *Active*, admission number, class, age, gender, parent, phone,
  address, blood group, admitted on) and a few tips. A bar pinned to the bottom holds the one **Save changes** (dimmed until something
  differs) and **Undo changes** (every box back to what is saved, after asking). **Back** leaves the form straight away when nothing was typed
  and asks *Leave without saving?* when something was. Typing sends nothing. **Save** (or Enter) sends, one after another and each with
  only what changed: each changed parent (`PATCH /students/guardians/:id`), the student's own details (`PATCH /students/:id`) and the class,
  section or roll number (`PATCH /students/:id/enrolment`; moving into a full section asks first). What the server refuses stays typed with
  its message; what was saved is not sent again. A changed class or section drops the old roll number unless a new one is typed. The
  relation and the primary contact are shown but not changed here (not built yet).

## Bulk upload and export (`pages/school/StudentImport.tsx`)

For a school that already has its students in Excel, modelled on the bulk stock upload of a pharmacy app (a sample template to
download, fill and upload), but any sheet opens as an editable table first, because a school's own sheet is seldom in our columns:

```
[ Back ]  Bulk upload students
( 1 Upload file )------------( 2 Preview & fix )------------( 3 Done )
1  [ drop your file here, or browse ]            | Start from the sample file  [ Download sample template ]
   How it works / Note                           | Already have a students sheet? Upload it as it is.
2  sunrise-list.xlsx . 14 rows . 7 ready . 7 need a fix                                   [ Choose another file ]
   Class 5 - B will get more seats: 3 students in the file, 1 seat left. Recommended: divide Class 5 into more sections.   (a note, only when it would)
   [ All rows 14 | Need a fix 7 | Ready 7 ]                                                [ Rows to fix (CSV) ]
   (1 more row has "Class 9" in Class. Change it to "Class 8" too?  [ Change it ] [ No ])  (after a fix, when others match)
   +-----+-----------------+-------------+--------------------+---------------------+---------------------+-------------------+
   | ROW | STATUS          | Adm No      | Student Name       | Class               | Sec                 | [ + Add a column ]|
   |     |                 | (Admis.. v) | (Student name.. v) | (Class v)           | (Section v)         |  (detail, own     |
   | 4 🗑| Ready           | 2019/45     | Aarav K. Sharma    | V                   | A                   |   field, or a new |
   | 9 🗑| [Class]         |             | Meera Joshi        | [Class 9] red       |                     |   field)          |
   |     |                 |             |                    | Your school has no  |                     |                   |
   |     |                 |             |                    | "Class 9": type one |                     |                   |
   | 17🗑| Ready           |             | Sara Khan          | 6                   |                     |                   |
   |     | Goes to Class 6 - A                                                                                                    |
   +-----+-----------------+-------------+--------------------+---------------------+---------------------+-------------------+
                                                       7 rows need a fix and are not uploaded.  [ Upload 7 students ]
3  8 students admitted to 2026-2027 . [ Fix the 3 rows ] [ Download them ] [ Upload another file ] [ Go to students ]
```

- **Step 1** checks the file's type and size on screen (`.xls` gets "save it as .xlsx"), then `POST /students/import/read` (the server
  reads it; it is not kept). The read is dispatched with `track: false`, so the `FormData` never lands in the store. The sample
  template is `GET /students/import/template`, saved under the server's file name (`downloadSheet` in `studentsApi.ts`).
- **Students the school already has** (`pages/school/StudentImport.tsx`, `utils/studentImport.ts`): when a file opens the page asks ONE question
  about the whole file, `POST /students/import/match` (`matchInputOf`: only the name, the birthday, the primary parent's mobile, the admission
  number and the Aadhaar number of each row; a row with no name or no real birthday is not asked about). The answer is kept by row **with the
  row's identity as it was asked** (`Met.sig`): a row whose name, birthday, mobile, number or Aadhaar number changed is no longer that row (its
  answer is not used, nothing is asked again, the server decides at the upload), a change to anything else keeps it. `same` = **Already in
  your school** (`alreadyOf`: who, number, class; not uploaded, no fix, counted apart: the **Already in school** tab, "N already in your
  school" on the file bar, `DoneCard`'s "N rows were already in your school"); `number` / `aadhaar` = a problem in that box
  (`matchProblemOf`); `maybe` = a note on a Ready row (`matchNoteOf`). Inside the file `crossCheck` finds the same student, admission number
  or Aadhaar number twice and `lookAlikes` the same name and birthday with another mobile. A failed check says so and the table works as
  before. A row the server refuses as `DUPLICATE_STUDENT` at the upload moves to Already in school. The typed table is not asked about.
- **A file for one class, or one section** (`components/students/import/TargetPicker.tsx`, `ImportTarget` in `types/students.ts`, `usableTarget` / `targetLabel`
  in `utils/studentImport.ts`): the **Upload for** box on step 1 (and the same two boxes under the file bar on step 2, so it can still be chosen or
  changed) is *Whole school* (the default: each row names its class), one class, or one class + one section (the Section box appears only for a class
  that has sections: *Any section (shared evenly)* or A, B...). It is the page's own state, not saved, and "Upload another file" sets it back to the
  whole school, so a Class 6 file is never put in Class 5 by forgetting. `prepareRow(row, mapping, structure, own, target)`: a row that names no class
  is of the target class (for a stream's class also a cell that says only 11 / XI), and of its section when one is chosen; a row that names ANOTHER
  class (or section) is red in its own box: *This file is for Class 5, but this row says "Class 6"*. `columnsToAdd(..., forOneClass)` and
  `typedTableFields(rules, forOneClass)` add no Class / Section / Stream column then. With no section chosen the class's sections are filled evenly
  as always (`placeInSections`, "Goes to Class 5 - B" under Ready); with one chosen every student goes to it. Choosing it changes only the
  rows read again: nothing more is asked of the server (the "already in your school" check does not depend on the class). The server needs
  nothing new: every row still carries its own `classId` / `sectionId`.
  **Opened for a class** (2026-11-13): a class's page (`/school-class/:id`) has a **Bulk upload** button (also beside *Add a student* when the class is
  empty), and the Students list's own Bulk upload carries the class and section picked in the list; both use `importLink` (`/school/students/import?class=&section=`,
  like `admitLink`). The page reads `?class=` / `?section=` once as the target (`opened`; an unknown class or section is ignored by `usableTarget`),
  "Upload another file" goes back to it (a plain Bulk upload: the whole school), and when the link carries `cameFrom` the crumb, the Back arrow, the
  leave dialog and the Done card's **Go to Class 5** lead back to that class page. The button is for `students.add` in a running year.
- **Step 2** is just the table (`PreviewGrid`; `PreviewPanels` has the tabs, the "+" panel and the same-change offer). The page keeps
  the file in its state and changes it there: a cell (`onBlur` / Enter; Escape puts it back), a column's detail (`placeColumn`: a
  detail of the list through `assignColumn`, or one of the school's own fields in `ownColumns`; one column each), a new column
  (`addColumn`, from the "+", or `addMissing` when a Status label points at a detail with no column), the same change for other rows
  (`SameValueOffer`), a row left out. Each heading is the shared HeroUI `Select` made small with `triggerClassName` (never a native
  `<select>`). When a file opens, `columnsToAdd` appends empty columns for what every student needs and the file lacks (the name, gender,
  date of birth, class, a parent's name and mobile: never the address, the previous school or the section), and
  `placeInSections(rows, classes, loads, skip)` gives a row of a class with sections and none given (no column, an empty box, or a
  section the class lacks) its section: evenly, the emptier section first, free seats and free roll numbers preferred, so a section is never
  a problem of a row (the page runs it over the prepared rows and sends the chosen `sectionId`), and
  `ownColumnsOf` finds the school's own fields. `utils/studentImport.ts` does the rest: `autoMap` (titles to details by
  `IMPORT_FIELDS[].synonyms`, the school's export headings first), `matchClass`, and `prepareRow(row, mapping, structure, ownColumns)`,
  which cleans each value (`normaliseDay`, `normaliseGender`, `normaliseMobile`, `normaliseState`...; an own field by its kind), builds
  the admission body and checks it with `checkStudentForm` and `LENIENT_FIELD_RULES` (the school's needs never stop a row); a problem
  carries its label and the `fields` whose boxes turn red with the message under them (`fieldsOf`: `guardians.1.mobile` is the
  Mother's mobile column; `sectionId` is the Section column; `custom.c_...` is the own field's column). `crossCheck` finds the same
  student, admission number or roll number twice (rows already admitted from the file included). A row is prepared again only when it
  changes (a cache per row object, renewed when a column's detail changes), and the table shows 50 rows a page. **Need a fix** keeps
  the rows it opened with (`fixing`), so a row being fixed does not vanish. Nothing is sent while the table is changed, except a new
  field of the school's own made from the "+" (`CustomFieldDialog`, then one `PUT /students/settings` with the field and its export
  column).
- **Step 3**: **Upload** sends the ready rows, 100 a request; then `refreshAfterImport()` marks the list, the seats and the cached student
  pages stale once. Admitted rows leave the table; refused ones stay with the server's reason until they are changed (a `SECTION_FULL`
  one is ready again once the person says to go over the seats; the bulk upload no longer asks). The rows to fix are a CSV made in the browser (`problemsCsv`: the file's
  columns plus *Problem*). Closing the tab while uploading asks first; **Back** asks while rows are in the table.
- The school's settings (`GET /students/settings`, read once) give the export headings and own fields a file is read with, and the
  typed table's columns (`typedTableFields(rules)`: the usual ones plus every detail the school needs, then its own fields). Its needs
  are not checked here (the server's *Not in the file, but your school needs it* warning is left out of the screen).

## Export: the school's fields and its Excel (`pages/school/StudentExport.tsx`, `/school/students/export`)

One page for both, kept short so it hardly scrolls (the user found a separate fields page and a grid of column cards confusing; then
asked that a field switched off stay where it is, for up / down arrows, a hand on the rows, fields of the school's own, and no count
strip, no legend, no Undo, the preview behind a button):

```
Export students  (36 students this year)                                     [ Class 5 x ] [ Back to the default ]
(<-) Students > Export
[=] Fields  24 on . 24 off   19 mandatory . 1 of your own                      [ + Add your own field ] [ v ]
    (closed when the page opens; open:)
HEADING IN THE EXCEL      ON    MANDATORY     PLACE  |  HEADING IN THE EXCEL      ON    MANDATORY     PLACE
:: A  Admission No.       (on)  Auto           ^ v   |  :: X  House (gear)        (on)  (on) Mandatory ^ v
       Student                                       |         Your own . List of choices (4)
:: B  Student Name        (on)  lock Always    ^ v   |   -   First Name           (off)  -                  (dimmed)
   -  Age                 (off)  -                   |   ...
...                                                  |
Preview                                         The first 2 of 2 students . 24 columns, exactly as the file will have them
|   | A             | B            | C      | ...
| 1 | Admission No. | Student Name | Gender | ...
To upload this Excel back later through Bulk upload, turn on: Date of Birth (Age is not enough).
Changes not saved yet                                                                            [ Save ] [ Export ]
```

The fields are an accordion, closed when the page opens (the user: the first look is the file; open the fields to change them):
the arrow at the right (or the title) opens and closes it, and it opens by itself when Save finds a heading to fix. After Save the
list stays as it is (a field switched off keeps its place). The count of students is at the top, not on the Export button. The
app's toasts show at the top centre, clear of the bars pinned to the bottom of the forms.

- `components/students/export/ExportFieldsCard.tsx`: every column of the Excel as a compact row, in two lists side by side on a wide
  screen ("Columns" and "More columns", one order: the left list, then the right): the heading in the Excel (press it to type your own:
  Enter keeps it, Escape puts back what it was), In Excel in green, Mandatory in blue (the form's setting), ↑ ↓, native drag and drop (a
  row in the file shows a hand and becomes draggable on a press outside its buttons; a row that moved flashes for a moment). On a phone,
  Mandatory and the arrows go under the column. `CustomFieldDialog.tsx`: add, change or delete a field of the school's own (from the form
  card or Add student), checked with the server's words (a list's name, two the same, the choices). `ExportPreviewCard.tsx`: the sheet as
  it will be, under the columns (the headings even with no student), with what an upload back would lack. `utils/exportLayout.ts`: the
  draft `{ rows: [{ key, on, heading }], rules, custom, placements, steps }` and what changes it (`switchRow`: a column in or out of the file,
  never a mandatory one; `setRequired` / `setMandatory`: Mandatory for both; `setAsked`: the form asks a detail or not;
  `stepRow`: ↑ ↓ pass the next column in the file; `dragRow`, `renameRow`, `addCustom` / `editCustom` / `removeCustom`,
  `addStep` / `renameStep` / `removeStep` / `moveStep` / `stepNameProblem`: the school's own steps,
  `defaultColumnsDraft`: the Excel alone back to the default), `infoOf` (a column's usual heading, group and what its Mandatory is: the
  school's setting, its own field, Always, Auto or Optional), `columnIsMandatory`, `layoutProblems`, `isDefaultLayout` (saved as
  `null`), `missingForUpload`.
- **Save** sends one `PUT /students/settings` with the changed settings, the school's own fields (when changed) and the columns, and
  puts the answer in the cache (`upsertQueryData`), so Add student follows at once with no read. The bar says *Changes not saved yet*
  or *All saved*. **Back** asks while something is not saved; **Back to the default** asks, then fills the draft (still to save; on Manage fields the form
  and the Excel, on the Export page the Excel alone; the school's own fields stay, not asked and out of the file). A list filter from the Students page shows as a chip in the header (its x exports everyone).
- Add student asks every detail a school may move, and its own fields, in the step the school chose
  (`components/students/form/PlacedFields.tsx`: one card per step, boxes in the order given, ticks last; `FieldBox.tsx` has one
  definition of each detail's box, used by Add student and Edit alike; `admitSteps.ts` follows the places: `stepsFor`,
  `stepKeyOfPath`). More details has **Add your own field** (`CustomFieldDialog` with `busy` / `error`; one `PUT` with the field and
  its column through `useFieldsEditor.addField`, what was typed stays). Edit shows the school's own fields in
  `components/students/form/CustomFields.tsx` (*Your school's own details*: a box per kind, ticks as switches); `checkStudentForm` checks them with the server's words; the student's page lists the answers
  (it reads the settings only for a student who has some).
- The preview is one `GET /students/export/preview` (the first 5 students with every column's value), so switching, typing and moving
  ask for nothing. **Export N** saves a change first (the server makes the file from what is saved), then `GET /students/export` with
  the filters.
- The form follows `form.rules` (`utils/fieldRules.ts`: `asks`, `mayLeave`): a field that is off has no box, an optional one says
  "(optional)", a card with nothing to ask is not drawn; the sidebar counts "Other details your school needs".
- **No file**: step 1 also offers *Paste from a sheet* (the text is sent to `POST /students/import/read` as a file named `pasted-table.csv`) and *Type the students here* (`startTyping`: an empty table of 10 rows, **Add 10 rows**; empty rows are `blank`, never a problem, never uploaded).

## Where things live

```
pages/school/Students.tsx             the list: plain header, guide, tiles, filter row, table or cards, pages, empty states (a school with no
                                      students yet: Add your first student, Check your classes and sections; the header is the usual one)
pages/school/StudentImport.tsx        the bulk upload: upload, the editable preview, the upload in parts of 100 rows, the result
pages/school/StudentExport.tsx        the school's fields and Excel on one page: On / Mandatory / place / heading, preview, Save, Export
pages/school/ManageFields.tsx         the school's fields on a page of their own (no Excel preview): Save, Back, Back to the default
components/students/export/           ExportFieldsCard (the Excel's columns, an accordion), FormFieldsCard + AddStudentPreview (the Add student
                                      form by steps, on Manage fields, and its Preview window), StepNameDialog (a step of its own), FieldsGuide ((i)), Toggle, ManageFieldsLink (the way to that page),
                                      CustomFieldDialog (a field of its own), ExportPreviewCard
hooks/useFieldsEditor.ts              the school's fields: what is saved, the draft, the headings' problems and the one save (Export page and dialog)
hooks/useSampleDownload.ts            the sample Excel of the bulk upload (the first step of Bulk upload)
utils/exportLayout.ts                 column letters, heading checks, moving, the default layout, what an upload would lack
utils/fieldRules.ts                   asks / mayLeave: how a box follows the school's rules
constants/studentFields.ts            the details a school decides about, the export's columns, the defaults (mirror of the server's)
components/students/import/           ImportStepper, UploadStep, PreviewGrid (the editable table, its "+" column), PreviewPanels (tabs,
                                      the "+" panel, the same-change offer), ImportPanels (file bar, seats, progress, done), ImportRowsTable
utils/studentImport.ts                matching columns and classes, cleaning values, one row as an admission and its red cells, the CSV
pages/school/StudentAdmit.tsx         the admission form in steps and its questions (full section, possible duplicate)
utils/admitSteps.ts                   the steps of Add student, which box belongs to which step, the first step with a message
components/ui/Steps.tsx               the stepper (numbered circles, ticks; "Step 2 of 4" on a phone), the same look as the onboarding's
pages/school/StudentDetail.tsx        one student: the cards, or the edit form
components/students/
  StudentsGuide.tsx, StudentsNotice.tsx                      the first-time guide, the "why it is empty" card
  StudentToolbar.tsx                  the filter row: search, class (+ arrows), section, List / Grid
  StudentTable.tsx, StudentCard.tsx   the same page of students as a table or as cards
  StudentPager.tsx, StudentAvatar.tsx numbered pages and rows per page; the initials badge
  StudentFormHeader.tsx               the plain header of every student page: title (+ a line beside it), the back arrow and breadcrumb, buttons
  form/AdmitSidebar.tsx               the admission page's right column: live preview, form completion, quick tips
  form/AdmissionCard.tsx, AdmissionDateField.tsx   the admission date (in the Academic step when the school asks it; on the edit page it stays in the Student card)
  form/FormCard.tsx                   one block of the form (coloured mark, title, ?)
  form/StudentFields.tsx, PlacementFields.tsx, GuardiansCard.tsx, GuardianFields.tsx, AddressFields.tsx, RecordsFields.tsx (IDs,
  previous school), MoreFields.tsx, CustomFields.tsx (the school's own fields), ChoiceSelect.tsx (a list box whose first row
  "Not given" empties it)
  form/AskDialog.tsx                  "are you sure?" that is not a deletion
  form/FormActionBar.tsx              the bar pinned to the bottom of the admission and edit forms (the page puts its buttons in it)
  detail/StudentOverview.tsx, detail/EditStudentForm.tsx, detail/EditSidebar.tsx
hooks/useStudentForm.ts               what is typed: one Save / Admit, messages, Escape, the parent lookup, server answers under the boxes
hooks/useStudentFilters.ts            search, class, section, page and view (List / Grid) in the address
utils/students.ts                     the rules with the server's words, what is sent (only what changed), how a student is shown
constants/students.ts                 the lists, the limits, the messages (the server's exact words), who may admit
redux/api/studentsApi.ts              every request of these pages (RTK Query)
types/students.ts                     the shapes of the data
```

## Which requests these pages make

| Read | Tag | What it is |
| :-- | :-- | :-- |
| `GET /students?...` | `StudentList` | one page of the list |
| `GET /students/:id` | `Student` (by id) | one student's page; a change to one student never re-reads another's |
| `GET /students/capacity` | `Capacity` | how full each section is and its next free roll number (the tiles, the seat cards, "Next free") |
| `GET /academics/structure` | `Structure` (academics) | the class and section names, shared with Classes & Sections |
| `GET /students/settings` | `StudentSettings` | the school's fields and export layout (the forms, Fields, Export, Bulk upload) |
| `GET /students/export/preview?...` | `StudentList` | the first 5 students of the export with every column (the Export page) |

Counted in real Chrome, action by action:

| You do | Requests |
| :-- | :-- |
| Open the list from the menu | 3: the page of students, the seats, the class layout |
| Press Admit student | none (the layout and the seats were just read) |
| Type a parent's mobile number | none until the 10th digit, then 1 `POST /students/guardians/lookup` |
| Press Admit | 1 `POST /students`; the new student's page is filled from the answer and the cached seats move one seat, so nothing is read |
| Admit a sibling | 1 lookup per parent's number, then the admission |
| Type "zoya" in the search | 1 `GET /students?q=zoya...`, 300 ms after the last key |
| Pick a class (dropdown) or step with the arrows | 1 `GET /students?classId=...`; a class or list seen a moment ago and not changed since comes from what is known (none) |
| Pick a section, press a page number, change rows per page | 1 each (`sectionId=`, `page=2`, `limit=24`) |
| Switch List / Grid | none: the same page is drawn another way |
| Open a student not seen yet | 1 `GET /students/:id` (a student just admitted or saved: none) |
| Press Edit | none when the layout and the seats are known (else those two) |
| Save a name and a parent's occupation | 2 writes (`PATCH /students/guardians/:id`, `PATCH /students/:id`), no read: the page takes the answers |
| Move to another section | 1 `PATCH /students/:id/enrolment`, no read |
| Press Bulk upload | none (the layout and the seats are known) |
| Download sample template (Bulk upload, step 1) | 1 `GET /students/import/template`, only when pressed (`hooks/useSampleDownload.ts`) |
| Upload a file | 1 `POST /students/import/read` (a wrong type or size: none), then 1 `POST /students/import/match` for the whole file (not for a typed or pasted-empty table) |
| Change cells, column details, add a column, the same change for other rows, leave a row out | none |
| Make a new field of your own from the "+" | 1 `PUT /students/settings` (the field and its export column) |
| Rows to fix (CSV) | none (the CSV is made in the browser) |
| Upload 10 students | 1 `POST /students/import` per 100 rows (only the ready rows), then the seats are read again once (the page shows them) |
| Go to students (after an import) | 1 `GET /students?...` |
| Press Export | the preview (and the settings when not read yet) |
| Switch a field on / off or Mandatory, rename, move | none |
| Save | 1 `PUT /students/settings` (the settings and the columns); Add student follows with no read |
| Export N | 1 `GET /students/export?...` (after the PUT when something was changed) |
| Paste from a sheet > Show it as a table | 1 `POST /students/import/read` |
| Type the students here, type, Add 10 rows | none |

A change marks stale only what shows it: the list, and the pages of the brothers and sisters (by id). A read that is not on screen is
not fetched after a change: RTK Query drops its copy and reads it when it is next needed. `refetchOnMountOrArgChange: 60`, as for the
classes.

## How it was checked

In real Chrome on a throwaway stack (API on 5001 with its own database, this app on 5174): 29 steps for students (the list's three reads
and empty state; a plain header with no blue banner and the table's columns; the admission page with a plain header, the sidebar to the
right of the form, a bar pinned to the bottom of the screen, the preview and the completion following what is typed, and Clear all asking
and then emptying every box; the form dimmed, every message under its box with nothing sent; Escape; digits-only mobile and one lookup at the 10th digit; Admit as one POST and the page from its answer; Admit a sibling linking
the same parent; a full section asked about and admitted on yes; the duplicate warning with Cancel saving nothing; a roll number refused by
the server under its box; the server's words equal to the form's; search, class, section, the class arrows and page numbers as
single requests; no sort control and an old `sort=` ignored; the filter row on one line with a wide search and two equal dropdowns, and nothing in it moving when a class is picked (Clear keeps its place); List / Grid asking for nothing and remembered after a reload; 20 students over two pages with "Showing 13 to 20 of 20";
opening a student as one read; the edit page (plain header, the student as saved beside the form, a pinned bar, Undo changes and Back asking before they throw typed changes away, no request for any of it); Edit with Escape, Enter and two writes; a move as one write; a phone width where the table, the grid and
the filter row never scroll sideways; a clean console), 15 for the bulk upload as just the table (three steps; a school's own sheet
with a title row, whole names and no State column opening as a table in one request, each column's detail recognised in its heading
(HeroUI, no native dropdown), no panels above it; the red boxes saying under them why (no "Class 9" in the school; Class 6 has
sections, typed in the Section box; a bad date); State added for every row from the "+"; a new own field "House" made from the "+"
(one PUT), its column checked against its list; "Need a fix" keeping the rows while they are fixed, a Status label taking the person
to its box, "Class 9" to Class 8 and the same change offered for the other row; a name and a mobile corrected in their cells, Enter
and Escape; a column set to Not uploaded and back; a row left out; no other request while editing; one upload request; the two
students over the seats of 5-B returned with the reason and admitted on "admit them all anyway"; the repeat of an admitted row still
marked; own admission numbers, siblings, the corrected values, the State, the House and "B +ve" on the server; the export; a phone
width; a clean console), 5 for a school without an academic year, 8 for Classes & Sections (dialogs,
workspace, delete guards with real students) and 8 for onboarding and the dashboard.

And 18 for the school's fields and Excel on one page: a new school asking only its default list (Aadhaar, the address and the previous
school; no Samagra, religion, More details or admission date); Admit with only the basics showing what the school needs under each box
and sending nothing; a wrong Aadhaar refused, a right one typed with spaces taken and the full admission as one POST; no Fields button
on the list; Export from the filtered list in two reads, 25 on and 22 off, the details every school keeps locked on; Mandatory switched
off (the mother's occupation following the father's), fields off and Religion on at the end, with no request and Back asking; Save as one
PUT, the server keeping the settings and the columns; Add student following at once (the school's own House asked, the previous school
asking only its name, Aadhaar optional, Religion asked); a heading renamed, Class moved to A with ‹, the "upload it back" note following;
a field dragged by its grip; a heading used twice refused before saving, Escape; Export saving first, then the file's headings and order
equal to the preview's; that file uploaded back with its own headings recognised; Back to the default saved; a phone width; a clean console.

And 6 for the empty Students page and the sample Excel (the usual header and the plain card; the sample from Bulk upload, the file downloaded, its sheets and headings read, one student
filled in like a person would with the address and the previous school, uploaded and admitted) and 10 for the Manage fields page (the two
names of every field, one father and one mother).

---

# Manage school: Timetable

It is **two pages nested under one Timetable row of the menu** (2026-11-09 pages, 2026-11-10 nested; they were two tabs of one page): **School timings** (`/school/timings`) and **Class timetables**
(`/school/timetable?class=&section=`), both under Manage school. The old `?tab=` addresses lead to the right page. No tabs, and the header has only the
title (the Subjects / Teachers buttons and the line under the title were taken away on 2026-11-03; the
Subjects is still a page of its own, `/school/timetable/subjects`; **Teachers is Manage school > Teachers**, `/school/teachers`, with Add teacher in four
steps, a teacher's page and a login for each teacher: `../docs/teachers.md`). The full description, the API, the rules the server holds,
the real cases covered and not covered: `../docs/timetable.md`.

```
Timetable                                                  [ School timings ] [ Class timetables ]

School timings                                 Class timetables
Timing for: (Whole school) (Pre-Primary: own) (Primary: same as school)
+-- Usual school day ----------------------+    +-- [search] [All classes v] --+  +-- Class 5 - A   2026-2027 Draft ---------+
| starts 08:30  period 40  periods 8       |    | Class 5 - A   Draft 7 of 40 <|  | [Fill the empty periods] [Periods per day] |
| [x] Lunch 10:30 - 11:00  [ ] Short break |    | Class 5 - B   Published      |  | Click a period, type the subject, pick it |
| P1 08:30-09:10  P2 ...  Lunch  ...       |    | Class 1       No subjects yet|  |        Mon   Tue   Wed ...  (+ opens a box) |
+------------------------------------------+    +------------------------------+  |  1    Maths  ...                          |
+-- Days of the week ----------------------+                                      |  -- Lunch --                              |
| Monday   (Usual) Different  Holiday      |                                      | [Save the timetable]   Publish            |
| Saturday  Usual (Different) Holiday      |                                      +-------------------------------------------+
|   starts 08:30  period 40  periods 4 ... |
| Sunday    Usual  Different (Holiday)     |
+------------------------------------------+
[ Save timings ]   (one request: PUT /timetable/school-day)
```

| File | What it does |
| :--- | :--- |
| `pages/school/Timetable.tsx` | the page: the title with the two tabs at its right |
| `components/timetable/SchoolTimings.tsx` (page: `pages/school/SchoolTimings.tsx`) + `DayFields.tsx` | **Timing for** Whole school or a department (its own week, made from the school's, or "same as school"); the usual day from a few numbers (start, period length and assembly in minutes with "= 1 hr" in words, periods, a lunch and one short break each from when to when) drawn period by period; each day Usual / Different / Holiday; one Save for the week; changes not saved are asked about before another group, tab or page is opened (`SaveFirstModal`: Save and continue / Don't save / Cancel; the editor tells the tab through a `Draft` ref, and `useBlocker` catches the tab and the page). No timings for a few named classes here any more (the `TimingDialog` is gone): a class's own periods are on its timetable |
| `components/timetable/ClassTimetables.tsx` (page: `pages/school/ClassTimetables.tsx`) | the class list (search and status asked of the server, `GET /timetable/overview`) and the class picked |
| `components/timetable/ClassWeek.tsx` + `GridTable.tsx`, `GridDialogs.tsx` | one class's week: click a period and `PeriodPicker.tsx` opens beside it (type the subject, Enter or click; the class's subjects, the school's others, the usual ones not added yet, or a new one typed; list and matching in `utils/timetable.ts`: `subjectChoices`, `matchChoices`, `teacherTrouble`), fill by the program, save, publish, copy, print; asks before leaving it unsaved (another page, class or tab) |
| `components/timetable/ClassPeriodsDialog.tsx` + `utils/classWeek.ts` | **Periods per day**: a − n + for each day of the week (0 = no school), "Same on every school day", "Back to the school's periods"; the rows are made from the numbers (`withPeriods`, `rowsFor`) and only the days that differ from what the class follows anyway are sent (`PUT /timetable/class-day`); lessons in periods that go are asked about first (`LESSONS_IN_REMOVED_PERIODS`). The old "Periods & teachers" button is gone: the subjects' periods a week open from the fill when no subject has any |
| `components/timetable/PeriodPicker.tsx` | the box beside a period: search + list (keys: arrows, Enter, Escape), the period's teacher & room and Take it out when it has a lesson; HeroUI `Popover.Content` used on its own (`isOpen`, `triggerRef`), non-modal on a desktop, modal on a phone |
| `components/timetable/ClassSubjectsEditor.tsx` | **Periods & teachers** inside the week: periods a week, double periods, teacher, choices; give it to the other sections |
| `pages/school/TimetableSubjects.tsx` | `/school/timetable/subjects`: the usual subjects in one click, the school's own, archive / bring back |
| `pages/school/TimetableTeachers.tsx` + `components/timetable/TeacherDialogs.tsx` | `/school/timetable/teachers`: teachers, days off, limits, give a teacher's classes to another |
| `pages/school/TimetableTeacherWeek.tsx` | `/school/timetable/teacher/:teacherId`: one teacher's lessons across the school |
| `pages/school/TimetableRedirect.tsx` | the old addresses (`/timings`, `/class-subjects?class=&section=`, `/class/:classId/:sectionId`) lead to the right tab and class |

Where things live: `redux/api/timetableApi.ts` (one slice; a class's list and its grid are read when the page opens and not kept after it
closes, and saving puts the server's answer into the read, so a save asks for nothing again), `types/timetable.ts`, `constants/timetable.ts`,
`utils/timings.ts` (the day made from numbers, read back, the server's checks in its words), `utils/schoolWeek.ts` (the school's timings
read as one usual day + what each day does, and the week sent back), `utils/timetable.ts` (placing a subject, double periods and choices,
what can be said at once about a period), `test/timetableFixtures.ts`.

Tests: `utils/__tests__/timings.test.ts`, `schoolWeek.test.ts`, `timetable.test.ts`; `pages/school/__tests__/Timetable.test.tsx` (the tabs,
the class list and its server-side filters, the old addresses), `TimetableTimings.test.tsx` (the week: usual day, a different Saturday,
holidays, what is sent, refusals), `TimetableClassWeek.test.tsx` (painting a grid, clashes, the fill, publish, copy, subjects inside the
week, the leave-without-saving question), `components/timetable/__tests__/ClassSubjectsEditor.test.tsx`, and the subjects / teachers /
teacher's week pages. The browser journey (`j15`, real Chrome on the throwaway stack) was written for the old step pages and needs its
selectors moved to the tabs before it is run again.

## The sign-up form (onboarding), the look of the EduShiksha kit

A school admin whose school is not approved yet sees `Layouts/OnboardingLayout.tsx`: a dark-blue **side panel** (`OnboardingSidebar`: the
logo, "Onboarding Progress" with the five screens down the side, a green tick for what is done, the open one lit with its note, the school
picture and "Better Education Brighter Future" at the bottom), a light page, a white **card at the top** (`OnboardingHeader`: the school
building, the heading of the screen and one line, and on a wide screen the handwritten "Let's build a better learning journey" with the
graduation cap) and the **bell and the person** at the top right (`OnboardingUserMenu`: Sign out is in its small menu). On a phone the panel
is replaced by "Step 3 of 5" with a bar. The pictures are the login kit's SVGs in `public/images/onboarding/`; the colours are the tokens
`--onboard*` in `index.css`; the handwritten lines use the `.font-script` class (a system script font: add `@fontsource/caveat` to make it the
same everywhere).

**Five screens, three saved steps.** School Details (server step 1), Academic Year (year, boards, mediums), Class Sections (each medium's
classes) and Your Profile (step 3), then Review & Submit. The Academic Year and Class Sections screens are one server step (2): Academic Year's
Save & Continue checks its boxes and opens Class Sections without a request; Class Sections saves the whole step 2. The two share one draft in
the wizard, so going back and forth loses nothing, and a problem in the year or a board found when Class Sections is saved opens Academic Year
with the message (`constants/onboardingStages.ts` maps the screens to the steps; `components/onboarding/stage.tsx` tells the frame where the
school is).

**Class Sections** (`PlanSections.tsx`, `ClassCard.tsx`, `QuickFill.tsx`, `PlanExtras.tsx`): a bar with the academic year (press it to go back
and change it), the class range (two selects; the classes in between get a card), "N Classes Selected" with the classes listed, and **Quick
Fill** (the same sections, seats and, if wanted, the first room number: the others count up from it, one for each class that has sections);
then a pastel card per class (the colour and the mark follow the class: `constants/classTones.ts`) with its **Sections** (a stepper), **Seats
in each** and **Room No.**, and an **All Set!** card. A medium with no classes offers the usual ranges in one click. Below: the streams of
Class 11 and 12, and the school days and timing of the medium. The room is the first section's room when the school is approved (the others are
filled in later in Classes & Sections); a class with no sections has none. The server keeps it as an optional `room` on each class of a plan.

**Round 2 and 3 of the same look (after the screenshots).** There is no bell and no person at the top right: **Sign out is a small icon beside
the logo** in the dark panel (`SignOutButton`; on a phone, beside the logo on the light page). The heading card holds the building, the heading
and its line and, at its right on a wide screen, the handwritten "Let's build a better learning journey" and the cap side by side
(`HeaderTagline`), so the words never lie across the cap. Under the card is a row with two empty `slots` the frame draws (`useSlotRef` in
`stage.tsx`): a medium alone on Class Sections fills them with a portal (its academic year, class range and count at the left; Quick Fill at the
right); several mediums keep their own bar and Quick Fill on the page. The class range is one box ("Nursery to 10th", `RangePicker`) that opens
a window with the first and the last class as chips. **The buttons at the end of a screen are only the buttons** (Previous at the left, Save &
Continue at the right): no bar, no white background, nothing fixed to the window; they are at the bottom of the form. Every box of the form uses
the **soft** look (`SoftControls` in `ui/Input.tsx`: tall, white, rounded, a blue icon inside), and each part of a screen is a white card with its
icon in a soft blue square (`OnboardSection`), instead of the gold strip of the student form.

**Review & Submit** (`StepReview.tsx`) is two cards side by side (one under the other on a phone): **School and contact** (the school, its address and
contact, and who is registering it) and **Academics** (the academic year and boards, then one part for each medium with its classes, sections and
seats added up, how many classes have a room, the streams, the school days and the timing: `planFacts` in `utils/mediumPlans.ts`). Each part has
its own **Edit** that opens the screen it was filled in on (`onEdit` is given the screen's number: 1 School Details, 2 Academic Year, 3 Class
Sections, 4 Your Profile), and what was typed there is still there. Below them: the confirmation, Previous and Submit.

**An inactive class stays in its department's list.** The workspace list asks the server for `status=all` (a **Status** box above it: All classes /
Active only / Inactive only, in the address as `?status=`; Clear brings back all), so Make inactive does not make the class vanish: it stays in
its place, greyed and marked **Inactive**, stays open on the right (now the read-only view with Make active), and the header says "N inactive".
Make active returns it to a class that can be changed. (The Inactive list at the bottom of the Classes & Sections page still lists them too.)

## Themes (Settings > Appearance > Theme, `src/theme/`)

The signed-in app has a **Theme** choice at the top of Settings > Appearance, kept on this device (`edushiksha.appearance.v2`, with the accent and the
mode). It is only a look: no page, rule or request changes. A device that chose nothing starts on **Onboarding** (`INITIAL_THEME`, the royal blue
menu and orange actions of the reference pictures, 2026-11-22). The key was raised from v1 because every device had saved Classic there without
choosing it, so the new look would never have shown.

- **Classic** (a choice now; also what a saved appearance with no theme in it is): the app as it was, with its own **Accent color** and **Display mode**
  (`appearanceStyle` in `AppThemeProvider.tsx`, untouched).
- **Onboarding** (royal blue menu, `--orange` for the main actions, tinted page, white cards, soft rounded boxes; the menu's lit row is a lighter band with
  an orange bar, the top bar's small label is `kickerOf`) and **Evergreen** (the same in
  deep green): the look of the reference pictures and of the sign-up form.
  They are light only and have colours of their own (`themes.ts`: one `Palette` each, `themeStyle`), so the accent and the mode belong to Classic: the
  Settings page and the account menu show them only in Classic, and going back to Classic finds them as they were. A new look is one more entry in
  `THEMES` and `PALETTES`.
- **The reference look's parts (2026-11-22).** `bg-orange` / `text-orange` / `bg-orange-soft` (tokens `--orange*`) are for the one main action of a page: `<Button variant="accent">`
  (Save attendance, Add fee), the orange links of Add student and Collect (`components/fees/collectLink.ts`), the bar under an open tab and the menu's counts. **`components/ui/PageTabs.tsx`**
  is the tab row of a page (underline tabs with an optional count and icon, arrow keys; the caller keeps the open tab in the address): the Students page (Active students | New
  admissions | Fee overdue | Inactive, `?tab=`) and a class's work page use it. The dashboard's charts read `--chart-1..3` (`charts/palette.ts` `SERIES`): bronze, gold, slate in Classic
  (`index.css`), blue, orange, slate in the other looks (`themes.ts`). The menu's headings are each entry's `group` in `nav-config.ts`: keep the entries of one
  heading together there (a test fails if a heading would be drawn twice).
- **How a look reaches the screen.** The shell (`Layouts/MainLayout.tsx`) puts the look's tokens on itself with `data-theme`, and `useRootTheme` puts
  them on the page's root too, because a dialog or a dropdown list is drawn outside the shell (Classic puts nothing there). `ThemeScope`
  (`themeScope.tsx`) tells the boxes and the menu which look they are in; outside the shell (public pages, the sign-up form) it is Classic.
- **The menu.** `.app-sidebar` (both the desktop and the phone menu) is made deep by one rule in `index.css`: inside it the tokens `--surface`,
  `--foreground`, `--border`, `--primary`... take deep values from `--menu-from/-to/-active`, so no row of the menu was changed. The wordmark uses the
  `BrandMark` "inverse" tone.
- **The boxes.** `useControlStyle()` (`components/ui/Input.tsx`) maps the style a form asked for by the look: in Onboarding / Evergreen a plain box is
  `round` (the soft look at its own size, so toolbars and tables do not grow) and a form's tall `boxed` box is `soft` (the sign-up form's box); the
  sign-in `filled` boxes stay. Input, Textarea, Select, DateBox, ComboBox and SearchSelect all follow. The strip that starts each part of a form
  (`--gold`) takes the look's colour.
- Tests: `theme/__tests__` (storage, colours, scope, root), `components/ui/__tests__/ControlThemes.test.tsx`, `pages/settings/__tests__/Settings.test.tsx`,
  `components/layout/__tests__/SidebarTheme.test.tsx`. Not looked at in a browser by the author of the first version: check the three looks on the
  student form, a list with filters and a dialog.

## The top bar (`components/layout/Topbar.tsx`), in the look of Infinity Medisetu's (2026-11-13)

At the left the school and the page name (and the menu button on a phone). At the right, in this order: **New**, the **time and date**, the **medium**
(and the **year** when a past year can be looked at), the bell and the account menu.

- **New** (`NewMenu.tsx`): a primary button that opens a card of what can be added from anywhere, each row with an icon, its words, a line about it and
  its shortcut as two key chips: **Add student** (`Alt S`, `/school/students/new`) and **Add teacher** (`Alt T`, `/teachers/new`). The list is one
  array (`NEW_ITEMS`: label, note, route, `KeyboardEvent.code`, permission): another entry is one more line. The shortcuts work with the card closed,
  on every page of the signed-in app, by `event.code` (so a Mac's Option key and other keyboard layouts work), only with Alt alone (Shift, Ctrl or
  Command make it another shortcut), a held key is one press, and never while a dialog is open. Only what this person may add (`students.add`,
  `teachers.add`, from the Permissions page) is offered; nothing to add, or a past year open (read only): no button and no shortcut.
- **Time and date** (`HeaderClock.tsx`): "11:03 AM" over "Fri, Nov 13, 2026" in a `<time>` element, always in India's time (`Asia/Kolkata`), moving on at
  each whole minute with one timer that stops when it leaves the screen; not drawn under `md` (the old date chip is gone).
- **Dropdowns** (`HeaderMenu.tsx`: `HeaderMenu` + `MenuRow`): the medium and the year are bordered boxes (icon, what is chosen, chevron); open, a card with
  a small heading ("Switch medium", "Switch year") and a row per choice (an icon tile, the words, a tick on the one in use). Escape or a press outside closes.
  The roles (`menuitemradio`, `aria-checked`) and the box names ("Medium", "Academic year") are as before. A past year makes the year box amber.
- **The class page's arrows** (`/school-class/:id`): the arrows to the class before and after sit right beside the class name (a missing neighbour is
  a dimmed arrow, `aria-disabled`, so the pair never moves), then the class teacher's badge; they used to stand alone at the far right of the page.
- Tests: `layout/__tests__/{HeaderClock,NewMenu,Topbar,MediumSwitcher,YearSwitcher}.test.tsx`, `pages/school/__tests__/SchoolClassDetail.test.tsx`. The
  Topbar tests need `AppThemeProvider` (the account menu reads the theme), as in the app.
