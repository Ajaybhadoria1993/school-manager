# Attendance (menu entry under Teacher), asked 2026-11-06

The user (Hinglish, summarised): a new menu entry **Attendance** under **Teacher**, with three tabs: **Student**, **Teacher** and **Staff** (Staff is
"coming"). **Student**: filters in every way: every class by name; click a class (or a section of it) and the list of its students comes, with who
was present and who was absent. When a child does not come, the teacher takes the attendance and may give a **reason**. The school admin can see
**any class's** attendance, today's or from earlier, with a **date filter** (May to November, say), **this month to start with**. **Teacher**: nobody takes
it: the teacher **marks themselves present in the app**, so the sheet says Present; a teacher who does not is **Absent when school time ends**; as soon as
they mark, the details come to the school's sheet: **when, at what time, a log**: not only Present or Absent, **the time matters**.

## The pages (`/attendance/students`, `/attendance/teachers`, `/attendance/staff`; `pages/attendance/`)

Menu: one **Attendance** row right under **Teacher** (school admin, principal; `nav-config.ts`, `submenu: "Attendance"`) that opens **Student**, **Teacher** and **Staff** nested
under it. They are three pages, no tabs (2026-11-10, user: "yaha attendance me bhi karo, click karne par 3 tab rahen", the same as Timetable; until then they were the three tabs
of one page). The top bar and each page's title say *Student / Teacher / Staff attendance*, because the menu's short words repeat the Teacher and Staff entries. `/attendance` and
the old `?tab=` addresses go to the right page with their filters (`AttendanceRedirect.tsx`), so old notifications and bookmarks still work.

