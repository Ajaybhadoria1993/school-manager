# Timetable, subjects and teachers

Built 2026-10-31. Three backend modules (`backend/src/main/staff`, `subjects`, `timetable`) and the pages under **Manage school > Timetable**
(`FrontEnd-React/src/pages/school/Timetable*.tsx`). This file says what it does, the rules the server holds, the real-life cases it covers
and the ones it does not, and how to test it.

**Times are said with AM / PM everywhere (2026-12-12, owner).** They are saved and sent as "13:00"; what a person reads goes through `clock12` / `span12`
(web `utils/clock.ts`, app `core/utils/dates.ts`, server `timetable/time.ts`: `clock12`, `clockWords`, `spanWords`), and a typed time on the website through
`TimeBox` (never `<input type="time">`: the browser shows 24 hours on some computers). Times written "08:30" below are what is saved.

## The flow a school follows

**Two pages, nested under one *Timetable* row of the menu since 2026-11-10 (`NavItem.submenu`, `SUBMENUS`), no tabs** (2026-11-09, user: "sidebar ke Timetable par click karun to 2 tab khulte hain, ek hi component me tab se handle
kar rahe hain, fix karo"): Manage school > **School timings** (`/school/timings`, `pages/school/SchoolTimings.tsx`) and Manage school > **Class timetables**
(`/school/timetable?class=&section=`, `pages/school/ClassTimetables.tsx`). Before that (2026-11-01) they were the two tabs of one page (and, before
that, four steps on separate pages, which the user found confusing). School timings asks only for the timings and the departments (no class list);
Class timetables with no school timing says so and has a button to School timings; "Now make each class's timetable" goes the other way. A year
that is over is only looked at, so School timings sends it to Class timetables. The subjects page and a teacher's week are longer addresses under
`/school/timetable/...`, so they light *Class timetables*. Old addresses lead to the right page: `?tab=timings` and `/school/timetable/timings` to
School timings, `/class-subjects` and `/class/:classId/:sectionId` to Class timetables with the class.

1. **School timings** page: the **usual school day** as a few numbers (when school starts; each period and an assembly in **minutes**,
   where 60 reads "= 1 hr" and 90 "= 1 hr 30 min"; how many periods; a **lunch** and **one short break**, each from when to when, with
   how long it is), drawn period by period as they are typed (08:30, 40 minutes, lunch 10:30 to 11:00, 8 periods gives
   08:30-09:10, 09:10-09:50, 09:50-10:30, lunch, 11:00-11:40 ... 13:40-14:20). The lunch and the short break stand at their own times, the
   periods fit round them (a period that would run into one is cut to end where it starts, and the page says so); they cannot share time
   (`setupProblems`). Then **each day of the week** is *Usual*, *Different* (its own numbers: a short Saturday) or a *Holiday*. **One Save**
   sends the whole week (`PUT /timetable/school-day`). 2026-11-03: the section *Timings for a few classes* (and its dialog) is gone from
   this tab: it is the school's timing, not a class's; a class's own periods are set on its timetable (*Periods per
   day*). The short break used to be "after period N, minutes" and up to three; days saved that way are read back as the first break at
   its time (the page says rows changed by hand are made again from these numbers when saved).
   **Unsaved changes are asked about** (2026-11-03): with changes in the week being edited, another tab, another page or a reload asks
   "Save the changes to the school's timing?": *Save and continue* sends the week and goes on only if it was saved (the server's reason
   is shown otherwise, and it waits while the numbers are wrong), *Don't save* goes on and the changes are lost, *Cancel* stays. A week
   nobody touched (a new school at the usual numbers) asks nothing.
   **One timing for the whole school** (2026-11-09, user: "school time ek hi rehta hai, har class/department ka alag nahi"): the *Timing for*
   choice (Whole school / each department, "Give Pre-Primary its own timing", the classes chips) is GONE from the screens. The school sets
   when it starts, how long a period is, the lunch (and a short break) once; every class has those times. A class with fewer periods than
   the school's day keeps the school's times for the periods it has (see *Periods & time* and *Class ends* below). Backend
   unchanged: it still resolves a department's timing if one was saved before; the tab only says so at the top ("Pre-Primary still keeps a
   timing of its own." + *Use the school's timing*, which asks first and calls `DELETE /timetable/school-day/:departmentId`).
   **Pre-Primary's own timing** (2026-11-10, user: "pre-primary ka timing alag ho sakta hai, jaldi shuru ho"; the user chose one Pre-Primary box, not every
   department): under the school's week, a *Pre-Primary timing* box. It says *Same as the school* until *Give Pre-Primary its own timing*, which starts from the
   school's usual day; its numbers (start, period length, periods, assembly, lunch, short break) are sent for the **school's usual days only**
   (`departmentDayBody`), so a day the school keeps different and a holiday stay the school's for its classes. *Use the school's timing* takes it away. Its
   unsaved changes are asked about with the school's (one *Save and continue* saves both). Other departments get no box; one with a timing from before
   still gets the notice above.
   **Redesign, 2026-11-13** (user, with three reference pictures; this REVERSES the two paragraphs above: every department and any one class may now
   have its own time). Left: *Usual school day* (the numbers, lunch, short break), the day drawn as a **timeline** (`DayPreview variant="line"`), *Days
   of the week*. Right (24rem, below on a narrow screen): **Class timings** (`ClassTimings.tsx`) first, then **Department timings** (`DepartmentTimings.tsx`);
   the two columns are the cells of one grid under the title, so the right column starts **level with the Usual school day card** (user's choice, 2026-11-13; he first asked for it
   beside the title, then lower) and its **last card grows to the foot of the page** (`[&>:last-child]:flex-1`), so both columns end together and no blank space is left.
   A department follows the school ("Same as school" + the day it follows) until **Change timing** opens a **window** (`DepartmentTimingDialog.tsx`,
   user 2026-11-13: the boxes no longer open inside the card) with the same boxes as the school's day, starting from what the department has (or the
   school's day), with a Save of its own that waits until something is different (`PUT /timetable/school-day {departmentId}`) and, for a department that
   has its own timing, *Same as school* (`DELETE`, at once). The card then says *Own timing* and its day. The page's **Save changes** is only about the
   school's week (the usual day and each day of the week); it stands in **the layout's footer strip** (`FixedSaveBar.tsx` + `components/layout/FooterSlot.tsx`; `MainLayout` makes the strip UNDER the scroll pane, so the page scrolls
   above the buttons and never behind them and nothing moves them: the user asked for this three times, "scroll ke saath scroll na ho"; the strip has no band of its own,
   only the buttons are drawn, no white card) and, where there is no such layout (a test), fixed to the bottom right of the screen (a portal into the body; the page then keeps `pb-20`),
   and *Throw away changes* stands
   beside it once the week is changed. A department whose days no longer match the school's usual days (the school
   made Saturday a holiday) is sent again with the school's week, with the rows it had. **Pre-Primary is set by hours** (user: one teacher teaches one
   thing a day, so periods do not matter; `utils/departmentDay.ts`): *School starts*, *School ends* and a lunch, no period boxes; the periods are made
   from the school's own length of a period, the last cut to end where the day ends (a stored period-based timing is read back as its hours), and its
   day is said without counting periods. **A class** (`ClassOwnTimingDialog.tsx`, `PUT /timetable/class-day`) is added with *Add class* (pick the class,
   then the same boxes as the school's day) and changed with its pencil; *Use the school's timing* takes its own days away; lessons in periods it will no
   longer have are asked about first (`LESSONS_IN_REMOVED_PERIODS`). A class follows its own timing, else its department's, else the school's. The
   Class timetables page keeps its *Periods & time* button. Tests: `TimetableOwnTimings.test.tsx`, `TimetableTimings.test.tsx`, `utils/__tests__/departmentDay.test.ts`.
   **The school ends with its last class (2026-12-29, owner):** a class or a department may end after the school's own day (7 periods where the school has 5) and is
   saved; the school's end is then the latest end of the active classes, in Usual Timings, Teacher Timings, the app's School Timing and teachers' attendance
   (`schoolSpan`, `schoolEnd`, `schoolDays.ts`). The other classes keep their own end. Still refused: starting before the school, or a day it is closed.
   A class's window has one start, no box for the first period. A department's window says *Department class starts / Department class ends*,
   and Pre-Primary's has the Assembly switch too, as a class's (the owner, 2026-12-29). *Class starts* (and *Department class starts*) is when PERIOD 1 starts: the assembly comes
   before it (`withClassesAt`), and the cards of a class or a department, on the web and in the app, run from Period 1 too. Only the school's own time counts the assembly.
   **Whose day it is (2026-12-29):** only the Usual Timings tab says *School starts / Classes start / School ends*. A class's window says *Class starts / Class ends*,
   a department's *Department class starts / ends* (`DAY_WORDS` in `utils/timings.ts`). Before the school starts, both sides say the two starts ("Nursery starts at ..., but the school
   starts at ..."). When the school's days change, a class's own timing is given the new days in the same save, as a department's is. A class moved to another department is refused
   when it would lose filled periods or put a teacher in two places (`ScheduleService.assertClassesCanMove`). A Pre-Primary end its periods cannot reach is said, not cut.
2. **Class timetables** page: every class or section on the left (search, and All / Not started / Draft / Published), the one picked on the
   right with its week as a table. **Click a period** and a box opens right under it (2026-11-03; before, a subject was picked above the
   week first and then the periods were clicked, and there was an Eraser): type the first letters of the subject and press Enter, or click it.
   The box lists the class's subjects first (each with its teacher and how many of its periods a week are in: `3/6`), then the school's
   other subjects, then the usual subjects of an Indian school the school does not have yet (picking one adds it to the school), and *Add
   "…" as a new subject* for anything typed that is in no list; what starts with the letters comes first. A subject whose usual teacher does
   not come that day, or is teaching another class then, says so in red (it can still be picked; the server has the last word at Save).
   **A subject goes on every day** (2026-11-10, user: "English daalun to har day par wahi assign ho, change karna ho to click karke kar lun"): picked for an empty
   period, it also goes in that period of every other day that is still empty (`placeAcrossWeek`, `utils/timetable.ts`). Nothing is overwritten, a period that already has
   a lesson changes alone, a day without that period is passed over, double periods need all their periods free, and a day whose usual teacher cannot take it stays empty and
   is named above the week. More days than its periods a week is only the usual *worth a look* warning after Save.
   A period that has a lesson opens the same box: pick another subject to change it, pick its **teacher** right there (2026-11-10, `teacherChoices`: the usual teacher or *No teacher*
   first, then those who teach the subject, then the rest; who cannot take the period is shown with why and cannot be picked; *No teacher available in your school* when there is
   none; it is for that period only), **Room** (the lesson window; a choice of several subjects keeps **Teacher & room** there, one teacher each) or **Take it
   out**. The box can be given less height than it wants: its lists shrink and scroll, the title and the buttons stay in sight.
   **A Pre-Primary class** (2026-11-10; its department is called Pre-Primary, however written: `isPrePrimaryName`) has two more things. A **Mother teacher**
   choice beside Periods & time: she is kept at once as the unit's **class teacher** (`PUT /staff/class-teachers`, so she also takes its attendance), and goes on
   every lesson that has no teacher (none of its own, none usual for the subject; `applyMotherTeacher`) and on every subject put in from then on (saved with
   the week). The grid read now names the class teacher (`GridView.classTeacher`, backend `grid.service.ts stamps`). Lessons left without a teacher (the copy
   to other sections drops teachers) get her with one button, *Put Meena Singh on N periods with no teacher*. And the period box has **This period, all week**
   (the usual way) or **Whole Monday**: the subject goes in every period of that day, in place of what was there (`placeWholeDay`), for a day of one thing.
   The choice stays while the page is open. The box is not modal on a desktop (the next period can be clicked at once; Escape or a click elsewhere closes it) and is a modal
   one on a phone (no cursor in the search box until it is touched). A subject the class did not study yet **joins its list when the
   timetable is saved** (with the periods it was given, no teacher).
   **Class timetables page, 2026-12-04** (user: "ek hi line mein filter rakho; Periods & time aur class teacher alag tab mein mat rakho"): no
   *Class Timetable* / *Class Settings* tabs. One line (group **Class tools**) under the four cards: the class's box, a Pre-Primary class's *Mother
   teacher* / *Subject teachers*, then at the right the class teacher button, *Periods & time* and *Copy to other sections* (only with other
   sections). The buttons are `ClassWeek`'s, put there by a portal (`tools` prop). The week is under the line. An old `?tab=` is ignored.
   **Class timetables page layout, 2026-11-13** (user, with the Pre-Nursery class open): the page's **title is the class picked** (`h1` "Pre-Nursery") with its year and
   Draft/Published beside it (read with the same `getGrid` request the workspace makes, one cache entry); the way back still says *Class timetables*
   (`StudentFormHeader current`). The **filter** (All classes / Not started / Draft / Published, with their numbers) is **four buttons in one line at the right of the title**
   (a radiogroup "Which timetables to show") instead of the dropdown above the list, which keeps only its search box. In the class workspace the old title block is gone
   and **the toolbar and the class's buttons are ONE line** (user's second round: the first version wrapped to two lines): at the left Fill the empty periods, Periods & time
   (Pre-Primary: Mother teacher), at the right Print, Add a teacher, Copy to other sections, Save the timetable (which publishes a draft too; 2026-11-14). What used to crowd it moved: the **count of periods, Not saved and "No teacher
   available in your school"** are a line of facts under the filter in the page's title row (`StudentFormHeader meta`; the workspace reports them with `onStatus` / `ClassWeekStatus`),
   and **Empty the whole week** is with Save under the week.
   **Small classes and teachers, 2026-11-13** (user, with UKG - A open: "ek din mein ek cheez, kabhi 2"; "teacher ki list; aage ki class mein bhi"). In a
   Pre-Primary class the **box of a period** says how far a picked subject goes: *This period | Half Monday | Whole Monday* (**whole day is the default**; the
   choice stays while the page is open). The toolbar does NOT repeat it (first built there, then removed at the user's request: "modal mein hai already").
   Half a day = the periods on that side of the lunch (`halfOf`; a day with no lunch is cut in the middle), so two things in a day are two picks
   (`placeHalfDay`). **For every class** the box that picks the subject no longer closes: it stays beside the period and goes on to the **Teacher** list (the
   school's teachers, the one chosen takes the period; in a Pre-Primary class the whole day or half of that subject: `teacherOnRange`); a subject taught side by
   side with others (a choice) still closes it (they have the window). The parts of the box keep apart (the list of subjects gives way first, the teachers' part is
   `shrink-0`, the whole box scrolls on a short screen): it had overlapped its own buttons. **Add a teacher** is a button in the header of the class, between Print
   and Copy/Publish (`/teachers/new`, to whoever may add teachers; not inside the box); with no teacher in the school the toolbar and the box say so. The name of
   the teacher was already on every filled period. Tests: `TimetableDayTeacher.test.tsx`, `utils/__tests__/timetable.test.ts`.
   **One Save button, and a two-step box (2026-11-14,** user, with a class's timetable open: "save the time table upar hi rakho aur save kar di to publish ho jaye, alag alag
   button zaruri nahi"; "subject assign karun to wahi teacher dikhe jo wo subject padha leta hai"; "ui accha karo, subject click karun to select ho jaye, niche teacher select kar pau"):
   **(1) One Save button**: it keeps the week, and that is what everyone sees (see "No drafts" at the end). (`ClassWeek.submit`.)
   **(2) The box of a period has two steps** (`PeriodPicker`): **the subject** (search + list, the one the period has is outlined and ticked, the keys' highlight is a grey row so it
   no longer looks like the chosen one), and **the teacher**: a click on a subject puts it in the period and the box shows it on top ("Subject  English  Change") with the teachers
   under it; a period that already has a lesson opens on the teacher step, **Change** goes to the list and **Keep {subject}** comes back. **Only the teachers who teach the
   subject are listed** (`TeacherChoice.teaches`: the subject is among their subjects; always the usual teacher / No teacher, the class's mother teacher and the teacher the period
   has now); the school's others are behind **Show all teachers (N more)** (**Only teachers of English** undoes it); when nobody teaches the subject it says "No teacher is set to
   teach English yet." The teacher rows are radios with a round mark. Escape closes the box from wherever the focus is (the search box is gone on the teacher step, so the focus
   goes to the box itself). A choice of several subjects still closes the box (they have the window). Tests: `TimetableClassWeek.test.tsx` (81), `utils/__tests__/timetable.test.ts`.
   **A class's day follows its lessons** (2026-11-09, user: "jis class ko jitne periods assign hain uss din ke, uska time wahi rahega; end time
   select karna faltu"): nothing is set for a class. The grid has the school's rows, and its last row, **Class ends**, says for each day the end
   of the last period that has a lesson (`dayEnds` in `utils/timetable.ts`; it follows lessons put in before they are saved; "–" for a day with
   none). The old **Periods per day** box (a − 5 + for each day) is gone with `ClassPeriodsDialog`.
   **Periods & time** (2026-11-09; the button was first called *Class timing*) is the one button to give a class more or fewer periods than the
   school's day, or other hours (user: "nursery me 5 period karna hai par 7 hain; nursery ke har section me 5 ho jaye; class wise"): it is for the
   **whole class, every section of it** (`PUT /timetable/class-day` names the class, never a section) and every school day. Three boxes that are one
   thing: **Class starts**, **Periods in a day** (− 5 +) and **Class ends**; the period number makes the end, an end typed makes the number (the
   periods that fit), another start keeps the number and moves the end; the day in words under them ("5 periods · 08:30 to 12:20 · lunch 10:30 to
   11:00"). 1 to 12 periods; more than the school's day goes on after its last period. The rows are made with the school's length of a period and its
   lunch and short break where they fall inside the hours, no assembly; a period that would run into the lunch is cut to end where it starts (the
   School timings rule), and the last period is cut to end with the class when what is left is at least 10 minutes, a shorter bit is dropped
   (`rowsBetween`, `rowsForPeriods`, `classTimingBody` in `utils/classWeek.ts`). Every day the class has school **and follows the school's usual day**
   gets them; a day the school keeps different (a short Saturday) is left to the school (or stays as the class's own rows if it has some); a class
   with no school at all gets Monday to Friday from the usual day; a day the class has off by itself stays off. Only the days that differ from the
   school's are sent, so the school's own hours send nothing and the class follows the school again; *Back to the school's timing* puts the school's
   hours in the boxes. Lessons in a period the class will no longer have are asked about first (`LESSONS_IN_REMOVED_PERIODS`) and taken out only when
   the person agrees. A class with no timing at all has the same box on its page (*Set periods & time*). For the whole school the **School timings**
   tab is the place.
   The old **Periods & teachers** button is gone (2026-11-03): the subjects' periods a week (the program's fill needs them), single / double
   periods, the teacher and *choices* open from "Fill the empty periods" by itself when no subject has any yet (the line of help under the
   buttons, with its *change periods a week* link, was taken away the same day: no extra text). "Fill the empty periods" lets the program do
   it; Save; Publish. Print, copy to the other sections.
3. The school's **Subjects** (`/subjects`: the usual ones in one click, the school's own, archived not deleted) and **Teachers** are their own pages. Since 2026-11-03 the header has no **Subjects (n)**
   and **Teachers (n)** buttons (a subject is added where it is used, in the box of a period; extra clicks). **Teachers moved out of the
   Timetable on the same day**: they are **Manage school > Teachers** (`/school/teachers`; add in four steps, with a username and password
   for each; see `docs/teachers.md`), and the old address `/school/timetable/teachers` leads there. The Subjects page is still
   `/school/timetable/subjects`, reached from a class's subjects. The two tabs are in the header, at the right of the title; no line under the title.

A teacher's whole week across the school: `/teacher/:teacherId`.

**The week in one save.** The page holds the week as one usual day and what each day does; the server keeps it as timings for all classes.
`PUT /timetable/school-day` takes the rows of every day that has school (a day not sent is a holiday), makes one timing of the days whose
rows are the same (the one with the most days keeps the name of the school's usual timing, the others are named after their days:
"Saturday"), and replaces the school's timings for all classes **together**, after checking the whole new week: the rows, no class following
two timings on a day, and no lesson of a timetable left without its period (`SCHEDULE_IN_USE`, nothing changed). Timings made for some
classes are left alone. Rows changed by hand in the old dialog are made again from the numbers when the week is saved (the page says so).

**A department's timing** is stored as timings with `departmentId` (scope "only", no class named): `loadRules` (the one place every rule is
read) gives them the department's classes **at the time they are read**, so a class moved in or out follows at once. A department timing
with no rows is its **holiday**: `resolveSchedule` returns no timing when the winning one has no period, so the class has no school that day.
They are changed only as the department's week (a PATCH or DELETE of one of them on `/schedules/:id` is refused, `SCHEDULE_OF_DEPARTMENT`),
kept when a class or its department is made inactive (nothing is deleted: a class and a department only become inactive, and come back as they were). A school may have up to 60 timings. Known limit: moving a class to another
department changes its timing without a check, so a lesson in a period the new timing lacks shows red on its grid (and Publish refuses it).

**A class's own days** (`PUT /timetable/class-day`, `ScheduleService.replaceClassDay`, 2026-11-03): `{ classId, days: [{ day, slots }], removeLessons? }`.
Each day sent is the class's own (more or fewer periods; a day with `slots: []` is its **holiday**, even where the school or its department has
school); the days with the same rows become one timing named after the class ("Class 2", "Class 2 - Saturday"), scope "only", that one class,
no department. They **replace** what the class had of its own (the timings that name this class alone), so no days at all sets it back to
following the school; every other timing is left as it is. The rows are checked as any day's; a timing made for several classes that
already covers the class on a day sent is a clash (`SCHEDULE_CLASH`, nothing changed). Lessons that would have no period under the new
timings: those of **other** classes stop the save as in any timing change (`SCHEDULE_IN_USE`); this class's are refused with
`LESSONS_IN_REMOVED_PERIODS` (409; the message names the sections and counts, `details: [{ path: "lessons", message, lessons }]`) unless
`removeLessons: true`, which takes them out of every section's timetable of the class (this year's and the next one's) **after** the timings
are saved (asking again after a failure finds them still there). Unknown class: 404 `CLASS_NOT_FOUND`. The FE builds the rows from numbers
(`utils/classWeek.ts`) and sends only the days that differ from what the class would follow anyway.

