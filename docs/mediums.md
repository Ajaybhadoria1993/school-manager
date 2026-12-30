# Mediums: one school, each medium on its own

A school can teach in more than one medium, for example English from 8 to 2 and Hindi from 12 to 5, or CBSE and the M.P. Board side by
side. Each one runs on its own: its own classes, students, timetable, attendance and exams. People still see one school.

## Onboarding

The form has four steps, then the platform team's check (Verification):

1. **School details**: the school (name, type, logo, size, UDISE+ code, year established), where it is (location) and how to reach it (contact).
2. **Academic year**: the year's dates, then the boards, the mediums of each, and for each medium its classes and timing.
3. **About you**: the person registering, who becomes the administrator.
4. **Review and submit**.

The API keeps the answers by topic (`steps[1]` the school, boards and year; `steps[2]` the address; `steps[3]` the person), which is what the review
pages read. The two save requests are different: `PUT /onboarding/steps/1` takes the school **and** the address (`step1Schema`),
`PUT /onboarding/steps/2` takes the academic year and the boards (`step2Schema`), so a step saves only its own answers. `missingSteps` is
judged from what is stored, not from `completedSteps`. A school that was part-way through before this change is told which step is missing
when it submits.

In step 2, under each board, every medium chosen opens its own card:

- classes from and up to, and a class per stream in 11 and 12;
- **streams**: Class 11 and 12 are never plain classes. When the range first reaches Class 11 a window asks which streams the medium runs
  (suggested: Science, Maths, Biology, Commerce, Arts, Agriculture, Home Science; or a **combination**, a stream with subjects such as
  "Commerce + Computer" or "Science + Maths", put together in the window with an editable name, or any name typed; up to 12, a name of 2 to
  30 letters, each once whatever the case). At least one is required (screen and server). A stream is a class of its own: "Class 11 Maths",
  "Class 12 Agriculture". The next year's promotion keeps a student in the same stream (`classAfter`);
- the sections and seats of every class: a card says "No section" (one section, whose name is not shown) or 2 to 4 sections, up to 200
  seats in a section (3 digits at most on screen) and a room number of up to 6 digits;
- school days and the usual day (start, period length, periods, assembly, lunch, short break), and Saturday's own timing;
- "Copy from..." starts a medium from another one's answers. It only fills the boxes: the two stay separate.

The school's logo is in step 1 (PNG, JPG or WebP, up to 500 KB, checked by its first bytes; SVG is refused because it can carry a script). It
saves on its own, as soon as a picture is chosen.

`boards[].plans[]` is checked by `onboarding/schemas/mediumPlan.schemas.ts` and saved in `Tenant.profile.boardEntries[].plans`. A school that had
saved its boards before plans existed must fill them in again before it can submit.

## How the sides work

Every record in the system already belongs to one school through `tenantId`. So each medium is simply a `Tenant`:

- the first medium is the school's own record;
- each other medium is a record with `parentTenantId` pointing to the school and `medium: { key, label }`.

Nothing else needs to know: every query of every module stays on one side. A school with one medium has no extra record at all.

**Moving between sides.** The administrator's requests carry `X-School-Medium: <side id>`. `requireAuth` (`middleware/auth.ts`) checks that
it is a side of their own school and sets `req.user.tenantId` to it for that request. Anything else is refused (403 `MEDIUM_NOT_FOUND`)
rather than ignored, so nothing is ever read or written on the wrong side. `school_admin` can open any side; a teacher or staff member only
one they work on (below). `/auth/me` and `/onboarding` use the loose guard, so they are about the school itself; `/auth/me` reads the header
only to say what the person may do on the open side. `GET /auth/me` lists the sides in `tenant.mediums`.

**In the browser.** `MediumSwitcher` in the top bar (only when there are two or more sides). `redux/slices/mediumSlice.ts` holds the open
side per tab, `baseQueryWithReauth` sends the header, and `mediumMiddleware` drops everything read so far and closes a past year that was
open. Moving goes to the dashboard, because a class open on one side means nothing on the other.

**In the school app.** The home header has the switch under the school's name (`features/side/SideSwitch.tsx`), and the More page the same choice; both only when
there are two or more sides. The names carry the branch when there is more than one. Moving reads every page and the session again, since what a person may
do can differ on the other side.

## Approval

`ReviewService.approve` calls `MediumService.setUp`:

1. the first medium's classes, sections, seats and timing are built on the school's record;
2. each other medium gets its record, its running academic year, and the same.