* **Student** (`components/attendance/StudentAttendance.tsx`): chips with every class by name (the first is picked to start with); a class with sections
  shows **All sections, A, B...** under them. Then the **From / To** boxes and **Today, This month (default), Last month, Last 3 months**
  (`RangeFilter`; `utils/attendance.ts rangePresets`). Four numbers (Students, Attendance %, Absent, Late), then the table: roll, student, **a column for each
  day up to a month** (P present, A absent, L late, Lv leave; a dot on a mark that has a **reason**; a day nobody took is empty and its heading says
  "attendance not taken"; a holiday's heading says which), then the child's counts and %. **A longer range shows the counts only.** A child's name opens a window
  with their counts and each day they were not Present with the **reason**. Everything picked is kept in the address (`class`, `section`, `from`, `to`).
  **Redone 2026-11-16 (the user's reference pictures, a layout not a copy):** the Student page opens on **This week** (Monday to Saturday; a Sunday belongs to the
  week before) and the buttons are Today, This week, Last week, This month, Last month, Last 3 months (`RangeFilter weeks`, `rangePresets(today, true)`; the Teacher
  page keeps the month and has no week buttons). Class, Section and Date Range are **one "Filters" card** with a blue **Take attendance** button at the end of the last
  row. Tiles say Total Students / Attendance Rate / Absent / Late. A range of **7 days or less is the register** (`isWeekRange`): round P/A/L marks, an **Admission No.**
  column (always) and a **Remarks** column (the reasons given when attendance was taken, read only; typing a remark from this page is NOT built). **Today's column is
  tinted** (`aria-current="date"`). The children come **in pages of 12/24/48** (`StudentPager`, cut on the screen: one read for the class, paging asks the server nothing;
  the tiles and the day's two sides are of the whole class). **A day's heading (a day attendance was taken) is a button** that opens `DaySplitDialog`: that day in two sides,
  **Present** (late is tagged Late) and **Absent** (leave is tagged Leave, with the reason); `utils/attendance.ts daySplit`. No server change.
  **Second round, same day (the third reference picture):** the Filters card is compact (chips 36px, From/To 192px, `RangeFilter compact`) so Class, Section and
  "Date Range + presets + Take attendance" are one line each on a wide screen. The register shows **the whole week, Monday to Saturday**: the server stops at today, so
  `weekColumns` adds the days after it as `coming` columns (heading "Wed 18 Nov, coming", no button, nothing marked); a week that is over or a month gets none. Today's
  column is **outlined** (heading to last row). A child with **no roll number** shows the place in the list (continues over pages). The pages have **no Rows per page box**
  (`StudentPager` without `onLimit`; a fixed 12 a page).
  **Third round (the reference's top, one step at a time):** the page has **no big title of its own** (the top bar names it): it starts with the round arrow and
  "Dashboard > Student attendance" (`PageBackNav`; the h1 stays as `sr-only`). "Not taken today" is `NotTakenStrip.tsx`: one row of classes; when the row is too
  full (measured, `ResizeObserver`) a chevron at the end opens the rest. The Filters card is compact: `DateBox compact` (36px, no clear button), presets 32px, Take attendance a
  plain blue button without an icon. Seen in a real Chrome (headless, stub API) at 1817px wide: Class chips, Section chips and "Date Range + presets + Take attendance"
  are each ONE line. **Fourth round (his screenshot at ~125% zoom, a 1217px card):** chips 12.5px / 8px padding, label column 72px, From/To 192px, so all 16 Class chips
  and "Date Range + presets + Take attendance" are one line there; the one-line rule (`flex-nowrap` + `overflow-x-auto`) starts at **1420px wide** (`min-[1420px]:`), below
  it the rows wrap (a half-cut chip looked worse than a second line).
  **Fifth round (the reference's table):** the register and its pages are ONE card (`<section aria-label="Attendance register">`), the pages in a footer line
  ("Showing 1 to 12 of 47 students" left; `StudentPager compact`: **Page**, previous, numbers, next, **Last page** »). Header on white ("Student Name"), tallies centred in
  green / red / orange / blue, a faint line between the days, fuller round marks in a week (`MARK.strong`), **Remarks in a box** (the week's reasons, or a dash; still read
  only). **Sixth round (2026-11-17, "only what is needed: did the child come or not"): the Remarks column is GONE** (the reasons are in the hover of a mark and in a child's
  window), **so are the Late and Leave columns and the Late tile.** The page shows two answers, not four (`cameToSchool`: present + late = came, absent + leave = did not):
  a mark is a **P** or an **A** (the true word and the reason stay in its hover), the counts are **Present, Absent and %** (late counts as there, leave as not there), the tiles
  are Total Students / Present / Absent / Attendance Rate. **While attendance has not been taken on any of the days there are no zeros:** no counts columns, the tiles say "-",
  and one line says "Attendance has not been taken for these days yet"; a child with no mark among children who have shows a dash. The section letter beside a name shows only for a
  class with two sections or more.
  **Seventh round (2026-11-17): MARKING from the register.** In a week's register (7 days or less) a cell with no mark on a day up to today (not a holiday, not a Sunday, not a
  day that has not come) says **"Not taken"**; for the class teacher (see the eighth round: not the school) a click on it, or on a P / A, opens **Present / Absent**
  (`MarkMenu.tsx`, a HeroUI `Popover.Content` anchored to the cell) and the choice saves at once: `PUT /api/v1/classroom/attendance/student { studentId, date, status }`
  (`AttendanceService.markStudent`, the class teacher of the child's class only since the eighth round below, not the future, not a holiday). **Only that child's mark is written** (the
  user chose this over "the rest of the class becomes Present"): the day it makes is `partial` (`AttendanceDay.partial`), which counts as NOT taken for the principal's "Not taken
  today" list and makes the class teacher's sheet open unsaved (with the school's marks in it) until every child has a mark or the sheet is saved (`partial` is then false).
  Late counts as Present, so choosing Present on a late child sends nothing; Late and Leave are not choices here. The child's parent hears "was absent" once; staff are not told
  (`Notify.studentMarkedAbsent`). After a save the register, the warning and the class sheet (other slice, `classroomApi` "Attendance" tag) read again. Month ranges stay read only.
  **Eighth round (2026-11-17, the rule changed): ONLY THE CLASS TEACHER TAKES ATTENDANCE; the school (admin, principal, staff) ONLY LOOKS.** Backend
  (`AttendanceService`): `assertSees` (class teacher of the class, or the school: reads the day's sheet and the register) and `assertMarks` (the class teacher of THAT class or
  section only: `PUT /classroom/attendance` and `PUT /classroom/attendance/student` answer 403 `NOT_CLASS_TEACHER` to everyone else, whatever permission they have); the
  permission `attendance.mark` is now offered to teachers only (not to staff kinds on the Permissions page). The class teacher reads their class's register at
  `GET /classroom/attendance/register?classId&sectionId(id|none, never all)&from&to` (the same sheet as `GET /attendance/students`). Frontend: Attendance > Student
  (`<StudentAttendance />`) has **no click to mark and no Take attendance button** for anyone; "Not taken" is still read there. The class teacher's class page (`/class-work/:id`,
  Attendance tab) shows **the register for their one class (`<StudentAttendance unit canMark />`: no class or section to pick, only the days) above the old day sheet**
  (`AttendancePanel canMark`); the school's view of the tab is the sheet with the marks fixed. **The marking sheet (2026-11-22, the reference pictures):** a search for a child (name, roll or admission number; it only decides who is on screen), **Mark all present** (everyone Present except a child on an approved Leave; the notes go) and **Reset** (back to what the day was when opened) for the class teacher (both ask first when marks were made, and so does **Absent**, tapped or changed to another mark; 2027-01-01, the owner; web and app), four short buttons per child **P / A / L / Lv** (a solid colour when lit; the radio's name is still the full word), the note box for Absent / Late, and at the side **Today's summary**: a ring (`AttendanceDonut`: the percentage of the class that came, late counted as there), the four counts and the one orange **Save attendance**. Nothing about the server changed. The mark mutation and the register query live in `classroomApi` (tag "Attendance",
  so the register, the sheet and a save refresh each other). A teacher who is not the class teacher has no Attendance tab.
  **2026-12-01 (the owner: "upar alag hi chal raha hai, upar wala section hatao"): the class teacher's Attendance tab is ONE thing.** The
  week register above the sheet is gone from `/class-work/:id` (and with it marking one child from a cell: `MarkMenu`, the register read and
  the single mark in `classroomApi`; the two server routes stay). On top is one filter on the page itself, no card: the day with its arrows
  and **Today** (`DayStepper`, no day after today); below it the sheet. A day not saved says **Not saved yet** beside Save. The school's
  register (`/attendance/students/register`) is unchanged. The seventh and eighth rounds above describe the register as it was.
  This week stays the default; the Filters are how he looks at any other days. The table is `border-separate`, so today's column can have **round corners**: its outline needs `!` colours (`border-x-primary/60!`), because `index.css` sets
  `* { border-color }` unlayered and beats every Tailwind border colour. Seen in a headless Chrome at 1498px.

  **Ninth round (2026-11-23, the "Mark attendance" reference again: "Student attendance ko aisa banao, admin sirf dekh sakta hai, Save mat dikhana"):
  Attendance > Student (`/attendance/students`) is now ONE DAY OF ONE CLASS, not the register.** `pages/attendance/StudentAttendance.tsx` -> `components/attendance/StudentDayAttendance.tsx`:
  a **Date** box (with **Today** / **Yesterday** under it, except while a year that is over is open), a **Class** box and (only for a class with two or more sections) a **Section** box at the top right, kept in the address (`class`, `section`, `date`, so an
  old link with a class still opens it), the "Not taken today" strip above them (a click opens that class for today), and a **Register** link. Under them the school's own
  `AttendancePanel` (`date` given, `title` = the chip's name, "Class 5A"; `canMark` false): one card with "Class 5A · 32 students", **"Class teacher: Mrs. Sunita Rao"** (new
  `classTeacher` in `GET /classroom/attendance`, one extra read in the same request), a search, then every child as a line: roll number (`01`), photo, name and admission number,
  the four marks P / A / L / Lv (fixed), and a note; at the side **Today's summary** (ring + the four counts). **Nothing to save**: no Save, no Mark all present, no Reset, and no
  SMS / WhatsApp / draft controls (the server has none). **Leave:** a child on leave has Lv lit and the words **On leave** beside it (in the note column; a reason, when there
  is one, after it); in the ring and the counts it is its own line (the percentage still counts it as not there, `cameToSchool`). An absence with no reason says **Not informed**.
  **A day nobody took is never shown as everyone Present** (the server's Present is only where a day starts): when `saved` is false the school sees no mark lit, the ring says
  "Not taken", the counts are "–" and a child with an approved leave shows no "On leave" either (leave is a mark once the class teacher has taken the day); a **Sunday** nobody took
  says "Sunday: no school" and a holiday says "Holiday: ...". This is the school's view of a class's day anywhere (`/class-work/:id` too). While a year that is over is open the page
  opens on that year's last day and does not ask who has not taken today's attendance.
  **The old register (this week, a month, a range, the per-child percentage, a name opening its days, the day split) is unchanged and lives at `/attendance/students/register`**
  (`pages/attendance/StudentRegister.tsx`, same `attendance.view` permission; trail Dashboard > Student attendance > Register); the class teacher's own register above the sheet in
  `/class-work/:id` is the same component. The sidebar's Student row stays lit on both addresses.
* **Teacher** (`TeacherAttendance.tsx`): the same range filter and four numbers (Teachers, Present, Late, Absent). **Today** (one day) = each teacher's
  status, **the time they came** and **how late**, and when school starts; more days = a column for each day (P, L, A, H holiday, – off, ? no login) and the
  counts. A teacher's name opens a window: each working day with its status, **time**, how late, and the **log** ("Marked present at 8:42 AM by Meena Singh").
  The sheet **reads again by itself** when a teacher marks (socket event `attendance:teacher`, a quiet push to the school's admins: no bell line, no toast).
* **Staff**: "Staff attendance is coming soon".

## A teacher marks themselves present

The teacher's home has a card **My attendance** (`components/dashboard/MyAttendanceCard.tsx`): today, whether it is marked, the school's hours, and one button
**I am present** (a window then says the time, and how late). The server keeps the exact moment.

* `POST /api/v1/attendance/teachers/me/present` (teachers only): **201** when it makes the mark, **200** when the day was already marked (the first time stays;
  two taps at the same moment are one mark: a unique index and an upsert). Refused: a **holiday** or **a day the school does not run** or the **teacher's own
  off day** (409 `NOT_A_WORKING_DAY`), **school time is over** (409 `SCHOOL_TIME_OVER`: they are absent), no academic year (409 `NO_ACADEMIC_YEAR`).
  `lateByMinutes` = minutes after the school's start (0 = in time; null when no timing is set). It then pushes `attendance:teacher` to the school's admins.
* `GET /api/v1/attendance/teachers/me?date?`: the teacher's own day (status, time, late by, the log, the school's hours, `canCheckIn`, `why` not).

**Absent is worked out, not stored** (`teacher.service.ts dayStatus`; nothing has to run at the end of the day): a mark wins; a day before the teacher **counts** is `before` ("Not counted"; "Not joined" until 2026-12-01, which read as if the person never joined). **A teacher counts from the LATER of their `joiningDate` and the day they were added to the app** (2026-11-22: a teacher who joined in 2016 but was added to the app on 21 Nov has no attendance before that: nobody could take it, so those days are Not counted, not Absent; KKR's 10 teachers showed Absent on 20 Nov before this), and **the day they were added counts only if school was still on** (`createdAt` before the day's end time; added at 4 PM, school ends 2:20 PM: that day is `before` too; with no timing the day counts). A joining date still to come holds the start back until then; a school or standard holiday is `holiday`; a day the school does not run (a weekday no timing has; with no
timing set at all, Sunday) or the teacher's own off day is `off`; a teacher the school gave **no login** cannot mark, so their working days are `no_login` (not
counted: a school that logs in only some teachers does not see the rest "absent"); a day that has passed is `absent`; **today is `absent` once school has ended**
(`pending` = "Not yet" until then; with no timing set, today stays pending). The school's hours of a day (`attendance/services/schoolDays.ts`) = the earliest
start and the latest end of the timings that run that weekday. A day marked is kept even if it later becomes a holiday.

* `GET /api/v1/attendance/teachers?from&to` (school admin, principal): every active teacher, every day of the range (`to` stops at today; at most a year), with
  `records` (`status`, `checkedInTime`, `lateByMinutes`, `log`) and a `tally` (`present`, `late`, `absent`, `days`, `percent`: late counts as there).
* `TeacherAttendance` model: one mark per teacher and day (unique), `checkedInAt`, `lateByMinutes`, a `log` of `{ at, action, by, note }`, `academicYearId`.

## The school marks or corrects a teacher's day (added the same day, "any scenario I am missing")

A teacher forgot, the phone was dead, the teacher has no login, or is on leave: the school sets the day. In a teacher's window (the Teacher page, a name) each day has a
pencil: **Present** (with the time they came; left out = now for today, the start of school for a day gone by), **Absent** or **Leave**, and a **note**.
`PUT /api/v1/attendance/teachers/:teacherId/day { date, status, time?, note? }` (school admin, principal; 404 before 400). Rules: not a day to come; **Absent and Leave need a
day the teacher was asked to come** (not a holiday, not a day the school does not run, not their own off day: 409 `NOT_A_WORKING_DAY`); a teacher who came on a holiday can be
marked Present; a teacher who has left cannot be marked (409 `TEACHER_INACTIVE`). The mark **replaces** the day's mark and the **log keeps both** ("Marked present at 8:10 AM by Dev
Patel", then "10:00 AM · Marked by Asha Admin (school): Phone was dead"). A teacher with no login is counted from the day the school marks them. **Leave** is not an absence and
not a present: it is left out of the days that count and the percentage (`tally.leave`). The teacher is **told** (bell, `teacher.attendance`: "Your attendance of 5 Nov is marked
Leave", the note and who did it; not told if they have no login; the one who did it hears nothing), and a teacher cannot tap Present over the school's word (the card says
"On leave: Fever" / "Marked absent by the school"). `TeacherAttendance` now has `mark` (present / absent / leave), `source` (self / school), `note`.

## A teacher reads their own month

The card's **My days** button opens the month (read only: each day that counts, what it was, the time, how late, the log). `GET /api/v1/attendance/teachers/me/month?month=2026-11`
(a teacher, their own; this month when left out; up to today); asked for only when the button is pressed, so the home still makes one read for the card.

## Which classes have not taken today's attendance

`GET /api/v1/attendance/students/today` (school admin, principal): the classes or sections **with children** that have no attendance for today, in the school's order. Only on a
day the school runs (not a holiday) and **once school has started**; nothing before. The Student page shows them as a warning above the classes ("Not taken today": Class 5 - A,
Class 1); a click opens that class for today. A failed read shows no warning.

## 75%

A student or a teacher under **75%** has the percentage in red (`title="Below 75%"`; `utils/attendance.ts LOW_ATTENDANCE_PERCENT`).

## Students: read by the school

`GET /api/v1/attendance/students?classId&sectionId=all|none|<id>&from&to` (school admin, principal): `all` = every section of the class (each child with their
section), or the class itself when it has none. Answer: `label`, `from`, `to` (today at most), `days` (`date`, `weekday`, `holiday`, `taken`), `students` (each with
`records` of the days attendance was taken, with the `reason`, and a `tally`) and a `summary`. **A day nobody took is "not taken", never Present.** A child's
history **follows the child** (what was taken in a class or section they have since left shows in their new class; one mark a day, the last saved).

**The reason** (`classroom` module): a mark of `PUT /classroom/attendance` may carry `reason` (optional, up to 200 letters, trimmed, empty = none; kept only for
absent, late or leave; a child marked present keeps none). It comes back on the day's sheet, on the parent's month, in the parent's bell line ("Asha Verma was
absent: ... Family function") and in this page. The teacher's page (`AttendancePanel`) shows a **Reason (optional)** box beside a child marked Absent or Late.

## Decisions of mine (the user did not choose: change if asked)

* **Late = after the school's start time**, no grace period (the exact minutes are shown: "Late by 12 min"). A grace setting is not built.
* **A teacher cannot mark after school has ended** (that day is Absent).
* A teacher with **no login** is "No login", not absent, until the school marks their days.
* The school's sheet needs no publish step: it reads the marks as they are.
* The Teacher page opens on **This month** like the Student page; **Today** is one click away and shows the times.
* Staff (non-teaching) attendance is not built.

## One person, one attendance (2026-12-20)

The owner: one who is both staff and teacher scans once, and is present on both sheets; only staff: the staff's; only a teacher: the teachers'.

* There is **one record** of the day. One of the Staff list who teaches marks on the teachers' books (`TeacherAttendance`); the staff's sheet, their
  own staff month and the salary read the same days (`attendance/services/staffDays.ts`). Days marked on the staff's books (before they began to
  teach, or after they stopped) stay theirs.