**A subject put in that the class does not study** (`PUT /timetable/grid`): any active subject of the school is accepted; after the whole grid
passed the checks it is added to the class's list with the periods it was given, single periods and no teacher. An archived subject, or one
that is not the school's, is refused (`SUBJECT_NOT_AVAILABLE`) and nothing is kept.

## Decisions (change them here, in one place)

* **Lunch is part of a timing, set once.** The wizard makes it from one lunch time; a second timing (Saturday, the little ones) is made
  from its own numbers. A class follows **one timing a day**: a timing is for *all classes*, *only some*, or *all but some*, on some days.
  The more particular timing wins: one made for named classes (a class's own days, see below) beats a department's, a department's beats the
  one for all (2026-11-03: before, a department's and a class's were on one level and clashed). Two on the same level on one day clash.
  A class no timing covers has no school that day.
* **Who may change it**: `TIMETABLE_WRITERS`, `SUBJECT_WRITERS`, `STAFF_WRITERS` = school admin and principal (one line each, in the
  module's `constants.ts`; the FRD has the principal make it and the school admin approve; here both may do both). A teacher may read,
  and sees only **published** timetables. The accountant sees nothing.
* **The unit is a section**, or the class itself when it has no sections (`sectionId` null). Class lists and timetables are per unit and per
  academic year; timings, subjects and teachers last across years.
* **Who teaches a subject of a class** (the list's `teacherId`) can also be chosen outside the timetable since 2026-11-03: on the teacher's page (*Assign class*) and on a class's School Class page (*Teachers of Class 5 - A*), through `PUT /subjects/allotments/teacher` (one subject, the same checks as saving the list). The timetable reads the same list, so nothing has to be copied. `docs/teachers.md`.
* **Backup teachers** (2026-11-06): each subject of a class can also have up to 4 backup teachers in order (`Allotment.backupTeacherIds`, priority 2, 3...). The **main teacher** (priority 1, `teacherId`) is the only one the timetable uses and checks for clashes; a backup has no periods. The class's *Timetable & teachers* page saves the class teacher, the main teachers and the backups together with one Save (`PUT /subjects/allotments/teachers`). Saving a whole list (`PUT /subjects/allotments`) keeps a subject's backups unless the row sends `backupTeacherIds`. `docs/teachers.md`.
* **A teacher is a record with an optional login** (`Teacher.userId` -> a `User` with role `teacher`, made when the teacher is added or later; 2026-11-03, `docs/teachers.md`). The timetable does not need the login: a teacher added by name only still gets lessons.
* **A lesson names a teacher only when it is not the subject's usual one**, so changing the subject's teacher in a class moves all its lessons.
* **No transactions** (standalone MongoDB). A save checks the whole grid against every other class, then writes. Two people saving two
  classes in the same second can still both pass the check; the next read of either shows the clash (red), and Publish refuses it.

## API

All under `/api/v1`. Writers: school admin, principal. Readers add teachers (published only) where noted.

| Method and path | What it does |
| :--- | :--- |
| `GET /subjects?status=active\|archived\|all` | the subjects, each with in how many classes it is taught this year |
| `POST /subjects`, `POST /subjects/quick-add`, `PATCH /subjects/:id` | add one, add the usual ones by name (one request), change / archive / bring back |
| `GET /subjects/allotments?classId&sectionId=none\|id` | what one unit studies, the totals (to place / the week has), the other sections |
| `PUT /subjects/allotments` | replace what a unit studies (`alsoSections`, `withTeachers` give it to other sections too) |
| `GET /staff/teachers?status&search` | teachers, with what they were given this year |
| `POST /staff/teachers`, `PATCH /staff/teachers/:id` | add (with a login if `login` is sent), change, make inactive / bring back (the login follows). The other staff routes (one teacher, a login, a new password, `/me`) are in `docs/teachers.md` |
| `GET/POST /timetable/schedules`, `PATCH/DELETE /timetable/schedules/:id` | the school's timings (one by one: used for timings of some classes) |
| `PUT /timetable/school-day` | a week in one save: `{ departmentId?, days: [{ day, slots }] }`. Whole school: a day not sent is a holiday. A department: every day, a holiday with `slots: []`. Answers every timing |
| `PUT /timetable/class-day` | a class's own days: `{ classId, days: [{ day, slots }], removeLessons? }` (see above). Answers every timing |
| `DELETE /timetable/school-day/:departmentId` | the department follows the school's timing again (refused while a lesson would lose its period) |
| `GET /timetable/grid?classId&sectionId` | one unit's week: its days and rows, lessons, subjects, teachers, what other classes take, the checks |
| `PUT /timetable/grid` | save the whole grid (409 `TIMETABLE_CLASHES` with `dXpY` paths when it cannot be); `changes` says what a new teacher of a period means (see "A period's teacher changed") |
| `PUT /timetable/lesson-teacher` | one period of one lesson for another teacher (see "Clash list on a refused timing save") |
| `PUT /timetable/one-day`, `DELETE /timetable/one-day/:id` | (2026-12-10, `timetable.edit`) one period of one date is given to another teacher, or that is taken back |
| `PUT /timetable/teacher-periods` | (2026-11-13, `timetable.edit`) a teacher is given a subject of a class AND its days and periods in one request: `{ classId, sectionId, subjectId, teacherId, periodsPerWeek?, slots: [{day, period}] }` (`periodsPerWeek` only for a subject the class does not study yet; left out, the slots say it). Everything is checked first and a refusal changes nothing: 400 `teacherId` (not the school's / left), 400 `periodsPerWeek`, 400 `slots` (more periods than the subject has a week, counting those already in the timetable; the same period twice), 409 `PERIOD_TAKEN` (the class has another subject there: "Monday period 3 already has Mathematics"), 409 `TIMETABLE_CLASHES` (the teacher is teaching another class then, does not come that day, the class has no such period). Then the subject goes to the teacher (`AllotmentService.assignTeacher`) and the lessons are kept (`GridService.save`); the lessons name nobody, they follow the subject's teacher. Answers the class's grid. `services/teacherPeriods.service.ts` |
| `POST /timetable/grid/publish` | not used by any screen: saving makes a week live |
| `POST /timetable/grid/autofill` | the program's proposal for the empty periods (not saved) |
| `POST /timetable/grid/copy` | give a saved timetable to the class's other sections |
| `GET /timetable/teachers/:id` | one teacher's lessons across the school |
| `POST /timetable/teachers/:id/replace` | give all of a teacher's classes and lessons to another (a teacher who left) |
| `GET /timetable/overview?search&status` | the steps and every unit with where it stands (filtered by the server) |
| `GET /timetable/published` | the units whose timetable is published |
| `GET /timetable/my-class` | (2026-12-03, teacher, `timetable.view`) the classes the teacher holds a post in (class teacher, Mother teacher, helper): each with its **published** week (`week` null until published), `subjects` (teacher, periods a week, days), `today` (a holiday or a special day's timing, each period's subject and teacher, the substitute put in) and the week's `examDays`. The *Class time table* tab of the teacher's page *Time table* (`/class-timetable`). `services/myClassTimetable.service.ts` |
| `GET /timetable/my-week` | (2026-12-03, teacher, `timetable.view`) their own periods: each day's rows with the class, subject and time (a row with none is **Free**), today with the substitutions (`inPlaceOf`, `takenBy`) and holidays, and each class they teach with its subjects (`published` false: its periods are not known yet). *Time table > My periods*. `services/myWeek.service.ts` |
| `GET /timetable/special-days`, `POST`, `PATCH/DELETE /timetable/special-days/:id` | (2026-11-22) days with a timing of their own: `{ date, endDate? (days in a row, up to 31), title, classIds (none: whole school), slots (none: no classes), activity? { name, start, end }, note? }` (a `payment` sent is dropped since 2026-12-07). The date must be inside the running academic year (400 `date`). Today or a day to come only (400 `date`; 409 `SPECIAL_DAY_OVER` to change or take off a day that is over); 409 `SPECIAL_DAY_CLASH` when two of one date share a class (or one is for the whole school). The classes' parents and teachers (everyone for the whole school) get a `timetable.special_day` bell. `services/specialDay.service.ts` |
| `GET /timetable/arrangements?date` | (2026-11-22) the day's arrangement: `away` = teachers marked Absent / Leave (today also `not_in`: with periods, not checked in), each with that day's lessons from the published timetables (a special day's periods for its classes) and the `free` teachers for each (not away, come that weekday, nothing else then in any class, medium or arrangement; fewest periods first, `in`/`full` flags); `holiday` for a holiday or a whole-school day without classes |
| `PUT /timetable/arrangements` | `{ date (today only), classId, sectionId, period, absentTeacherId, substituteTeacherId \| null }`: puts a free teacher in for that lesson that day only (`Substitution`), or takes them off. 409 `NOT_AWAY`, 409 `TEACHER_NOT_FREE`. The teacher put in (and the one taken off) gets a `timetable.substitute` bell. Answers the day. `services/arrangement.service.ts` |

## The rules the server holds

**Timing.** At least one period, at most 12; a period 10 to 60 minutes, a break up to 180; rows in order and not overlapping; one lunch;
no two timings for the same class on the same day; a timing cannot lose a period, a day or a class that a timetable has lessons in
(`SCHEDULE_IN_USE`).

**What a class studies.** Each subject once; the subject and the teacher are the school's and still active; 1 to 20 periods a week; blocks of
1 to 3 and periods in whole blocks; a choice has two or more subjects with the same periods and block and never one teacher; the periods
(a choice counted once) must fit the class's week (`PERIODS_DO_NOT_FIT`); a subject with lessons cannot be taken off
(`SUBJECT_IN_TIMETABLE`); a new teacher must be free at every lesson of the subject.

**A timetable (errors stop the save).** A lesson in a period the class has on a day it has school; a subject the class studies; the teacher
active, coming that day, and **not teaching another class at an overlapping time (compared by the clock, not the period number)**; a room
used by one class at a time; only the subjects of one choice share a period.

**Warnings (saved and shown).** A subject with fewer or more periods than allotted; no teacher; a subject back to back or more than twice a
day; a double period broken; a teacher over their daily or weekly limit; a choice with a subject missing from a period.

**The program's fill** (`autofill.ts`) keeps what is there, places choices, double periods and the busiest teachers first, spreads a subject over
the days, never puts a teacher in two places or on a day off, and says what it could not place. The same seed gives the same arrangement.
**Packed from the first period** (2026-11-09): a period that leaves a gap before it costs more than any other choice, and of the rest the earlier
one wins, so a filled day has no free period before its last lesson and the grid's *Class ends* is the end of that day (test: *packs each day from the
first period*, every seed). A teacher who is busy then can still leave a gap: it is only a preference.

**One teacher, two places: every door, audited (2026-11-18).** "Nobody is in two places at the same moment" is held by the CLOCK (`TEACHER_BUSY`, 409, naming the
other class and subject), not by the period number, and a period that only touches another (one ends as the next starts) is fine. It is checked at every
door that can put a teacher in a period: *Save the timetable* (a lesson that names the teacher, or the teacher of the class's subject list), *Assign class*
(`teacher-periods`), *Fill the empty periods* (never given a busy teacher), *Copy to other sections* (the clashing lessons are left out and said), *Replace a
teacher* and a new teacher for a subject (checked before they take the lessons). Three holes were found and closed:
1. **Two saves at the same moment.** The checks read the database a moment BEFORE the write and there are no transactions, so two classes saved together
   with the same teacher were both kept (3 classes, one teacher, one period: all three saved). `GridService.save` and *Copy* now check once more AFTER
   writing (`settleRace`): a timetable that meets a clash against what is stored now is put back as it was and refused. Both may be refused when they land at the
   same instant (never both kept): the person saves again.
2. **A timing change.** Hours are a separate thing from lessons: a class starting earlier, or the usual day starting later, could put two lessons on top of each other
   with no word. Every timing save (create, change, delete, school week, a class's own days, a department's) now asks `assertNoNewClashes`
   (`services/timingClashes.ts`): every timetable of the open years is checked under the timings as they would be, and the change is refused (`TIMETABLE_CLASHES`)
   for the first TEACHER or ROOM clash it brings that was not there before. An old clash is not blamed on a change; the winter shift (everything together) keeps every gap.
3. **Two mediums.** A teacher of English and Hindi medium is one person (one login, a record on each side) and each side only read its own timetables.
   `World.outsideBusy` (`world.ts`) now adds the other sides' lessons of the people this side shares with them (same login; the other side's year with the same name) to
   `busyFrom`, so a lesson on one side takes the teacher's time on the other (the message says "Class 1 - A, English Medium"). Not narrowed for a teacher's own published view.
Also known and kept: a day off given to a teacher who has lessons that day is accepted; the timetable then shows `TEACHER_OFF` (an error) and cannot be published.
Tests: `timetable/__tests__/teacherClash.scenarios.test.ts` (19) and `teacherClash.mediums.test.ts`.

**The class teacher takes the first period (2026-11-17).** *Fill the empty periods* (`autofill.ts`, `classTeacherId`, set by `ToolsService.autofill` from the unit's
`ClassTeacher`) gives the first period of every day to a subject the class teacher teaches in this class, alone and in single periods (not a double
period, not a choice): shared between their subjects as their periods are, one a day. A day whose first period is already taken (lessons already there
are never moved), or on which they are busy in another class or do not come, goes on as before; a class with no class teacher, or one who teaches
nothing in it, is filled as it always was. It is a default of the fill only: any period can be changed by hand after. The class timetable's toolbar
(2026-11-17): Fill, Periods & time, **Class teacher** (the same button as the class page: *Add class teacher*, or *Class teacher: Name*, a click lists the
teachers and a change asks first), then Copy to other sections / Save the timetable at the right. Print, Add a teacher and Take back to a draft were
taken off the toolbar (the server routes `grid/unpublish` etc. stay), and so was the **Mother teacher** box of a Pre-Primary class: its class teacher IS the
mother teacher (the Class teacher button is the one; the teacher list of a period tags them "Class teacher"), and still takes the periods that have no
teacher. **No class teacher** is at the foot of the Class teacher button's list (class page and timetable, 2026-11-17): it asks first, naming them,
then sends the class with no teacher (`PUT /staff/class-teachers { teacherId: null }`); in a Pre-Primary class the periods that had them have no teacher until Save.

**Winter shift (2026-11-17).** The school changes its timing by hand (no dated "winter timing"): in the *School timings* page, moving *School starts*
moves the usual day's lunch and short break and every "Different" day of the week by the same minutes. The classes and departments with hours of
their own each have a tick, none ticked (see below). The API still takes `shiftOthers` / `shiftOnly` (whole school only, at most 12 hours either
way, nothing past midnight), which moves other timings by the same minutes; the web no longer sends them.

**The tick: follow the school's times (2026-12-19, owner: "tick ko aisa bana do").** Moving only by the minutes the start moved left a class's periods
out of line with the school's, so a teacher met herself. Now, whenever the school's week is changed, each class and department with hours of its own is
offered **Put these on the school's times too?**; a ticked one gets the school's rows (assembly, periods with their own lengths, breaks, lunch), day by
day (`followSchool`, `utils/schoolWeek.ts`): on the school's usual day as many periods as it has; on a day the school keeps different, no more than
the school has that day; a day the school is closed is left out. Only a class or department that a tick would change is listed. The box says each day that differs. Changing a tick takes away the clash list of the
last refusal.

**One save (2026-12-19).** What changes for classes and departments goes with the school's week:
`PUT /timetable/school-day { days, retimed: [{ id, days: [{ day, slots }] }] }` (whole school only; an id that is not another timing of the school
changes nothing). Days with other rows become a timing of their own for the same classes; a timing sent with no day is taken away. A department whose
days are no longer the school's usual days is given them here too (its own holiday stays), not in a second request, so a refusal leaves nothing half
saved and the clash check sees everything together.

**The past keeps its timing (2026-11-17).** A timing has no dates, so every save of the timings (`create`, `update`, `remove`, `replaceSchoolDay`,
`replaceClassDay`, `removeDepartmentDay`) first REMEMBERS what it replaces (`timetable/models/BellScheduleVersion.ts`, `services/scheduleHistory.ts`):
once for each day of change (`until` = that day in India; a second save the same day keeps the first copy), only when the school already had a timing. A
day is read with the oldest remembered version whose `until` is after it, else with the timings as they are now (`attendance/services/schoolDays.ts`:
teachers' attendance, the classes still to take attendance today, the school's day on the dashboard). So a Saturday taken off later is still a school
day, and a teacher's absence, before the change, and an old day says the hours it had. A teacher's mark (present, late by N minutes) is stored when it
is made and never recomputed. Not covered: a class's timetable grid and week view show the timing as it is now (they are about the future of the timetable).

## Real cases covered

Lunch and breaks that are the same for the school; a half-day Saturday; different timings for the little ones or a shift; periods of different
length per class group; double periods for labs; third-language style choices taught side by side; part-time teachers (days off); teacher load
limits; rooms (labs, ground) used by one class at a time; a section with its own subjects (a stream) or sections sharing a list; a class with
no sections; a teacher who leaves (give everything to another, checked first); changing a timing in use (refused with the place named);
archiving a subject or teacher in use (refused); deleting a section or class (its lists and timetables go); next year (the sections, what
they study and their timetables can be copied as drafts); print; draft and published.

## Mother teacher way (Pre-Primary, 2026-12-03)

A Pre-Primary class has a switch over its week: **Mother teacher** or **Subject teachers** (the grid, as for every class). Kept on the timetable
(`Timetable.style`, sent with `PUT /timetable/grid`; left out it stays). Only a class of the Pre-Primary department takes it (409 `NOT_PRE_PRIMARY`).

* **A day at a time:** one subject a day, and another after the lunch if wanted. The week is the same cells as any other; on Save every lesson is
  the class teacher's (the mother teacher). No warnings about how often or how much a subject comes. A day made period by period shows
  "Several subjects" until one is picked.
* **Helper teacher:** `PUT /staff/class-teachers/helper {classId, sectionId, teacherId|null}` (`ClassTeacher.helperTeacherId`). Needs a class
  teacher (409 `NO_CLASS_TEACHER`), is not that teacher. In a mother way week the helper is busy in every period that has a lesson, so is never in two
  places (409 `TEACHER_BUSY`). The helper takes and sees the class's student attendance and sees its students' leave without answering it: the school changes this on the
  Permissions page (**Helper teacher**; docs/permissions.md). Nothing else of the class.
  Made the class teacher, or leaving the school, takes them off.
* **Not built:** the helper in the teacher's own week, in Leave & arrangements (a helper may be offered as a substitute; an absent helper asks for
  none) and in the parent app; the helper's days off are not checked.

## Special days, arrangements and a year that is over (2026-11-22)

* **Special day** (button on School timings, list in the Special days card): a PTM, a half day, the annual day (a list, and Other to type a name;
  2026-11-23), one day or days in a row (`date` to `endDate`, up to 31; a last day left empty is one day), for the whole school or some
  classes, with that day's timing (DayFields, starting from the usual day) or no classes. A whole-school one is read by the teachers' attendance
  (`attendance/services/schoolDays.ts`: its hours; no classes = a non-working day named after it); one for some classes leaves the school's day.
* **What happens on it** (2026-12-04): besides the classes, an optional **program** (name, from, to) and a **note for parents**. The **money to
  bring** box was removed on 2026-12-07 (owner chose "Event alag, link ho"): money a child pays for a program is an event's (docs/events.md). Old
  saved amounts stay in the database and are not shown. 15 August and 26 January stay holidays; a special day on them shows
  the program and nobody's attendance is taken.
* **Where it is seen**: the calendar (`GET /classroom/calendar` gives `special`), with a colour of its own; a click on the day says for whom, the class
  hours, the program and the note. Those with `timetable.edit` add, change and take one off there too (the same window as School timings;
  `components/timetable/SpecialDayWindow.tsx`). Both dashboards list it under Coming up and, on the day, in a line on top. Parents:
  `GET /parent/children/:id/special-days` (the app's screen is not built).
* **Attendance**: no classes but a program (whole school): the teachers' day is the program's hours, students' attendance is not taken. No classes and
  no program: a holiday for everyone. No classes for some classes: their attendance is refused (409 `NO_CLASSES`) and they are not in the not-taken list.
  With classes and a program, the teachers' day goes on till the program ends.
* **Days in a row that have begun**: changing them makes the change from today on (the days over keep the old record, ended yesterday); taking them
  off ends them yesterday.
* **A teacher on leave, in the class's timetable** (2026-12-31, the owner: "approve ke baad ... us period par free period aa jaye, likha ho teacher on leave"): on the dates of an
  approved leave, or a day the school marked Leave, the period says **Free period · Teacher on leave**; with a substitute, the subject with that teacher and "Meena Singh on leave".
  A day they came after all is an ordinary one, and a period given to another teacher for the date follows that teacher's leave. Nothing of the timetable changes. `classLeaves.ts`:
  `leaves: { periods, spans }` on the grid (the dates of the week asked for; every leave from its first day to its last) and `leaves` on `/timetable/my-class`. Shown on Class
  timetables (over the week a button for each leave now or to come opens its week), the School Class page (which reads the week the school is in), a class teacher's Class time
  table and the staff app's two class timetables; a Mother teacher week has it as a tag on the day. The parent app does not get it.
* **Arrangements** (its own sidebar row, `/school/arrangements`; until 2026-12-30 "Leave & arrangements", when the leave requests went to the one Leave page and an old
  `?view=leave` link goes on there; `?date=` opens a day, from Arrange periods on an approved leave): one day's away teachers in two
  tabs (Absent & on leave / Not checked in, today only), each period with a list of free teachers and Assign (Change / Remove once put in). Today and
  up to 60 days ahead can be changed (`ArrangementDay.editable`); a day that is over is only read. A teacher with an **approved leave** is "On leave"
  on every working day of it and is left out of the free lists, so the arrangement is made ahead; one marked present anyway (they came) is not away.
  Taking the leave back deletes the substitutes put in for those days and tells each ("Arrangement taken off: X is back"). The timetable itself is not changed.
  What teachers and staff send: see `docs/attendance.md` > "Leave of the teachers and the staff".
* **A teacher who was away comes** (2026-11-24, user: "arrangement ke baad absent teacher aa gaya to wo screen se gayab ho jata hai, substitute ko cancel ka bell nahi jata,
  wo busy gina jata hai. Teacher aate hi arrangement apne aap cancel ho aur substitute ko bell jaye ... meena beech mein aa jaye to baaki time wo class le, dev free ho, ye
  optional rahe ... dikhe ki kis teacher ne kitne min class li"). The class waits for a late teacher: nobody is put in on their own. When she checks in, or the school marks her
  Present (`TeacherAttendanceService` -> `ArrangementService.teacherArrived`): what was arranged for her **today** and **has not begun** (period start later than both her
  arrival and the clock) is taken off, each substitute gets "Arrangement taken off today: ..., X is back", and the substitute is no longer counted busy then; her class's attendance
  given to someone else is taken off too unless it was already taken (the cover teacher is told). A period **over** stays (the substitute took it). A period **going on** stays
  until the school presses **"Meena takes the rest"** (optional; `POST /timetable/arrangements/hand-back`, `Substitution.handedBackAt` = now): from then the substitute is free, gets "Meena
  took over ..., you had the class for 30 of 40 min", and the lesson shows "Kiran Rao 30 min · Meena Singh 10 min". Left alone, the substitute keeps the period and it shows
  "Kiran Rao 40 min" once over. Her card stays on the page (status **Arrived**, "Arrived 09:00") with only the periods that had a substitute; nothing more can be arranged for her
  (409 `ALREADY_ARRIVED`). A correction of a day that is over changes nothing.
* **A class teacher who is away: her class's student attendance** (2026-11-24, user: "class teacher absent ho to us class ki student attendance koi nahi le sakta ...
  kisi aur teacher ko assign kar do jo pehla period le"). Only the class teacher takes a class's attendance, so on a day she is away nobody could. Each away teacher who
  is the class teacher of a class (or section) has, under her periods, a **Student attendance** row for it: a list of the teachers who take a period of that class that day
  (their own lesson there, or one they were put in for; the earliest period first, so the one with the class when the day begins comes first; they must be there that
  day and have a login) and **Assign** (Change / Remove once given). The teacher chosen takes that class's attendance **on that day**, and when she is on an approved leave of several days (user: "jab tak teacher leave par hai tab tak dusra teacher hi attendance lega")
  **on every day of it**: one Assign gives it from that day to the leave's last day (a record for each day; the row says "Class teacher is on leave till 26 Nov" and the chip
  "Dev Patel · till 26 Nov"; Change and Remove act **from that day on**, the days before stay as they were; the teacher gets one bell for the days). A teacher marked
  absent for a day (no leave) is covered for that day only. The cover has the day's sheet and its save
  (`AttendanceCover`, `PUT /timetable/arrangements/attendance`, 409 `TEACHER_NOT_AVAILABLE` / `NOT_AWAY`, 400 for a day that is over). Nothing else of the class is theirs: no
  register of the week, no other day, no diary or tests (unless they teach a subject there). Their home lists the class with "Takes attendance today" (`coversToday` on
  `GET /classroom/my-classes`), the class page shows the Attendance tab only, and a bell (`timetable.substitute`) opens it. A class teacher on an approved leave is
  away on every working day of it even with no period of her own that day. Taking her leave back takes the covers away and tells each teacher. The school still only looks:
  it never takes a class's attendance.
* **A year that is over**: Class timetables shows the class's week read only (`ClassWeekView`, "Read only"), no editor; School timings sends
  the person to Class timetables; Arrangements says the year is over (`RunningYearRoute`). The server refuses every change then anyway (`YEAR_READ_ONLY`).

## Not built (say if you want it)

Arrangements for a day a teacher is absent but did not ask for leave (only an approved leave, or a mark on the day, makes a teacher away); alternate-week patterns and "2nd/4th Saturday off" (needs the school calendar);
teachers signing in to see or propose changes; parents' and students' views (the portals are not built); exam timetables; building the
*next* year's timetable before it is switched on (it can be copied, then changed after it is on); one teacher's workload report across years.

## Tests

* Backend (`npm test`, needs the Docker MongoDB): `staff/__tests__`, `subjects/__tests__`, `timetable/__tests__` (rules, checker, autofill, grid,
  tools, in-use guards, year copy, isolation of every route; `modelRegistry.test.ts` lists the year-free models).
* Backend, a department's timing: `departmentDay.test.ts` (followed by its classes and by a class added later, holidays beat the school's
  day, replaced not added, given back, lessons protected, one school only, kept on a class delete, gone with the department, not changed one
  timing at a time); a new subject from the grid: `gridNewSubject.test.ts`.
* Backend, the week in one save: `timetable/__tests__/schoolDay.test.ts` (days grouped, replaced not added, the usual name kept, timings of
  some classes left alone, a lesson left without its period refused with nothing changed, boxes named by day, a clash, who may, one school only).
* Backend, special days and arrangements (2026-11-22): `timetable/__tests__/specialDays.test.ts`, `arrangements.test.ts` (also: the days to come of an approved leave, 2026-11-24), `attendanceCover.test.ts` (the class attendance of an away class teacher, 2026-11-24), `arrival.test.ts` (a teacher who was away comes, take the rest), `shiftOthers.test.ts` (`shiftOnly`, `retimed`).
* Frontend (`npm test`): `utils/__tests__/timings.test.ts`, `schoolWeek.test.ts`, `timetable.test.ts`; `pages/school/__tests__/Timetable*.test.tsx`, `Arrangements.test.tsx`, `ClassTimetables.test.tsx` (a year that is over);
  `components/timetable/__tests__/ClassSubjectsEditor.test.tsx`.
* A browser journey (real Chrome, throwaway backend 5001 / app 5174 / database `school_erp_md`) walks the whole flow: timings, subjects,
  teachers, class subjects, the grid (fill, clash, save, publish, copy), a teacher's week, a teacher who leaves, a phone width.

## Problems found while checking the whole flow, and what was done

Found by walking the flow in a real browser (a fresh school, 16 steps) and by a whole-school test (11 sections filled one after the other, then
every teacher's week checked by the clock). None needed a change to an old module except one added choice on the next-year form.

| Problem | What happened | Fix |
| :--- | :--- | :--- |
| Two inputs with one name | the lunch box and the lunch row of the day were both "Lunch from": a screen reader (and a test) could not tell them apart | the rows are now "Lunch starts" / "Period 3 ends" |
| Page scrolled sideways on a phone | the hidden header of a table (`sr-only`) is positioned outside the scrolling box and widened the page; the grid's column also grew to the table's width | the scrolling cards are `relative`; the grid column is `min-w-0` |
| Grid too cramped | the side panel left each day 100 px, Thursday to Saturday were cut off | the subjects sit in a strip above, the grid has the whole width, fixed equal columns, name and teacher on two lines |
| "Copy to other sections" gave almost nothing | sections that share a teacher cannot be in two places at one time, so most lessons were left out | the dialog says so and points to "Fill the empty periods", which fills around the teachers |
| Saturday half day was a trap | the first timing starts on Monday to Saturday, a Saturday timing then clashed | the server's message names the class, the day and the other timing; the dialog says "Is Saturday a half day? Take it off here" |
| Saving a class's subjects asked the server again | the list was read again after the save | the save's answer is put into the read (one request) |
| Status regions looked alike | the toast area is also a status region, so a screen reader and a test found two | each status of these pages has its own name |
| A heading's list could not be opened a second time | after a pick the box keeps the focus, and a list that opens on focus does not open on a click in a focused box (found by the older bulk-upload journey) | a click on the box opens the list when it is closed; a test for it |
| Next year started empty | the sections were copied but not what they study or their timetables | the next-year form has "Copy what each class studies and its timetable" (drafts; the running year is not touched) |

Known limits (said, not hidden): two people saving two classes in the same second can still both pass the check (no transactions): the next read
shows the clash in red and Publish refuses it; the program's fill is a rule of thumb, not a search for the best timetable, so a very tight school
(teachers with almost no free period) may get "Maths: 2 missing" and has to move a lesson by hand.

## Fully custom timing (2026-12-19)

Reverses "every period the same length" (2026-11-22). Frontend only; the server already took any rows (a period 10 to 120 minutes).

- **Each period** is the default. **Time of each period** gives any period its own (`DaySetup.periodLengths`, `withPeriodLength` in
  `utils/timings.ts`). A lunch or short break after that period moves by the same minutes. **All N min** takes the own times away.
- A lunch, short break or end of day inside a period cuts that period short. It is said, with a button to move it, and Save stays open.
- A day set by hours (Pre-Primary): a bit left over that is too short for a period is added to the last one.
  It has **Time of each period** too (`withHoursPeriodLength`, `utils/departmentDay.ts`): the other periods keep their times, so a lunch after the
  changed one and **School ends** move by the same minutes.
- A period cut by a lunch or a break keeps the length it is meant to have (`slots[].fullMinutes`), so it is not read back as a time of its own and
  grows again when the break is moved. Rows saved before this have none: the one-off
  `npm run migrate:cut-periods` (backend; safe to run again, run it once when this is deployed) gives them the day's usual length; **All N min** does
  the same for one timing.

## Clash list on a refused timing save (2026-12-19)

A timing save that would put a teacher or a room in two places is still refused (`TIMETABLE_CLASHES`), now with every new clash in `details[].clash`
(both lessons, the hours they would have, and the teachers free both now and then, in every week the lesson is taught in). Every week 1 to 4 and every
open year (this one and the next) is checked; a clash says its `week` and, for another year, its `year`. Up to 40 are listed and
`details[0].total` says how many there are. The web lists them under the save (`TimingClashList`), with **Change teacher**
(`PUT /timetable/lesson-teacher { ..., week }`: one period of that week's own timetable, saved at once; the main teacher and who writes the chapters
stay; the school's History says who did it) and a link to the class's timetable (`?week=N`; the page opens on that week). Rooms, helpers and another medium's lessons are listed but not
changed there.

## Teacher timings (2026-12-04)

The user: "teacher jaldi nahi jaati ... teacher timing default school ki timing, magar kisi department ke teacher baad mein jaate hain ya pre-school ke
jaldi jaate hain to wahan se manage ho jaye."

* School timings > **Teacher Timings** tab. Everyone keeps the school's time; a department may be given **Comes at / Leaves at** and the days
  (model `TeacherTiming`, one per department, year-free). **Same as school** takes it away.
* API (`timetable.edit`): `GET /timetable/teacher-timings`, `PUT|DELETE /timetable/teacher-timings/:departmentId`.
* It changes only the teacher's Time table and home (`/timetable/my-week`, `/my-day`): rows outside their hours are left out (a lesson outside
  them still shows), period numbers stay the school's, and `hours` is sent so the page says "Your time". A whole-school special day is untouched.
* A teacher of several departments (taught, helper, class teacher) has the earliest coming and the latest leaving; a department without its own
  counts as the school's time.
* **Not changed:** teacher attendance (Late / Absent go by the school's time, the user's choice), substitutes (arrangements do not look at it),
  the admin's view of a teacher's week.
* The window warns, and still saves: leaving before the department's classes end, coming after they start (`classHours` on the GET, per day), or a
  time more than two hours before the school starts or after it ends (`utils/teacherTiming.ts`).

## Weeks 1 to 4 (2026-12-06)

A class's timetable was one week repeated for ever. Now a class has a timetable for **Week 1** and may have its own for **Week 2, 3 and 4** (the owner:
"7 ko Monday English, next Monday kuch aur"). Web only to change; the mobile app reads the week the school is in.

- **Which week a date is in** (`weekOfDate`, `timetable/time.ts`; the same in `school_mob_app/.../classModel.ts`): a school week is Monday to Sunday and is numbered
  by the day of the month its **Monday** falls on: 1st-7th Week 1, 8th-14th Week 2, 15th-21st Week 3, 22nd on Week 4 (a month with a fifth Monday has two
  Week 4s). The whole Monday-Sunday week has one timetable, even across a month end. If the owner means a 4-week rotation instead, this one function changes.
- **Stored**: `Timetable.week` (1 default). The week 1 document is the class's own (status, style, who published it); a document with week 2-4 is that week's own
  lessons and exists only after someone saved that week. A week with none **follows Week 1**. Index `one_timetable_per_unit_week`; `server.ts syncIndexes()` replaces
  the old one on restart. `BASE_WEEK` (`{ $nin: [2,3,4] }`) finds the class's own document, also for documents made before weeks (no migration).
- **Reading**: `loadWorld(tenant, year, { week })` gives every class's timetable as that week has it, so every rule (clashes, teacher's week, arrangements) works per
  week unchanged. A request about a date asks for `weekOfDate(date)`: `readDay` (arrangement, my-day, attendance cover), my-class timetable, the parent's child timetable.
- **Clashes** are checked inside one week. Saving **Week 1** also checks the weeks that follow it (those with no timetable of their own); the message says
  "In Week 3 (it uses this timetable too): ...". Publishing checks all four weeks.
- **API**: `GET /timetable/grid?week=` (answer has `week` and `weeks: [{week, own}]`), `PUT /timetable/grid { week }`, `DELETE /timetable/grid/week?week=2..4`
  (back to following Week 1; refused with a clash if Week 1's lessons would put a teacher in two places that week), `POST /grid/publish|unpublish { week }`
  (the class is published as a whole; `week` only says which week the answer shows), `POST /grid/autofill { week }`.
- **Web**: `components/timetable/WeekTabs.tsx` above the grid (Week 1-4 with their dates, "Same as Week 1" for a week with its own). Another week is not
  opened while the grid has unsaved changes.
- **The page opens on the week going on** (2026-12-31, the owner), another class too; `?week=1..4` in the address wins (`openingWeek`, `utils/timetable.ts`). In a
  month's fifth Monday week that is Week 4, on its next dates. The week going on is shut only after its Sunday. A year that is over shows Week 1.
- **Save asks "Save for which weeks?"** in a week (2-4) that is the same as Week 1 (`SaveWeeksDialog`): **Every week** (or "Week 1, 2 and 4" when Week 3 has its own)
  saves Week 1, **Only Week 4** gives that week a timetable of its own. A week with its own, and Week 1, save without the question.
- **Teacher timetable** (admin, `GET /timetable/teachers/:id`, 2026-12-19): the timetables of the week today is in (a closed year: Week 1).
- **Not done**: Copy to other sections copies Week 1 only; Fill / Copy for Weeks 2-4 as a whole; the class-timetables list (overview) counts Week 1 only; a teacher
  leaving only empties the lessons that named them in Weeks 2-4 (they follow the subject's teacher).

## A period's teacher changed (2026-12-10)

Owner: "Social Science Ritu padhati hai aur maine Arvind ko assign kar diya, to puche: ek din ke liye ya har week? Subject ka main teacher kaun hai, exam
kaun banayega?" When a **saved** lesson is given to someone else in the web's class timetable, a window asks **How long will <teacher> teach?** and names the
subject's main teacher. A lesson put in just now, "No teacher" and the main teacher are not asked about.

| Answer | Timetable | Main teacher, exam chapters | Class work, homework, class tests |
| :--- | :--- | :--- | :--- |
| **From now on** | every period of the subject in the class, in every week | the new teacher | the new teacher |
| **Only this period, every week** | that period | unchanged; the new teacher writes the chapters only when ticked | both |
| **Only on the dates I choose** | unchanged; those dates only | unchanged | the new teacher, class work and homework of those dates only (no class test) |

- A subject with **no main teacher** has the one the published timetable gives it to (the owner: "jo pehle assign kiya wahi main teacher"): with two or
  more, the one with **more periods** (as many each: the one first in the week; Week 1's lessons decide, `services/mainTeacher.ts`). They write its
  exam chapters from that moment, and **Save** or **Publish** of a published timetable keeps them as the main teacher; their lessons then follow the
  subject's list. Not kept when that would put them in two places, and never for the class teacher of a Pre-Primary class (their periods go to the next
  class teacher). A draft keeps nobody; there an "every week" answer keeps the one with the most periods, else the previous teacher.
- The dates offered are the period's days from today to the end of the month on screen, under Week 1 to Week 4, whichever week tab is open, and on
  until all four weeks are there (2027-01-01, the owner: "date sab dikhe, Week 1 se Week 4 tak"). The date of the week on screen starts chosen. A day without school for
  the class (`GET /classroom/days-off`) says "Holiday" and cannot be chosen; the server refuses it too (`NO_LESSON`). The timetable must be published.
- **Class teacher on the teacher's page** (2027-01-01): beside the Week 1 to 4 tabs a button says "Class teacher: Class 2", or "Assign class teacher" with none.
  Its window lists the class with **Remove** (asked first), and below it another class can be chosen (they leave the old one).
  The Classes & subjects table under it only shows the "Class teacher" tag (no cross, no second button) and keeps all a class's subjects together,
  also the periods of another teacher's subject, in the class's colour of the timetable above (`TeacherClassesTable`, `utils/classTones.ts`).
- **Server**: the first two go with Save as `changes: [{ subjectId, teacherId, previousTeacherId, scope: "always"|"period", topics }]`
  (`services/teacherChange.ts`; the other weeks are checked for clashes before anything is written). The week saved is kept as the cells sent it.
  Chapter writers besides the main teacher are `Allotment.chapterWriterIds`.
- **One day** is a `Substitution` marked `planned` (`services/oneDay.service.ts`; 409 `NO_LESSON`, `NO_TEACHER`, `SAME_TEACHER`, `TEACHER_NOT_FREE`).
  It is not taken off when the usual teacher checks in or takes a leave back, and the grid lists it (`oneDay`, from today) with Remove. The teacher gets
  the arrangement bell.
- With a Week 2, 3 or 4 on screen the second answer is that week's only, and the window says so.
- Not done: the mobile app has no screen to change a timetable (website only); in a Pre-Primary class a subject put on a whole or half day, and the
  Mother teacher way, are not asked about; subjects side by side in one period are not asked about.

## Days that are over are shut (2026-12-10)

Owner: "jo date nikal gayi hai wahan koi change nahi kar sake, disable rahe". In the web's class timetable a day whose date (in the week and month on
screen) is before today is greyed and cannot be clicked; the Mother teacher way's boxes of that day too. Putting a subject or teacher on one day does not
spread to those days, and Empty the whole week keeps them. A week that is over altogether opens on next month's dates, all open. The timetable is one
repeating week, so this is not a record of the past: **From now on** and the class teacher still reach every day, and a change made on a later date shows
under the earlier dates as well. The server does not refuse (the app cannot change timetables). `openingDate` in `utils/timetable.ts`.

## "Fill the empty periods" taken away (2026-12-07)

Owner: "yaha ye fill the empty periods button hatao". The class timetable has no Fill the empty periods, Try another arrangement or Undo the fill buttons; periods are put in by hand.
The "periods a week and teachers" window that only opened from that button is gone from this page too: a subject's periods a week are set from the teacher's Assign class or the class page's teachers.
The server's `POST /timetable/grid/autofill` is still there, but nothing calls it.

## No drafts: Save is all there is (2026-12-11)

Owner: "time table ka draft ka system mt rkho, direct save bss aur y empty the whole week wala button hatao". **This replaces every mention of draft,
Publish and "published only" above.**

- A saved week (any of Weeks 1 to 4) is what the class's teachers and parents see at once. `GridService.save` calls `goLive`; Copy to other sections
  does too, and a new year's copied timetables are made live.
- The first time a class's week goes live its teachers are told ("Time table of X is ready"); later saves do not tell them again.
- `Timetable.status` stays in the database (`published` = has been saved with lessons). Drafts kept from before are made live when the server starts
  (`services/drafts.ts`). `POST /grid/unpublish` is removed; `POST /grid/publish` is still there, but no screen calls it.
- Web and app show no Draft/Published label (the app's list says **Made** / **Not made**).
- **Empty the whole week** is removed (web; the app never had it).
- Leaving the web's class timetable with changes that are not saved asks **Save the timetable?**: Save (then goes on; a refusal keeps the page and says
  why), Leave without saving, Cancel (`SaveLeaveDialog.tsx`).

## Assign class is on the class's timetable (2026-12-11)

The owner found the separate Assign class screen confusing: it showed the class's week again, beside a form. It is gone.

* **Assign class** on a teacher's page (needs `teachers.edit` and `timetable.edit`) opens `/school/timetable?teacher=<id>`. The links
  **Open timetable** and **Put in timetable** of a class card carry the teacher too, with that class picked.
* A line above the week says *Assigning <name>*, with **Done**. That teacher comes first among the teachers of whatever period is clicked.
  Nothing else differs: the same boxes, checks, "for how long?" question and Save. The class teacher is set by the toolbar's button.
* **Give classes** (all of a teacher's classes to another in one go) is gone from the teacher's page too; **Has left** still offers it.
* The old addresses `/teachers/:id/assign-class` redirect there.
* What no longer has a screen: giving a subject of a class to a teacher without placing it in a period, and the list of the hours the
  teacher already teaches beside the form (it is on Teacher timetable; a clash is still refused and shown on the teacher's row).
  `PUT /timetable/teacher-periods` is still on the server; the web no longer calls it.

## A teacher's Assign class window: weeks (2026-12-26)

Owner: "ho sakta hai Asha Verma sirf starting ke 2 week tak padhaye, 3 aur 4 kisi aur teacher ko de to dikkat na aaye". Each row of the window
(`PUT /timetable/teachers/:id/periods`, `TeacherPeriodsService`) has **Week 1 to 4** ticks, all ticked at first.

- **Every week ticked**: as before. The subject goes to the teacher (another teacher's only with the tick), and the periods reach the weeks with a
  timetable of their own too.
- **Some weeks**: the periods go into those weeks only. A week that followed Week 1 and must now differ gets a timetable of its own first (what
  it had), then Week 1 is saved, then each own week that changed (`writeWeeks`). Each save checks its week. When the subject already has a teacher,
  that teacher stays its teacher and the lessons name this one. So another teacher can get the same period in the other weeks without a clash.
  A subject with no teacher becomes this teacher's.
- A period that already has the subject with another teacher (another week's) is asked about with the same tick as another subject's period
  (`PERIOD_TAKEN` without it). The rows are checked against each other week by week.
- The teacher page's timetable has **Week 1-4 tabs** (`GET /timetable/teachers/:id?week=`, answer has `shownWeek`, `currentWeek`).
- `GET /staff/teachers/:id/classes` gives `periodsOnly`: lessons that name the teacher in a class whose subject is someone else's, with the weeks.
  The Classes & subjects table shows them as "Week 3 and 4 only · Asha Verma's subject".