A failure never undoes the approval. A side that could not be made is made the next time the administrator's session is read, and the
sides that exist are left alone. A school approved from a form without plans gets its classes from its one range, as before.

## One school to the platform

- The super admin's list, counts and overview only see records with no parent.
- Suspending or reactivating the school does every side, and signs out everyone on every side.
- `to: "admins"` notifications of a side also reach the school's administrator, not the principals of the other sides.

## What is per side, and what follows from it

Staff, students, parents, the academic year, the calendar and the student and teacher field settings all belong to one side.

- A parent with children in two mediums is a guardian on each side. **Not built:** one parent-app sign-in that shows both sides.
- Next year, promotion and closing a year are done side by side.
- The bell shows the side that is open; a live notification from another side still pops up.

## One person on two sides: one login

A teacher or staff member can work on more than one medium, board or branch (2026-12-05). They have a record on each side they work on (a
`Teacher` or a `StaffMember`) pointing to the same login (`userId`), which belongs to one side (`User.tenantId`). A person who works on one
side only is as before, and two separate people remain two records with two logins. Code: `staff/services/personSides.ts`,
`teacherMedium.service.ts`, `staffMedium.service.ts`, `sidesChosen.ts`, `attendance/services/sharedPerson.ts`.

- **Adding.** Add teacher and Add staff have "Also works in" with a box for every other side (school admin only; needs "Give login access").
  The request carries `mediumIds`. A side that could not take them comes back in `notAdded`; the person is added all the same.
- **Later.** A teacher's page has the card "Teaches in", a staff member's page "Works in": `POST /staff/teachers/:id/mediums` or
  `POST /staff/members/:id/mediums`. A staff member who also teaches is added on the other side as a teacher.
- **What is copied.** Name, mobile, email, job details and role. A record there with the same mobile and no login is joined instead.
- **What stays per side.** Class teacher and other class posts, subjects, classes, timetable, limits and days off. Being class teacher on one
  side does not make them one on another: set it up there.
- **Permissions** are kept for the school and the role, so they are the same on every side. `/auth/me` answers for the open side, so My class
  follows the posts held there.
- **Attendance and leave are the person's.** Marking (self, QR scan, or the school's sheet) is copied to the other sides, and so are a leave,
  its cancellation and its decision. Added to a side later, they bring today's mark and their open leaves.
- **Moving.** `tenant.mediums` lists the sides they work on, their login's own first, only when there are two or more. The same switch in the
  top bar sends `X-School-Medium`, which `requireAuth` accepts only with an active record on that side.
- **No second login.** A login for a mobile number that already has one on another side is refused (`TEACHER_LOGIN_IN_OTHER_MEDIUM`).
- **Changes.** Name, mobile, email (and a staff member's role) changed on one side change on the others.
- **Leaving.** Leaving one side keeps the login open while they work on another. If the login belonged to the side they left, it moves to one
  where they still work. Leaving the last side closes it. Coming back on one side after leaving them all moves the login to that side.
- **Leaving asks about the other sides (2026-12-29, the owner).** Has left (teacher) and Make inactive (staff) list the other sides the person
  works on under "Also leaving", each ticked; those left ticked are left in the same step, one unticked goes on as it was. The list is
  `GET /staff/teachers/:id/works-also` or `/staff/members/:id/works-also` (`{ items: [{ id, label, mayLeave }] }`); the choice goes as `alsoLeave`
  (side ids) with `isActive: false` and nothing else, or with `deactivate` in `POST /timetable/teachers/:id/replace`. A side the asker cannot open,
  or where the person is not theirs to switch off, is shown but cannot be ticked (`mayLeave: false`; 403 if sent). Everything is checked before
  anything is changed. "Give their classes to" is for the open side only. Code: `staff/services/leaveSides.service.ts`.
- **Experience letter:** only when they have left every side (docs/letters.md).

**Not built:** choosing boards in the bulk upload; photo and documents stay on the login's own side.

## Promotion and streams

`classAfter` (`students/classNumber.ts`): Class 11 Science moves up to Class 12 Science even though Class 11 Commerce stands right after it.
Class 12 has nowhere to go. Class 10 goes to the first stream of Class 11, and the school can change it on the promotion list.

## Branches: one school at more than one address

A school can have up to 3 branches (`MAX_OTHER_BRANCHES` = 2 more than the first). Each branch has its own name, address, contact, UDISE+ code,
boards, mediums, classes and timing. The school's name, type, logo, size and the academic year are shared by all of them. One administrator runs
every branch.

Branch names are optional everywhere: one left empty is "Branch 1", "Branch 2" (`defaultBranchName`); a typed one has 2 letters or more, and no two
branches share one.

**Onboarding.** School Details has one line of Basics: the logo, the school's name, its type (Private to begin with) and "How many branches?" (1, 2 or
3; 1 to begin with). With two or more, a tab per branch holds its name, Location, Contact and UDISE+ code. A new branch starts with the first
branch's phone, website, state, division, district and city; its name, street, area and PIN code are left to fill in. The division is required, and
every branch has the school's one email (the one it signed up with): shown disabled, and the server sets it whatever is sent.
Academic Year (one year for all) and Class Sections have the same tabs for each branch's boards and each medium's classes. A tab with something to
fix gets a red dot and opens on Save.

