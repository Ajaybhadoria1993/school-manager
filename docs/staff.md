# Staff: people who work for the school without teaching

Built 2026-11-07; **changed 2026-11-08 (the user): the school makes the username and the password, there is no invitation email for staff.**
Backend: `backend/src/main/staff` (the `StaffMember` record, next to the Teacher) and `backend/src/main/users` (new roles). Frontend: **Staff** in the
menu (`/staff`, `pages/staff/`, `components/staff/`).

The user asked for it like Infinity Medisetu's *add a doctor / reception / lab / pharmacy*: the school fills the details, picks a **role** and makes
the person a **username and a password** (exactly as it does for a teacher or a parent); the person signs in with those. **The email link system stays
for the school admin only** (the platform's invitation and the confirmation of a school registered from the sign-in page: `school_invite`,
`school_signup`, `AcceptInviteService`, `/accept-invite`). Staff have no invitation, no accept page and no "forgot password" link. More roles will
come later, one line each (see "Adding a role").

## Logins since 2026-11-26: the email and an invitation (replaces the username and password below)

The user asked (2026-11-26) for the same as the school admin: no username or password made by the school. Everything in `docs/teachers.md` >
"Logins since 2026-11-26" holds for staff too:

* **Add staff** has a **Give login access** box under the email (**ticked to start with** since 2026-11-29). Ticked, the email is needed; the person is added
  *Active* with a **Pending** login (their email) and an emailed invitation; the page shows where it went. Unticked: no login (the email is
  only a contact). A person who also teaches is a Teacher of the school at once, **with or without a login** (before, only with one).
* **Staff list:** a **Login** column (No login / Pending / Active / Closed, with the email under the name) and one button for it per person:
  **Give login access** (asks the email when they have none), **Resend invitation** (Pending), **Send password link** (Active). None for an inactive
  person. **Make inactive / Make active** works with or without a login now; **Remove** only for a person with no login. The Username and New
  password buttons are gone.
* The person opens the link (`/set-password`), chooses a password and signs in with the email; **Forgot password** works for every staff
  role (`SCHOOL_SET_PASSWORD` is only `parent` now). A login whose role is a teacher's links their Teacher record to it.
* **The email changes only until the password is set** (2026-11-30, as for teachers: `docs/teachers.md`): after that it cannot be changed on Change
  staff or in the Send password link window (409 `LOGIN_EMAIL_LOCKED`; the box is off). For another email the **school admin** uses **Reset login**
  on the Staff list (2026-12-01, `POST /members/:id/login/reset` `{ email }`): same account and records, new invitation, Pending again.
* **API:** `POST /members` `{ …, giveLogin?: true }` (then `email` needed) → the person + `invite`; `POST /members/:id/login` `{ email? }` = give /
  resend / password link (409 `INVALID_STATE` for an inactive person, `LOGIN_EMAIL_TAKEN`, `LOGIN_EMAIL_LOCKED`, `EMAIL_IN_USE`); `login` is
  `{ username, email, isActive, pending }`. `POST /members/:id/reset-password` and `PATCH /members/:id/login` are gone (404). Older logins
  (username and password) keep working.

The sections below are the version of 2026-11-08 to 2026-11-25.

## What the school does

1. **Staff** (menu, Overview group, after Attendance; school admin and principal only) lists everyone: name, **the username they sign in with**, role,
   designation, mobile and a status pill. Tabs **All / Active / No login / Inactive** with the count of each (counts do not change with the filter;
   the **No login** tab is there only while somebody has none), a Role dropdown and a search (name, **username**, mobile, email, employee code). Every
   tab, role and search is one request answered by the server.