* One who teaches and keeps their own login (a Principal or a Director) marks from that login: the staff's own routes and the QR scan write the
  teachers' record. Their leave is a teacher's leave. Before this they could neither scan nor ask for leave (`NOT_STAFF_MEMBER`).
* The WhatsApp staff report counts them once. The school dashboard's people counts them once (as a teacher); the reception page lists them with
  the teachers and with the staff.
* Not covered: such a leader who teaches in **two mediums** of a branch is marked in the medium scanned first only.

## Leave of the teachers and the staff (2026-11-24)

User: "teacher kal ki chhutti aaj nahi bata sakta; teacher login karega to leave daal sake, aur admin side par reason ke saath application jaisi aa jaye, with status". A
teacher or a staff member applies from their own login; the school answers. Model `StaffLeave` (`attendance/models/StaffLeave.ts`: `kind` teacher|staff, `userId`,
`fromDate`/`toDate`, `reason` up to 300, `status` pending|approved|declined|cancelled, the school's `note`, `decidedBy`; year-bound, tenant-scoped), service
`StaffLeaveService`.

* **The person** (sidebar **My leave**, `/my-leave`; roles teacher, principal, accountant, receptionist, management, staff): `GET/POST /attendance/leaves/mine`,
  `POST /attendance/leaves/mine/:id/cancel`. From today or a day to come (never a day that is over), up to 60 days, a reason; 409 `LEAVE_OVERLAP` with their own
  waiting or approved leave (a declined or taken-back one does not stop a new one). They can take back a waiting leave any time and an approved one until
  it begins (409 `LEAVE_BEGUN` after: ask the school).
* **Taken back** (2027-01-02, the owner: who, and the date with the time): `cancelledBy` (words) and `cancelledAt` on `StaffLeave` and on a child's `LeaveRequest`. Every website
  list says "Taken back by Meena Singh on 2 Jan 27, 3:45 PM" (`utils/leaves.ts answerLine`); for a child's it is the parent who did it, or whoever of the school removed a leave it had
  entered. One taken back before that day has neither field: its last change is the time, and a child's says "the parent" or "the school". The apps do not show it yet.
* **The reason** says something: at least one word of three letters, in any script ("x", "." and "123" are refused).
* **The school** (one page **Leave**, `/leaves`, since 2026-12-30; tabs **Students | Teachers | Staff**, by `leaves.view` and `staffleaves.view`; a class teacher has the same page as
  **Student leave**, no tabs). Lists: **New** (not answered, its last day not over), **Pending** (not answered and its days are over) and **All**. The number of new ones is on each tab and
  on the menu's Leave row; a late one leaves that number, stays under Pending and can still be answered. `GET /attendance/leaves?status=new|late|pending|all&who=all|teacher|staff`,
  `GET /attendance/leaves/waiting` -> `{ students, teachers, staff }`, each `{ new, late }` or null for what the person may not see, and
  `POST /attendance/leaves/:id/decide` (`approved` | `declined` + a note). Approve and Decline both open a window with a reason that may stay empty; the person sees it.
  While answering a teacher's or a staff member's leave the window lists who else of the same kind is **also on leave** on any of those days, approved or still asked (2026-12-31;
  `others` on each pending leave of the list; one who has left the school is not in it).
  For a teacher it also lists **their periods on those days** (2026-12-31, `GET /attendance/leaves/:id/periods`, `staffleaves.view`; asked for when the window opens): each day from today on, as the
  day will be held (holidays, special days, exams, a period given to or taken from another teacher for that day), the first 7 days of a long leave; a teacher of two mediums has both.
  Once a teacher's leave is approved, the window that says so has **Arrange periods** (for whoever has `timetable.edit`): the Arrangements of the first day they have periods on, web and app.
  403 `OWN_LEAVE` (nobody answers their own leave: the principal's is for the school admin), 409 `LEAVE_ANSWERED`.
* **The reminder** (2026-12-31, `LeaveReminderJob`, started by `server.ts`): a leave nobody answered, a child's too, is told of once (`remindedAt`), between 9 AM and 8 PM, the day before its
  first day; one sent too late for that, on the day itself; never within two hours of being sent. Those found together make one line for each kind of person. Not while the school's Leave is
  off or the school is suspended, and nobody is reminded of their own leave.
* **On the person's home** (web and app): a tag beside their name, "Leave 31 Dec: Pending", and a My leave card with the school's answer. A waiting one always, an approved one until it is over,
  any answer for three days; the last thing that happened first. It changes by itself (live area `leaves`).
* **Attendance reads it**: a working day inside an approved leave is **Leave**, not Absent, with no mark needed (`dayStatus(... onLeave)`; sheets, "my day" with the reason
  "On approved leave", the month). A Sunday or a holiday inside it stays a day off. A waiting or declined leave changes nothing. A mark the school puts on the day wins.
* **Arrangements read it**: see `docs/timetable.md` (the days to come of an approved leave, the free lists, taking it back). A class teacher's leave also asks who takes her
  class's **student attendance** that day (given to a teacher with a period in that class; `docs/timetable.md`, "A class teacher who is away").
* **Bells**: `staff_leave.applied` (to the people who run the school, opens `/leaves?tab=teachers` or `tab=staff`), `staff_leave.decided` (to the person, opens `/my-leave`),
  `staff_leave.cancelled` (to the school), `staff_leave.waiting` / `leave.waiting` (the reminder), and `timetable.substitute` for the substitute put in or taken off.
* Tests: backend `attendance/__tests__/staffLeaves.test.ts`, `attendance.isolation.test.ts` ("staff leave"); frontend `pages/leaves/__tests__/MyLeave.test.tsx`,
  `LeavesPage.test.tsx` and `LeavesPermissions.test.tsx` beside it, `components/layout/__tests__/navConfig.test.ts`.
* Not built: a leave for a part of a day; leave types or balances (sick / casual), a leave of a teacher who has no login (nobody can apply), a limit on how many
  teachers may be off the same day.

## Attendance handed to another teacher (2026-12-18)

"Kisi din class teacher nahi aaya to class teacher kisi aur ko access de de, jise wo chune; aur admin bhi permission de de."

* **Who gives it:** the class teacher of that class (while the school lets their post take attendance), the school admin and principal, and
  staff with `timetable.edit`. A subject teacher, and the teacher it was given to, cannot.
* **To whom:** any active teacher with a login who is not marked Absent / Leave (or on approved leave) on those days. No period in the class is
  needed and nobody has to be marked away first.
* **For which days:** today or later, one day or up to 31. The teacher takes that day's sheet and nothing else of the class; the class teacher
  keeps taking it too. One other teacher per class and day.
* **Where:** web: the class teacher's attendance sheet and Attendance > Student (each class); app: My class > Attendance and Attendance.
* **Who hears:** the teacher chosen (or the one it was taken from). When the class teacher does it, the school admin and principal too; when the
  school does it, the class teacher too. Bell and phone push.
* **API:** `GET /classroom/attendance/access?classId&sectionId&date`, `PUT /classroom/attendance/access`
  `{classId, sectionId, date, toDate?, teacherId|null}`. The sheet says `handOver`, the school's day says `canGive` and each class's `given`,
  `/classroom/my-class` says `given` (today's, for the app).
* **With the arrangement of an away class teacher** (docs/timetable.md): the same `AttendanceCover` record. One handed over here has
  `givenBy` and is **not** taken off when the class teacher is marked present; an arrangement still is. Taking the class teacher's approved
  leave back takes off both for those days.

## Half day, leaving early and late (2026-12-18)

* **Mark:** `half_day`, letter **H**, for students, teachers and staff. A holiday's letter is now **Ho**. **Late** shows **P·L** ("Present · Late"):
  a late person is present, so P stays lit beside L in the mark buttons. The counts stay apart (Present does not include Late or Half day).
* **In the sums:** a half day counts as "came" in percentages; payroll counts it as present and **deducts nothing**.
* **Students:** the class teacher picks H and must say for how many periods (1 to 12) the child was there; the reason is optional. The parent hears
  "left early (half day)" and the parent app shows the periods.
* **Teacher / staff, from their own login:** **My leave > Half day today** (web and app): a reason and the tick "I have told the management team".
  `POST /attendance/teachers/me/half-day`, `POST /attendance/staff/me/half-day` `{ reason, told: true }`. Only after marking present, once, before
  school ends. It sets the leaving time to now ("logged out") and tells the school. Their own screen has no way to take it back.
* **Scanning out before school ends** (scan-out switched on): `409 EARLY_REASON_NEEDED`. The app asks "Half day" (with the tick) or another reason and
  sends the scan again with `early: { halfDay, reason, told }`. "School ends" is the school's time, not a department's teacher timings.
* **The school** can set a teacher's day to Half day (the day's window); setting Present again clears it. Staff days have no such window.
* Tests: `backend/src/main/attendance/__tests__/halfDay.test.ts`; app `myclass`, `leave`, `presentmark`; parent app `pages`.
* An older app build cannot scan out early, and an older **parent app stops** on a child's half day: ship both apps with the server.

## Not built (ask when wanted)

* A grace time, location or school-WiFi checks (a teacher could mark from home), how early a teacher may mark, an alert to the principal when teachers
  have not marked by a time (needs a background job; none exists), substitutes.
* Leave **requests** for teachers and staff are built (see above); leave balances / types are not.
* A quick-pick list of reasons for an absence (it is free text).
* Staff attendance (its page says so); export of a range to Excel / printing.

Tests: `backend/src/main/attendance/__tests__/` (`teacherAttendance`, `teacherCorrections`, `studentAttendance`, `studentToday`, `teacherAttendance.realtime`, `attendance.isolation`),
`backend/src/main/classroom/__tests__/attendance.test.ts` (reasons), `backend/src/utils/__tests__/clock.test.ts`, `FrontEnd-React/src/utils/__tests__/attendance.test.ts`,
`pages/attendance/__tests__/AttendancePage.test.tsx`, `components/dashboard/__tests__/MyAttendanceCard.test.tsx`, `pages/classwork/__tests__/ClassWork.test.tsx`
(reason box), `pages/parent/__tests__/ChildAttendanceReason.test.tsx`, `components/layout/__tests__/NotificationsBell.test.tsx` (live sheet), `navConfig.test.ts`.
The clock is a seam (`backend/src/utils/clock.ts`: `vi.spyOn(clock, "now")`), so no test waits for a time of day.

## QR attendance (asked 2026-12-05)

"From the admin side a QR is made and printed; later in the mobile app a teacher scans it and is present, with time and date, and the same
when leaving. Under Attendance, below Staff, a tab to make it. Every school's QR is different; another school's staff scanning it gets a
message: only for one's own school."

**Web** (**Attendance > QR code**, `/attendance/qr`, school admin, principal and a staff role with `attendance.qr`): **Make QR code**, then **Print** (one A4 sheet with the
school's name, and the branch's) and **New QR code** (only asks the super admin, 2026-12-20; see below). The Teacher and Staff sheets show **Left at**
beside the time of coming, and the day's log says "Left at ...".

**A new code needs the super admin** (2026-12-20). The first code is made at once. After that, **New QR code** (`POST /qr`) only records a
request (`newCodeAskedAt` on `GET /qr`); the old code is shown, printed and scanned as before. The super admin sees the request on **Schools**
(counted in the menu's number) and presses **Approve** (the new code replaces the old one) or **Reject** (the old one stays):
`GET /tenants/qr-requests`, `POST /tenants/qr-requests/:id/approve|reject`. The people who run the school hear the answer on the bell.

**Which QR.** One for a school; a school with branches has one for each branch (the one open in the top bar). The mediums of a branch share it.

**API for the app** (`/api/v1/attendance`):

| Request | Who | Answer |
| --- | --- | --- |
| `GET /qr`, `POST /qr` | school admin, principal | `{ schoolName, branchName, code, createdAt, newCodeAskedAt }`; POST makes the first code, later asks for a new one |
| `POST /qr/scan` `{ code }` (the text read from the picture) | teacher, staff logins | `{ action, date, time, lateByMinutes, name, schoolName, branchName }` |

`action`: `in` (came), `out` (left), `already_in` (scanned again within 5 minutes of coming: not leaving). After coming, every later scan
moves the leaving time: the last one of the day counts. A teacher of two mediums of one branch is marked in both.

Refusals (show `message`): `404 QR_NOT_YOURS` (another school's code, an old one, any other QR), `403 QR_OTHER_BRANCH`,
`409 ALREADY_MARKED` (the school put the day as Absent or Leave), `409 NOT_A_WORKING_DAY`, `409 SCHOOL_TIME_OVER` (never scanned in and
school has ended), `403` for a login that is no teacher's or staff member's.

**Not built:** the app itself; a location check (a photo of the printed QR can be scanned from anywhere: **New QR code** is the only answer
today); the web's "I am present" button is still there beside the QR.

## Mistakes and the school's way of marking (2026-12-08)

Asked for: "I am present galti se bhi dal sakta hai; leave par ho to button rahe par message dikhe aur checkbox se hi kare; normal mein bhi are
you sure; galti se ho jaye to reason ke saath hatane ka option, 30 min tak, phir nahi. Admin bataye QR scan se attendance rahe ya button se; QR
mein jaate time scan chahiye ya nahi; mobile par ek click par scanner khule."

**The school's way** (Attendance > QR code, `PUT /attendance/qr/settings` `{ method: "button" | "qr", scanOut }`, the people with
`attendance.qr`; kept on the branch's `AttendanceQr`, so the mediums of a branch share it). The button until the school chooses. Choosing the QR
makes a code when there is none. With the QR the button is refused (`409 USE_QR`), with the button a scan is refused (`409 QR_NOT_IN_USE`).
`scanOut` off: a later scan of the day is `already_in` (no leaving time). `GET .../me` carries `method`, `scanOut`.

**Asked first.** Web and app ask "Are you sure?" with a tick ("I am at school now") before the mark: a screen rule only.

**On approved leave** the day still has the button (`canCheckIn` true while school is on, `onLeave: true`); the window says "You are on leave
today" and asks a second tick. The server refuses a mark on such a day without `{ evenOnLeave: true }` (`409 ON_LEAVE`). A scan at the gate on
a day of leave marks present (the app asks the two ticks before opening the scanner).

**Taking it back** (`POST /attendance/{teachers|staff}/me/undo` `{ reason }`): only one's own present mark (`source: self`), within
30 minutes of it, not after a scan out. The day's record goes (on every side the person works on), so the day is as if never marked: Pending,
or Leave on a day of leave, and it can be marked again. The school's bell says "<name> took back the present of 8:10 AM" with the reason
(`person.undid`), and the History panel keeps the request. Refusals: `NOTHING_TO_UNDO`, `MARKED_BY_SCHOOL`, `ALREADY_LEFT`, `UNDO_TIME_OVER`.
`GET .../me` carries `undoUntil` while it is open. Not undone: substitutes the mark had cancelled stay cancelled.

**App.** Home card: the button opens the tick window; with the QR it is **Scan QR code** and one tap opens the camera (`QrScan` screen,
react-native-camera-kit); after coming, **Scan when leaving** when the school asks for it; **Marked by mistake? Until 8:40 AM** opens the
reason window. The scanner has **no scan box** (2026-12-17): with the library's frame on it reads only a QR that lies wholly inside the frame, which
made people hold the phone far away; without it a QR anywhere in the camera view is read at once. The camera permission is asked before the scanner and
before every camera photo (`core/device/camera.ts`): with the scanner installed Android asks it of image-picker too. Tests: `selfMarkRules.test.ts`, web `MyAttendanceCard.test.tsx` + `QrAttendance.test.tsx`,
app `presentmark.test.tsx`.

## Only at school (2026-12-16)

Owner: teacher and staff attendance is valid only within 50 m of the school's location.

- Holds for both ways of marking: the "I am present" button (app and website) and the QR scan (coming and leaving).
- The place is the map pin of Settings > School details (`address.latitude` / `longitude`), each branch its own. **No pin set = no check**,
  so a school that has not placed one marks as before.
- 50 m is `AT_SCHOOL_METRES` in `services/atSchool.ts`. A fix worse than 50 m accuracy is refused as not exact
  (2026-12-16: was 100 m, which let someone well outside the 50 m be counted in now and then).
- What the school does itself (marking or correcting a day) is never checked. Taking one's own mark back is not either.
- The server answers `LOCATION_NEEDED` to a mark without a location; the client reads it then and sends again, so only schools with a pin
  are ever asked. `NOT_AT_SCHOOL` (says how far), `LOCATION_NOT_EXACT`.
- Staff app: Android `LocationModule.kt` (no Google Play services needed; refuses a "fake location" app) and `core/device/location.ts`.
  **An app built before this cannot send a location**: once its school has a pin, it is refused until updated. Ship the APK first.
- A computer without GPS is usually refused; people mark from their phones. The location comes from the device, so this stops ordinary
  misuse, not someone who calls the API with made-up numbers.

## Working days of the days chosen (2026-12-18)

The owner: the Attendance pages and the dashboard show the school's working days of the days picked (filter wise).

- `workingDaysBetween(tenantId, from, to)` (`attendance/services/schoolDays.ts`) counts the days of `schoolDays` that are working and not a holiday. It is the school's
  timing history plus holidays (a special day without classes counts as a holiday); with no timing set at all every day but Sunday works. The whole range asked is
  counted, days still to come included.
- `workingDays: number` is in the student range, teacher sheet and staff sheet answers, and in `period` of `GET /dashboard/school`.
- Web: `WorkingDaysPill` beside the date box on the three Attendance tabs; the dashboard's header as a tag beside the year badge, no icon (one day says just 'Working day'; the ranges: This Week, This Month, This Year, Custom: the school year April to March counts as one range). App: a line under the date filter of the
  admin home. Words: `workingDaysText` ("21 working days", "1 working day", "No working days").
- One school-wide number on every page: the student page does not use a class's own weekly offs.

## Paid leave on the staff app (2026-12-25)

The school's paid leave rule (2026-12-23, web Attendance > Paid leave; `GET/PUT /attendance/paid-leave`, `attendance.paidLeave`, school admin and
principal) has its own screen in the staff app: menu Attendance and leave > **Paid leave** (`features/attendance/ui/PaidLeaveScreen.tsx`, rules in
`features/attendance/paidLeave.ts`). The same boxes as the web: days a year and the most in a month for teachers and for staff, a role with its own
numbers, extra days for one person, and what a half day costs. Written whole with Save, checked like the web page before it is sent.

## The school marks teachers and staff who did not scan (2026-12-26)

The owner: "koi staff ya teacher mobile app use na kre to ... receptionist yaha daal degi ... jis role ko m dunga wo attendance lga legi, teacher
staff dono ki". On web Attendance > Teacher and Attendance > Staff, for ONE day, a **Mark** column has P, A, L, H, Lv like a child's (L only for
today: it means "came now"). P and H sent from there are on time with no "came at" (`noTime: true`). A day the person marked themselves (app,
QR: `source: "self"`) shows its mark lit and cannot be changed there; the server refuses it too (409 `SELF_MARKED`) for everyone but the school
admin and the principal. Any other day (not marked, absent once school ended, marked by the school) takes a click.

- Permission **`attendance.markPeople`** ("Mark teachers' and staff's attendance for those who did not scan"): it guards
  `PUT /attendance/teachers/:teacherId/day` (was `attendance.teachers`, now relabelled "See teachers' attendance") and the new
  `PUT /attendance/staff/:staffId/day` (404 `STAFF_MEMBER_NOT_FOUND` before 400). It also opens both sheets (`GET /attendance/teachers`,
  `/attendance/staff`) and implies `attendance.teachers`. The receptionist has it by default; a school that already saved her list must tick it.
- A staff member who also teaches is marked on the teachers' books (one mark, both sheets); otherwise `StaffAttendance` gets the mark
  (`source: "school"`, a log line), copied to their other sides (`mirrorDay`).
- The staff sheet was read only since 2026-11-22 ("admin nahi lagayenge, bas dekhega"): that rule ended here. The days dialog of a teacher
  changes a day for `attendance.markPeople` only; the staff days dialog stays read only. The mobile app was not changed.
- **Undo** (same day, the owner: "galti s kisi ko click kr diya to undo ... reception n lga di aur admin n kuch aur lga di, undo s wapas ho
  jaye"): every school mark keeps the day as it was (`undo`, a stack of up to 10 `DaySnapshot`s on the record). `POST
  /attendance/teachers/:teacherId/day/undo` and `/attendance/staff/:staffId/day/undo` `{ date }` (attendance.markPeople) put back the last one:
  the earlier school mark, the person's own scan, or no mark at all (the record goes). 409 `NOTHING_TO_UNDO`, 409 `DAY_CHANGED` (changed by
  someone else meanwhile). The record carries `canUndo`; the sheet shows Undo at the end of the row. Students have no undo (the school only looks).
- Hovering a mark says what it is ("P = Present"), on the students' marks too (`markTip`).
- **Reasons and a leave's days** (2026-12-27, the owner: "jese student per class teacher side s reason puchta h ... leave per kb s kb tk reason
  k sath"): A, H and Lv open a window first (`PersonMarkDialog`): the reason (the usual ones or written; Absent and Half day may be Not
  informed, a Leave needs one), saved as the day's `note`; a Leave also has From and To. `PUT .../day` takes `toDate` (leave only, up to 60
  days, inside the running year): every working day between (not a holiday, not a day school is shut, not the teacher's day off, not a day the
  person marked themselves) gets Leave; a leave may be on days to come (anything else may not). The teacher is told once. Undo is per day.
- The mark buttons are the size of a child's (h-9). On every list with the date line and a search (Student, Teacher, Staff attendance,
  Expenses, Inquiries) the search is first and the days on its right.