- Stored: the first branch is the school's own fields (`address`, `contactPhone`, `profile.udiseCode`, `profile.boardEntries`) plus
  `profile.branchName`. The others are `profile.otherBranches[]` (`key`, `name`, `address`, contact, `udiseCode`, `boardEntries`).
- `PUT /onboarding/steps/1` takes `branchName` and `branches[]` (a branch the form has just added has no `key`; the server gives it one, and a
  branch keeps its boards by its key when it is renamed). Adding a branch takes step 2 off the done list, because the new branch has no boards.
- `PUT /onboarding/steps/2` takes `branchBoards: [{ key, boards }]`, one for every saved branch. Anything else is refused with 409
  `BRANCHES_CHANGED`.
- The read model: `steps[2].branchName`, `steps[2].branches[]` (named like step 1's boxes), `steps[1].branchBoards[]`.

**Approval.** `MediumService.setUp` makes a side for every medium of every branch. A first-branch side keeps its old key (`cbse|english`); another
branch's side starts with the branch key (`b1a2:cbse|english`). Every side carries `branch: { key, name }` (`"main"` for the first branch). A side of
another branch takes that branch's address, contact and UDISE+ code. Two branches with one medium each are two sides as well.

**Board names.** With several branches, every medium is named with its board ("ICSE · English Medium"), even a branch on one board: on Class
Sections, the review, Add a branch, and the side labels after approval.

**Top bar.** `tenant.mediums[]` carries `branch: { key, name, address }` on each side. `BranchSwitcher` shows the open branch: the address shows when
the pointer rests on the box, and under each name in the list. Moving to a branch opens its first medium on the dashboard. `MediumSwitcher` lists
only the open branch's mediums, and only when there are two. It is still `X-School-Medium`, nothing new on the server.

**Other places.** `sidesOfSchool` labels a side "Palasia · English Medium", so messages and the teacher's "Teaches in" card name the branch. Settings
> School details changes the name, type and size on every side, but the address and contact only on the first branch's sides.
**After approval (Settings > School details).** With more than one branch, the tab has a tab per branch; it opens on the branch chosen in the top
bar.
- The first tab is the school's own details. Its "Branch name" box renames the first branch: `PUT /onboarding/profile` takes `branchName`
  (`profileSchema`), which updates `profile.branchName` and `branch.name` on the first branch's sides.
- Every other tab is that branch's name, address, contact and UDISE+ code, saved on its own: `PUT /onboarding/branches/:key`
  (`branchPlaceSchema`). It changes the school's list and every side of that branch. 404 `BRANCH_NOT_FOUND` for a key that is not this
  school's, 409 `BRANCH_NAME_TAKEN` (under `branchName`) for a name another branch has.
- **Add a branch** (`/settings/branches/new`, `pages/settings/AddBranch.tsx`) asks the new branch's name, address, contact and UDISE+ code, its
  boards and mediums, and each medium's classes and timing. Phone, website, state, division, district and city begin as the first branch's
  (`SHARED_WITH_FIRST` in `utils/branches.ts`, the same in onboarding). The first time, it also asks the name of the branch the school has
  (`mainBranchName`). `POST /onboarding/branches` (`addBranchSchema`) pushes it onto `profile.otherBranches` and calls
  `MediumService.branchAdded`. That tags the first branch's records `branch: main`, gives the school's record its side name if it had one medium,
  and makes the new sides. A side made after approval starts in the school's **running** year (`addMissingSides` takes the active year
  before the sign-up one). The answer carries `sideId`, the new branch's first side. Three branches at most (409 `LIMIT_REACHED`, checked again
  by the write itself).

**Not built:** removing a branch, and a principal login for each branch (on hold, 2026-11-29). For now one administrator runs every branch. The
plan for later: inside a branch, the administrator adds a Principal (and other staff) there, and gives them admin-like rights from Permissions.