2. **Add staff** (`/staff/new`) is one page of four cards, like Add teacher but without steps, **in this order**: **Staff member** (name, date of birth
   with the age it makes under it, gender, mobile, **email, optional**: only a contact and a second way to sign in), **Address**, **Role** (the role;
   for *Other* a **Role name** box; the *Also a teacher* switch with the subjects they teach; designation; employee code; joining date) and **Login**
   (**username** and **password**). The role's one-line description shows once chosen. The username follows the name (`asha.rao_41`) until it is
   typed, is checked free on the whole platform as it is typed (a taken one made from the name is swapped for a free one; a taken one that was
   typed says so with free ones to click and blocks the button); the password is already made (10 characters, typed or made again with the
   button in the box). Required: role, name, username, password (and the role's name for Other). **Add staff** adds the person *Active* with the
   login, and the page shows **the username and the password once** (`CredentialsCard`: copy as a message to send; "cannot be seen again after
   you leave this page"). **Add another** gives a clean form with a new password.
**The person's page** (`/staff/:id`, `pages/staff/StaffDetail.tsx`, 2026-12-21, like a teacher's): a click on the row or the name opens it, for
anyone with `staff.view`: Personal, Job and Login cards, the documents at the right, **Change** and **Make inactive / Make active** at the top.
Saving the change form comes back to it.

**The list** (2026-12-21) is laid out like Teachers: four cards (Staff, Also teach, Without login, Inactive; `counts` and `summary` of
`GET /staff/members`), the tabs **Active staff** and **Inactive** (**No login** only while somebody is), the search with Role; a row says the contact, role, designation, joining date and login (no gender, birth day or address: those are on the person's page), with one pencil on the
row. Documents, login buttons and Make inactive / active are on the person's page, not on the row.

3. On the list, per person: **Change** (`/staff/:id/edit`, the same boxes without the Login card; the **email can be changed or emptied**),
   **Username** (change it; the password and the sessions stay), **New password** (the school makes it, shown once; the old one stops and every
   session ends), **Make inactive** (asks; the login closes at once) and **Make active** (asks, and its box must be ticked: 2026-11-29). The windows are the ones the parents' logins use
   (`components/logins/LoginDialogs.tsx`).
4. **A person with no login yet** is one added before 2026-11-08 (they were *Invited*; the pill and the tab now say **No login**). They get **Make a
   login** (a username from the name and a password already made, same checks) or **Remove** (asks; only a person with no login can be removed: one
   with a login is made inactive instead).

What a staff member sees when signed in (they sign in with the **username and password** on the usual sign-in page; the email works too if the school
gave one):

| Role | Menu | Home |
| --- | --- | --- |
| Principal | the school admin's pages, Staff included (an existing role) | school dashboard |
| Accountant | what the school's modules list for it (existing role; no module of its own yet) | school dashboard |
| Receptionist, Management, **every other kind** (vice principal, librarian, driver... and Other) | **Dashboard** and **Calendar** | `StaffHome`: greeting + "About you" (name, **their own title**, **username**, email only if there is one, school) |
| **Also a teacher** (any role except Principal) | a teacher's, plus what their role's permissions give (docs/permissions.md) | the teacher's home (My classes...) |

A module is opened to a role by adding the role to **that module's own list** (`requireRole(...)` on its routes and `roles` in
`nav-config.ts`). Nothing else changes.

## Roles, Other, and "Also a teacher"

## Main admin and the people who run the school (2026-12-20)

- One **main admin** per school (the account that did onboarding). Whatever their own post, they are above every post: they add Owner, Chairman,
  Director, Principal and Vice principal, as many of each as they like. Among the others the old rule stays: only someone above adds or changes.
- Making a Staff-list person inactive or active, or removing one with no login, is the main admin's and whoever has `staff.status`, from the Teacher page too.
  For the people who run the school (Owner to Vice principal) it stays **the main admin's alone** (`ONLY_ADMIN`). Nobody does it to their own record.
- Switching *Also a teacher* on or off for a person already on the Staff list needs `staff.teaching` (the admin has it). (Add staff and Add teacher for a new person follow `staff.add` / `teachers.add`.)
- A new role change request is emailed to every super admin, and *Role changes* in their menu shows how many wait.
- The admin's own post (`User.designation`) is **not edited by them**: `POST /role-change { role, reason }`; the super admin lists
  `GET /tenants/role-changes` and approves or rejects (`main/roleChange`). Before the school is approved, onboarding still chooses it freely.
- A teacher who is one of the people who run the school is changed from the Teacher page only by someone above them, as on the Staff page
  (details, login, photo, resume, documents, bus: `teacherFromAbove`).
- On the Teacher page a Staff-list person without a teacher login shows "See the Staff page" and no Give login access (`onStaff`).
- Adding a post above the admin's own asks first; the admin may send the request for their own role in the same step.
- When more than one holds a post, the Staff list, the person's session and their profile say "Director 2 of 3" (`staff/services/leaderPosts.ts`).

- **19 roles** (`STAFF_MEMBER_ROLES`): Principal, Vice principal, Accountant, Receptionist, Management, Coordinator, Clerk / office staff, Librarian,
  Lab assistant, Counsellor, Nurse, IT / computer support, Transport manager (called Transport in-charge until 2026-11-29; it starts with the transport
  permissions, docs/transport.md), Driver, Security guard, Peon / attendant, Housekeeping, Hostel warden,
  **Other**. Each has `login`: the *User* role the person signs in with. Principal, Accountant, Receptionist and Management keep their own; **every other
  kind signs in as the plain `staff` role** (Dashboard + Calendar, same as receptionist/management: `SCHOOL_PEOPLE` and the menu list it).
  No kind has more than that until a module opens to it, so a **Vice principal has no admin powers**: pick Principal for that.
- **Other**: the school writes the role's name (`roleOther`, up to 40 letters, required for Other and dropped for every other role). It is the role's
  label everywhere (list, filter, the title under the person's name).
- **The title shown** is `User.roleLabel` (set when the login is made and when their role changes); `PublicUser.roleLabel` carries it, the top bar,
  the menu and `StaffHome` show it before the role's own name. A plain `staff` login would otherwise only read "Staff".
- **Also a teacher** (`alsoTeacher`, `subjectIds` on the `StaffMember`): checked **before anything is made** (room for one more teacher, the subjects
  are this school's, no other **teacher** has the mobile or the employee code: 409/400 with the box named, and nothing is left behind). With the
  login, a `Teacher` of the school is made from their details (`teacherId` on the staff record), with the subjects as what they can teach.
  `StaffTeacher` (`staff/services/staffTeacher.service.ts`).
  - The login's role is `loginRoleOf(role, alsoTeacher)`: **a teacher's** (My classes, class work, exams, self check-in), because those pages test
    `role === "teacher"` in about twenty places. The staff role stays on the record and as the title (`roleLabel`).
  - **Only the Principal keeps their own login** (since 2026-11-26; before, the Accountant too): they are a Teacher of the school (classes and
    periods can be given to them) **without a teacher login** (the Teacher is not linked to the login). Changing a person between that role and
    another moves the teacher login with it.
  - *Also a teacher* can be switched **on** later (they become a teacher at once, sessions end, they sign in as one) and, since 2026-12-20,
    **off again**, both **by the main admin or whoever has `staff.teaching`** (`PERMISSION_DENIED` for others; the switch is locked for them). Switching off: the web asks first, their classes and timetable
    periods are left without a teacher (as when a teacher leaves), the login is the staff role's again and they are off the Teacher list, payroll
    and letters as a teacher. The Teacher record is kept (`StaffMember.formerTeacherId`, its mobile, email and code cleared), cannot be brought
    back from the Teacher page (`STOPPED_TEACHING`) and is used again when the switch goes back on. Refused while their login teaches on another
    board / branch (`TEACHES_ELSEWHERE`: mark them left there first). Details, mobile, code, subjects
    changed in Staff reach the Teacher record (**one way**: a change on the Teacher page does not come back).
  - **On and off go together**: Make inactive / active in Staff does the same to the Teacher (classes given to them do not stop it: they have no teacher
    then, docs/teachers.md); made inactive on the Teacher page, they show Inactive in Staff too.

## The school's own fields (Staff > Manage fields, 2026-12-21)

The way Teacher > Manage fields works, without an Excel (staff are not uploaded or exported). Save goes back to the Staff list. Web `/staff/fields`, permission
**`staff.settings`**, one document per school (`StaffSettings`).

- **Usual details** (gender, date of birth, email, house and street, city, state, PIN code, designation, employee code, joining date): each
  is optional (the default), **mandatory** or **not asked**. Name, mobile number and role are always asked.
- **Own fields** (PAN number, blood group...): text, number, date, list or yes / no; answers are kept in `StaffMember.custom`. A deleted
  field's answers stay in the records, unseen.
- Add staff (web and app), Change staff (web) and the person's page follow it. A detail not asked has no box; on the person's page it shows
  only if it was filled in before. The email box stays while a login is being given.
- The server holds a mandatory detail only when it is **sent** (`GET` / `PUT /members/settings`; `custom` on `POST` / `PATCH /members`): a
  quick add with only a name, role and mobile (a driver's app login) is not held to the rest.

## API (all under `/api/v1/staff`, school admin and principal)

| Method + path | What |
| --- | --- |
| `GET /members?status=all\|active\|invited\|inactive&role=&search=` | the list sorted by name, with `counts` of each status (`invited` = no login yet); each person has `login: {username, isActive} \| null` |
| `POST /members` | `{name, role, roleOther? (needed for other), login: {username, password}, email?, mobile?, gender?, dateOfBirth?, address?, designation?, employeeCode?, joiningDate?, alsoTeacher?, subjectIds?}` → 201 the person (*Active*, with `login`, `roleLabel`, `roleOther`, `alsoTeacher`, `isTeacher`, `subjectIds`) |
| `GET /members/:id` | one person |
| `PATCH /members/:id` | details, **email** (`null` empties it), role, `alsoTeacher` / `subjectIds`; `isActive` only for a person with a login (409 `STAFF_HAS_NO_LOGIN` otherwise) |
| `POST /members/:id/login` | `{username, password}` for a person with none → 201 (409 `STAFF_HAS_LOGIN` if they have one) |
| `POST /members/:id/reset-password` | `{password}`: the old one stops and their sessions end (409 `STAFF_HAS_NO_LOGIN`) |
| `PATCH /members/:id/login` | `{username}`: the password and the sessions stay |
| `DELETE /members/:id` | takes away a person **with no login** (409 `INVALID_STATE` for one with a login) |
| `GET /usernames/check?username=` | the check Add teacher already uses (free on the whole platform, with free suggestions) |

A refused username is `409 USERNAME_TAKEN` with `details[0].path = "login.username"` (under the Username box); a refused email is `409 EMAIL_IN_USE`
(another staff member) or `LOGIN_EMAIL_TAKEN` (a login somewhere) under the email box. Gone with this change: `POST /members/:id/resend-invite`, the
`staff_invite` AuthToken type, `staffId` on AuthToken, the staff branch of `AcceptInviteService`, the `staffInvite` email template.

## Rules and decisions

- **Roles today** (`STAFF_MEMBER_ROLES`, `backend/src/main/staff/constants.ts`; same list in `FrontEnd-React/src/constants/staffMembers.ts`):
  the 19 above. `receptionist`, `management` and `staff` are in `USER_ROLES`.
- **Adding a role later**: one entry in the backend list (with its `login`) and one in the frontend list; a kind that signs in as plain `staff` needs
  nothing else. Only a kind with pages of its own needs `USER_ROLES` / `UserRole`, a label in `ROLE_LABELS` (`nav-config.ts`) and a place in the lists of
  the modules it may open. The form, the list and the filters follow.
- **The school makes the login with the person** (`TeacherLogin.create(tenantId, person, login, { role, roleLabel })`, the same service as teachers and
  parents). The username is unique on the whole platform; the password follows the platform's rules and is stored only as a hash.
- **The email is optional.** One that is given must be an email, is lower-cased, is unique among this school's staff (partial unique index
  `one_staff_member_per_email`) and must not already be somebody's login anywhere. It is a contact and a second way to sign in.
- **No forgot-password email for any login the school makes**: `SCHOOL_SET_PASSWORD` in `password.service.ts` is teacher, parent, principal, accountant,
  receptionist, management and staff. Only the school changes their password (New password). The school admin keeps the email reset.
- **Role change** updates the User's role and title and ends their sessions (they sign in again with the new one). Name and mobile are kept in step with
  the User.
- **Inactive** closes the login at once (a request with an old token is refused 403) and keeps the record; active opens it again.
- **Employee code** is unique per school (409 `STAFF_CODE_EXISTS`). Up to 200 staff members per school (`LIMIT_REACHED`). Age 18 to 75 when a date of
  birth is given.
- **Added before 2026-11-08** (invited by email): the record stays, with `status: "invited"` and no login. Their old link no longer works (the staff
  invitation is gone). The school makes them a login (**Make a login**) or removes them. `acceptedAt` is no longer kept.
- Tenant-isolated: `StaffMember` is on `YEAR_FREE_MODELS` (the same person every year) and has its own isolation spec (all the routes above are probed).

## Not built (ask if wanted)

- The pages a receptionist or the management would use (admissions, visitors, reports): they see the dashboard and the calendar only.
- A staff detail page. (The permissions screen exists since 2026-11-10: see docs/permissions.md; Add staff does not show the role's permissions yet.)
- Bulk upload / export of staff, own fields for staff (teachers have both).
- A second role for the same login: a Principal who teaches has no "My classes" (they would need a login that is both: about twenty
  `role === "teacher"` checks to open up); switching *Also a teacher* off after they teach; a change on the Teacher page reaching the Staff record.
- Staff changing their own password (only the school does, as for teachers and parents).
- Attendance of staff other than teachers.

## Tests

- Backend: `staff/__tests__/staffMembers.test.ts` (19: adding with a login, the list, a person who works here, a person with no login yet),
  `staffRoles.test.ts` (18: the roles, Other, what each signs in as, no forgot-link, who also teaches), `staffMembers.isolation.test.ts`,
  `tenants/__tests__/modelRegistry.test.ts`; `auth/__tests__/auth.test.ts` (the forgot-password tests now use the school admin).
- Frontend: `utils/__tests__/staffMembers.test.ts`, `pages/staff/__tests__/{StaffDirectory,StaffAdd,StaffEdit}.test.tsx`,
  `pages/auth/__tests__/AcceptInvite.test.tsx` (now the school admin's invitation and confirmation only), `pages/dashboard/__tests__/Dashboard.test.tsx`
  (staff home), `components/layout/__tests__/navConfig.test.ts`.
- The school's own fields: backend `staff/__tests__/staffFields.test.ts`, web `pages/staff/__tests__/StaffFields.test.tsx`, app
  `__tests__/addstaff.test.tsx`.
