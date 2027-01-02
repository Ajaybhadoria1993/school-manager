# Test & Exam (Manage school > Test & Exam), asked 2026-11-06

The user (Hinglish, summarised): a new entry **Test & Exam** under Manage school. The school can **schedule exams** (Half-yearly, Annual)
and **decide that they have come, with the school's time following the exam**; **some classes can write on other days or at other times**
and the **whole school can have one timetable**; the page must **tell which classes have the same date and time**; months and dates are
all free ("real-world scenarios"); every test has a **duration**, and **normal test, class test, month test** can be kept; every paper
says **which subject** and **what topic** (the topic optional).

Round 2, the same day, after the first report listed what was not built ("ha kr do, and check every scenario of a school; unit tests,
integration tests, TDD"): **teachers and parents see the exams, bell notifications, the class timetable gives way on exam days, marks
and results.** Described after round 1.

## Round 1: the school's side

* **Exam** (`Exam`, one per name per academic year): a kind, a name, the days it runs (`startDate`..`endDate`), a note, and for a **full
  exam** the **school hours** while it is on (`schoolStart`..`schoolEnd`, both or neither). Kinds: Half-yearly, Annual, Quarterly,
  Pre-board (**full exams**: they take over the school day, so they can carry school hours) and Unit test, Monthly test, Class test,
  Other test (**tests**: they fit into a day that goes on as usual, so no school hours). Whether it has come is **worked out from the days**
  (`upcoming` before the first day, `running` from the first to the last day, `over` after it); nobody has to switch it on.
* **Paper** (`ExamPaper`): a subject, one day inside the exam, a start time, a number of **minutes** (5 to 600), optional marks and
  optional **topic**, for **one class or several at once** (`classIds`). The same date and time for a group of classes, or for the whole
  school, is one paper with those classes; a class on another day gets its own paper. Papers are added as **a timetable for some
  classes** (`POST /exams/:id/papers { classIds, papers: [...] }`, all or nothing) and then changed or taken away one by one.
* Rules the **backend** keeps (the page repeats the words): papers on a day of the exam; inside the school hours of a full exam; end by
  midnight; **not on a holiday** when the paper is put on a day (the school's own, or a standard one it has not taken off:
  `PAPER_ON_HOLIDAY`); **a class is never in two papers that overlap on one day**, in this exam or across the exams of the year
  (`PAPER_CLASH`: "Class 5 already has Mathematics from 9:00 AM to 12:00 PM on 15 Sep (Half-Yearly Exam)"); an exam cannot be shortened, or
  its school hours narrowed, past a paper already in it (`PAPERS_OUTSIDE`); the exam falls inside the academic year; no two exams of a
  year share a name (`EXAM_EXISTS`); a class is never deleted, so its papers and marks stay when it is made inactive (`ExamCleanup`, which took a deleted class off its papers, is gone).
  Subjects must be the school's active ones.
* **API** `/api/v1/exams` (school admin / principal: `EXAM_WRITERS` / `EXAM_READERS` in `exams/constants.ts`): `GET /` (this year's
  exams: the one that is on first, then the next, then the ones over; `paperCount`, `classCount`), `POST /`, `GET /:id` (with `papers`,
  in date and time order, each with its classes in the school's order), `PATCH /:id`, `POST /:id/deactivate`, `POST /:id/reactivate` (no `DELETE`: see *Inactive, never deleted*), `POST /:id/papers`,
  `PATCH /:id/papers/:paperId`, `POST /:id/papers/:paperId/deactivate`, `POST /:id/papers/:paperId/reactivate` (no `DELETE` of a paper either: see
  *A paper is never deleted* below). 404 before 400 (`examExists`), tenantScope on the models, isolation test.
  All the models carry `academicYearId`: a new session starts with no exams.
* **Pages** (menu *Test & Exam*, `/school/exams`): the list (cards, status filter All / Running / Upcoming / Over from the one list read,
  *Schedule exam*) (2026-12-09: a card has no page inside it, only the pencil and *Make inactive*; `/school/exams/:id` goes to Timetable > Exam timetable, the text below on the exam page is OLD) and one exam: about the exam, then the timetable **By class** (classes that write the same
  papers on the same days at the same times are **one card**; `groupByTimetable` in `utils/exams.ts`) or **By date** (each day with the
  school's hours, the papers in time order, the classes of each). *Add timetable* = tick classes (or *All classes*), then one row per paper
  (subject, day, starts, minutes, marks, topic); a new row follows the one before (next day, not Sunday, same time and length).

## Over: nothing changes (2026-12-31)

The owner: "ek baar exam ho jaye, date nikal jaye, to na syllabus change kar sakte na timetable, chahe admin ho". `services/held.ts`:

* A **paper** is over from the day after its own: no change, no taking off, no syllabus (admin and accepted requests too): 409 `PAPER_OVER`.
* An **exam** is over from the day after its last, once a paper of it was written: no change to it, its papers, rooms or duties: 409
  `EXAM_OVER`. It cannot be made inactive once one paper is over.
* Marks, remarks, report cards and roll numbers (the child's own) go on.
* A paper whose day became a **holiday** (or a day without classes) was not written: while it has no marks it can still be moved, and its exam stays
  open for that. A change of the weekly timings opens nothing.
* A paper or exam that was off on its days is not brought back afterwards, unless it has marks.
* The server says it: `closed` on a paper and an exam, `held` on an exam; `canWriteChapters` is false for a paper that is over.

## Inactive, never deleted (2026-12-04)

The user: "delete ki jagah inactive kar do, jab active karna ho kar sakein ... exam hua aur bachchon ko number diye, to number nahi hatne chahiye."

* `Exam.inactiveAt` (null = active). There is no `DELETE /exams/:id`. `POST /:id/deactivate` and `POST /:id/reactivate` (`EXAM_WRITERS`);
  papers, marks, rooms and duties are all kept. Deactivating tells teachers and parents the exam is gone, reactivating that it is scheduled.
* `GET /exams` = the active ones plus `inactive` (how many are not); `?status=inactive` lists those. The exam's own page
  (`GET /:id`, `active`, `markedStudents`) is still read.
* An inactive exam is left out of: teachers' Exams and Result, marks entry, the admin's Result and student search, parents, report cards,
  a class's exam days, exam duty, the dashboard, and the paper and exam clash checks. Changing it, its papers, roll numbers, rooms or duties is
  409 `EXAM_INACTIVE`.
* Reactivating checks one exam at a time per class again (409 `EXAM_CLASH`, "Make that one inactive first.").
* An inactive exam still holds its name (`EXAM_EXISTS`: "Make it active, or give another name"), and its papers still count when a subject is
  about to be made inactive.
* Screens: the exam's page has **Make inactive** (the window warns when marks are entered) or **Make active**; Exam has an **Inactive** filter,
  shown only when there is one and read only when chosen.

## Round 2

### Marks and results

* **`ExamMark`** (one row per child per paper, unique on paper + child; carries `academicYearId`, `examId`, and the class and section the
  child was in when it was entered): `marks` (or null) and `absent`. Marks are entered **class by class (section by section)**, after the
  paper's day has come, by **the teacher of the paper's subject in that class, or the school** (`access.ts accessTo`,
  the same rule as the diary and the class tests). The class teacher and other teachers of the class may read the sheet (2026-12-10,
  owner: "exam marks mein bhi sirf subject teacher hi bhare"; the class teacher writes only the subjects they teach).
* `GET /exams/papers/:paperId/marks?classId&sectionId` returns the **marks sheet** (every active child of that class or section with their
  marks, `held`, `canWrite`, `marked`, `average`); `PUT /exams/papers/:paperId/marks { classId, sectionId, marks: [{ studentId, marks,
  absent }] }` saves it. A child left out keeps what they had; marks and no absence (`marks: null, absent: false`) **clears** a child's
  result; **absent** has no marks (marks sent with it are dropped), and ticking it or taking it off asks "Are you sure?" on the web and the app (2027-01-01); a child named twice counts once (the last line); an empty list is fine.
  Errors: `PAPER_NOT_FOUND` (not for that class), `NOT_YOUR_CLASS`, `NOT_THEIR_SUBJECT`, `NO_MAX_MARKS` (the paper has no out-of: the school
  sets it first), `PAPER_NOT_HELD`, `VALIDATION_ERROR` "Marks are out of 50" / "Marks are whole or half marks" (**whole or half marks only**:
  44.5 yes, 33.3 no) / "Marks cannot be below 0", `NOT_IN_CLASS`.
* **A paper with marks is held steady** (`PaperService.marksStillFit`, 409): its subject cannot change, a class that has marks cannot be taken
  off it (`PAPER_HAS_MARKS`), it cannot be moved to a day that has not come (`PAPER_HAS_MARKS`), its out-of cannot go below a mark already
  entered (`MARKS_ABOVE_MAX`) or be cleared. Its time may change. An exam is never deleted (**Inactive** hides it and stops all writes, **Active**
  brings it back with every mark and date as they were), and **neither is a paper**: the bullets below, up to *Tests*, are the rules of that.
* **A paper is never deleted (2026-12-17)**: the owner (after the code review): "paper ko inactive aur restore wala bhi kar do" ("exam/test kabhi delete
  nahi, inactive karo; galti se ho to active kar sakun; marks aur date bachne chahiye"). First (the same day) a paper with marks was only refused on
  delete (`PAPER_HAS_MARKS`); then it became inactive/restore, which is what stands.
* `ExamPaper.inactiveAt` (null = on; a missing field is on). `POST /exams/:id/papers/:paperId/deactivate` and `/reactivate` (the exam's writers;
  `examIsActive`, so an inactive exam is `EXAM_INACTIVE` and a closed year `YEAR_READ_ONLY`); there is **no `DELETE`**. Taking a paper off, with or
  without marks, **drops nothing**: marks, marks sheets, chapters and their photos stay, and are all there when it is brought back. The same state
  twice is 200 and tells nobody twice. Taking off tells the parents and teachers of its classes (`exam.paper_removed`, as before); bringing back
  tells them as a changed paper (`exam.paper_changed`, "<Subject> paper changed: <Class or child>"; no new bell kind, so the apps need nothing).
* Inactive, a paper is in **no read**: not the class's list or week, the marks sheet (404 `PAPER_NOT_FOUND`), the Result pages, the parent's
  exams and totals, the report and admit cards, the teacher's Exams, exam duty, a day's exams, the timetable's exam days, the exam's counts, or its syllabus photos (they
  do not open). Every such read asks for `LIVE` papers (`exams/services/live.ts`, the same `{ inactiveAt: null }` as exams). Its marks stay in
  the database, so they are in nobody's total until it is back. It is not changed (409 `PAPER_INACTIVE`, "Bring it back first") and marks are not entered.
* It **holds no day and no subject**: the clash check (`PAPER_CLASH`) and the "a subject once in an exam" check (`PAPER_SUBJECT_TWICE`) ignore it, the
  exam's days and school hours may be cut short past it, and a subject whose only paper to come is inactive can be made inactive (`SUBJECT_IN_USE`).
* **Bringing it back checks it fits again** (`PaperService.mayComeBack`): its classes are in the exam, its subject is in use, its day is in the exam's
  days and hours, no other paper of the class clashes, the class has no paper of that subject. A refusal is 409: `PAPER_CLASH`, `PAPER_SUBJECT_TWICE`, or
  `PAPER_CANNOT_RESTORE` ("Mathematics cannot be brought back: <why>"). A day that has passed, or was declared off since, does not stop it (as for a
  change that keeps its day).
* `GET /exams/:id` has `papers` (the ones that stand) and **`inactivePapers`** (those taken off, each with `marked`); `markedStudents` and every
  count are of the papers that stand. Only the school's Exam page reads `inactivePapers`.
* **Web**: a class's date sheet lists its inactive papers under the table in a **Taken off** box (subject, day, "12 marked", **Bring back**; hidden in a past year,
  where nothing is written). The bin of a paper of the class alone takes it off (dialog "Take <Subject> off <Class>?" and "Its marks stay safe. You can bring
  it back."); a paper shared with other classes only loses this class, as before (`PAPER_HAS_MARKS` still refuses a class that has marks, because its marks
  would be left on a class that is not in the paper). The app of the school and the parents' app do not show inactive papers (the server leaves them out).
* *Tests* of that: backend `exams/__tests__/examPaperInactive.test.ts` (7), changed `examMarks`, `examPaperCleanup`, `examPapers`, `examInactive`, `examScenarios`,
  `examNotifications` and `academics/__tests__/yearView`; web `ExamSchedule.test.tsx` (take off, marks, the Taken off list, a refusal), `redux/__tests__/examsApiTags.test.ts`.
* **A closed year is read only for every write** (code review round 2): the server refuses (409 `YEAR_READ_ONLY`, "<Year> is over, so it can only be
  looked at...") a write by id on an exam, paper, room, duty or marks of a closed year, whether or not the page sent `X-Academic-Year`
  (`examIsActive` for the exam's routes, `refuseClosedYear` in `exams/services/live.ts` for the marks save, the chapters write and Inactive/Active).
* **Who may enter marks**: `canWrite` (the class list and the marks sheet) is the old subject rule **and** `mayEnterMarks`: the school's
  principal/admin, or a person with `exams.marks` or `exams.manage`. A staff member with only `timetable.edit` reads the sheet and sees no Save
  (`services/markers.ts`). A teacher has `exams.marks` by default.
* **A child who changed section** keeps the marks entered while they were in the old one: the marks sheet reads the marks by child, so the
  child shows with their marks in the section they are in now (`MarksSheetService.sheet`).
* **Totals**: a child's exam total is the marks of the papers they have a result in, out of what those papers are out of, and the
  percentage. An **absent paper counts as 0 out of its full marks** (2026-12-04, user: "total 130 hai to 130 se hi calculate karo"; before, it
  was left out). A paper nobody has entered yet is not in the total. The same in Result, the parent's page, the report card and the rank. A
  **class average** is of the children who sat: an absent paper is left out of it, both after saving marks and on the Result page (2027-01-01, the owner; before, the Result
  page counted it as 0, so the two said different numbers). Only the average: the child's own percent is as above. `satPercent` in `results.service.ts`. Grades are the
  report card's (docs/documents.md).
* A child who **moves to another class keeps their results** (read by child, not by class).

### What teachers and the school see of a class

`GET /exams/class?classId&sectionId&date?` (school admin, principal, and the teachers of that class: `NOT_YOUR_CLASS` for others): every exam
of the year (running first) with **this class's papers only**, each with `held`, `canWrite` (the subject's teacher, the
school), `marked` / `children` counts, and `holiday`; an exam with no paper for the class still shows (its days and the school's hours, "Timetable
not made yet"). The page is the **Exams tab of a class's work** (`/class-work/:classId?section=&tab=exams`, `components/classwork/ExamsPanel.tsx`):
the papers in date order, *Enter marks* / *Change marks* / *View marks* (a window with every child, marks out of the paper's and an *Absent* tick,
one *Save marks*, then a window with the class average). The school reaches it from a class's School Class page like the rest of its work.

### What parents see

`GET /parent/children/:id/exams?date?` (the parent's own child only): the exams of the child's class this year, each paper with the child's own
result (`{ marks, absent, percent }` or null) and the exam's **summary** (`{ marks, outOf, percent, papers }`). On the child's page
(`components/parent/ChildExams.tsx`), between the tests and the attendance: the papers, "45 / 50 · 90%", "Absent", "Marks not in yet" for a paper
that was held, and a *Total 125 / 150 · 83%* chip.

**Since 2026-12-17 a parent sees the marks only after the class teacher publishes the class** ("Publishing the report cards", at the end of this file): before that every paper
has `result: null` and `summary: null`, `published` is false, and the child page says "No marks yet".

### The class timetable gives way on exam days

Both reads above also return `week`: the **Monday-to-Sunday week** that holds `date` (today's by default) with, for each day the class has a paper,
`{ date, day, replacesLessons, schoolHours, exams, papers }` (`exams/services/days.ts`). A day of a **full exam** (Half-yearly...) has
`replacesLessons: true`: the week view (`ClassWeekView`, used on the **parent's child page** and the **school's Timetable & teachers page of a class**)
shows one tall cell with the exam, its papers, the school's hours and "No regular lessons" in place of that day's lessons, and the breaks go around it. A
**test** (Unit, Class test) keeps the lessons; the day's heading says "Test" and what it is. An exam day with no column in the timetable (a Saturday paper of a
Monday to Friday school) is listed under the week. A day with no paper of the class is a day as usual. The timetable itself (the template in the
Timetable page and the teacher's week) is not changed: only these two readings of it.

### Notifications (docs/notifications.md)

`exam.scheduled` / `exam.changed` (name, kind, days or school hours really changed) / `exam.removed` reach **everyone of the school**; `exam.timetable`
(a timetable added), `exam.paper_changed` and `exam.paper_removed` reach **the parents of the children and the teachers of the classes** of that paper
(a class taken off a paper is told it is taken off); `exam.marks` reaches the parent of a child whose result is **new or changed**, and the class teacher
and the school with the class average. Nobody hears what they did themselves; saving the same again tells nobody; a closed login is not told.

### Scenarios the round found (and fixed)

* **A holiday declared after the timetable was made** (heavy rain): allowed, the paper on that day carries `holiday: "Heavy rain"` (the exam page, both
  views, and the class's Exams tab show "Holiday: Heavy rain") so the school moves it. Changing only the topic or marks of such a paper is allowed (the
  holiday check runs when a paper is **moved** to a day, not on every save: that was a bug); moving it onto a holiday is refused.
* **A subject taken out while it has papers still to come** was allowed: now `SUBJECT_IN_USE` ("Drawing has 2 papers still to come in exams").
  Past papers keep their subject's name; renaming is not stopped.
* A calendar PATCH without `note` used to wipe the note (round 1 side fix).
* `hashPassword` costs 12 bcrypt rounds for real passwords and **4 in tests** (`NODE_ENV=test`): the backend suite got several times faster.

## Round 3 (2026-11-26): Exam at the top, whom it is for, the Exam Time Table tab

The user (Hinglish, summarised): Exam gets its **own row at the top** of the menu, with a tab **Exam Time Table** inside it, "where I decide which
class has which paper on which date at which time". An exam is for **the whole school, some departments or some classes**; dates and **times can
differ** per class or department, or be the same. "I set the exam 9 to 12, so that day **the school's time is 9 to 12** for those classes (the exam
has priority), and **parents see the exam time** too; when only some departments have the exam, only their time changes, the other classes keep
their usual time."

* **Menu**: *Exam* (`/school/exams`, `exams.manage`, schoolWide) right under Dashboard; *Test & Exam* under Manage school is gone. The page has two
  tabs (`PageTabs` card, in the address `?tab=timetable`): **Exams** (the list, as before) and **Exam Time Table** (`ExamTimetableTab`: a Select of
  the year's exams, the one that is on first, kept as `?exam=`; its timetable by date; only the chosen exam is read).
* **Whom it is for** (`Exam.scope` `school` | `departments` | `classes`, `departmentIds`, `classIds`; an older exam has none = the whole school).
  Schedule exam has **For: Whole school / Departments / Classes** with a MultiSelect (the school's layout is read only for those two). The server
  keeps only this school's active ones (400 `Choose departments of this school` / `Choose classes of this school`, `Choose the departments` /
  `Choose the classes` for none). The list and an exam's page carry `audience` (`label` "Whole school" / "Primary and Middle" / "Class 9 and Class 10",
  `departments`, `classes` in the school's order: every active class, the active classes of its departments, or the classes it names). Papers only for
  those classes (400 path `classIds` "Class 9 is not in this exam"); narrowing the scope past a class that has papers is 409 `PAPERS_OUTSIDE`
  "Class 9 has papers in this exam: take them off first"; past a class that has a room (Rooms tab) is 409 `ROOMS_OUTSIDE` "Class 9 has rooms in this
  exam: take them off first" (its duty goes with its last room), as the Rooms page lists only the exam's classes. A change that sends only an empty list
  (`{ classIds: [] }` on a classes exam, `{ departmentIds: [] }` on a departments exam) is the same 400 as scheduling one (`cleanWhom`): an exam is
  never for no one. A department's classes are worked out when asked, so a class put in the department later is in.
* **The time is each paper's**: the dialog's "School hours while it is on" is gone (saving an older exam lets its hours go: `schoolStart/End: null`); a
  paper is **Starts – Ends** (the minutes are worked out). **The school's time on an exam day** (`days.ts`): a class's day of a full exam has the
  exam's own hours when an older exam kept them, else **the span of that class's papers that day** (9:00 to 12:00; two papers 9–11 and 12–1 make
  9 to 1). It reaches the class week on the **parent's child page**, the school's class Timetable page and the teacher's Exams tab (`ClassWeekView`).
  A class with no paper that day keeps its usual day.
* **Exam Time Table / the exam's page** share `components/exams/ExamTimetable.tsx`: "Whole school · 8 of 12 classes have a timetable", "Not yet: Class 9,
  Class 10", Add timetable (only the exam's classes; All classes = all of them; the school's layout is not read), By class / By date, pencil and bin.

**2026-11-27, after the user's screenshot** ("time table mein upar class rahegi, wahan se select karunga, niche table form mein time table, time date
sab rahe, fir click karke wahan subject dun; tab ka UI Students jaisa"): the page's tabs are the **line** tabs of Students (orange bar, Exams with its
count). The Exam Time Table tab is now: the exam (Select), a card **Class** with "n of m classes have a timetable" and the exam's classes as chips (a
green tick on the ones that have papers; `?class=`), **Same for several classes** (the old Add timetable window, for many classes at once), and
`components/exams/ClassExamTable.tsx`: **a row for every day of the exam** (`examDates`; a Sunday says so), each paper of the class with subject, time
(9:00 AM to 12:00 PM, the length), marks, topic. **Add subject** on an empty day (or **+** for another paper that day) and a paper's pencil open the row
for writing: Subject, Starts to Ends, Marks, Topic, **Save** / Cancel; a new paper takes the time of the class's paper before it (`classDayDefaults`).
The bin takes the paper **off this class** (PATCH `classIds` without it when it is shared, else `POST .../deactivate`: a paper is made inactive, never deleted, and waits in the **Taken off** box under the table). Errors (no subject, end before start, a
clash from the server) show in the row, which stays open. The subjects are read the first time a day is clicked. The exam's own page keeps the
By class / By date views (`ExamTimetable`).

### Round 4 (2026-11-27): Students and Rooms tabs, the exam's page only reads, the parent sees roll number and room

The user (after screenshots of the exam's page and the time table tab): "proper class name, accha visible UI; add timetable par modal nahi, mera Exam
Time Table ka tab khule; ek tab jismein sab bacche hon, filter, naam, father name, roll number (admission ke time nahi diya to yahan de sakein);
ek tab Room number: kitne se kitne bacche kis room mein; yeh sab parent ko bhi jaayega: exam yahan se yahan tak, time table, roll number, room."

* **Tabs** of the Exam page: Exams | Exam Time Table | **Students** | **Rooms** (`?tab=`); the last three share the exam Select (`ExamWorkspace`), and
  the exam and class stay when the tab changes. The filter boxes have no required star.
* **Students** (`ExamStudents`): Class (the exam's), Section (All or one), Search (name, father's name, admission no.); "40 children · 3 without a
  roll number · 5 without a room"; the table: Roll no. (a box), Student (and admission no.), Father's name, Section, Room. **Number the rest** fills
  the empty boxes with the next numbers of each section, A to Z; **Save roll numbers** sends only what changed. API `GET /exams/:id/students?classId
  &sectionId?` (400 "Class 9 is not in this exam"), `PUT /exams/:id/roll-numbers { rows: [{ studentId, rollNumber | null }] }`: the roll number is the
  **child's own** (`Enrolment.rollNumber`, the admission's, used once in a section in a year); a child not in a class of the exam is 400; a number twice
  in the list is 400 "Roll number 3 is given twice in Class 5 - A"; another child's is 409 `ROLL_NUMBER_TAKEN` "Roll number 1 of Class 5 - A is Kabir
  Rao's" (inactive children's numbers stay theirs); everything is checked first, then the numbers are freed and given, so two children can swap.
  The 409 lists **every** row whose number is held in `details` (`[{ path: "rows.<i>.rollNumber", message }]`), so the page puts each message under
  its child's box (a Number the rest that runs into an inactive child's number says which children, not only the first). A number box holding text
  it cannot read (like `1e`) is not a clear: Save refuses it under the box (`ExamStudents` `UNREADABLE`).
* **Rooms** (`ExamRoomsPanel`, model **`ExamRoom`** `{ examId, room, classId, sectionId, fromRoll, toRoll }`, tenantScope, academicYearId): a room
  holds a run of roll numbers of a class (or one section of a class that has sections); several classes can share a room. The table: Room, Class,
  Roll numbers, Children (counted from the roll numbers now); **Add room** / pencil write a row (Room, Class, Section, From, To: a new run starts after
  the class's last one, thirty long), Save / Cancel; the bin takes a run away. On top: "Not in a room yet: Class 5 - A · 12 children · 3 without a roll
  number". API `GET/POST /exams/:id/rooms`, `PATCH/DELETE /exams/:id/rooms/:roomId`: 400 "Enter the room", "Choose the section", "The last roll number
  cannot be before the first", "Class 9 is not in this exam"; 409 `ROOM_OVERLAP` "Class 5 - A roll 1 to 30 is in Room 101 already". An inactive exam
  keeps its rooms. A child's room is found from their roll number, so a number given later finds its room by itself.
* **The exam's own page** reads only: the class cards are headed by the classes' names (with "2 papers" and **Edit timetable**, the tab on that class);
  rows are Day, Subject, Time, Marks, Topic; no pencil or bin on a paper; the classes card has a bar and "Not yet"; **Add timetable** goes to the Exam
  Time Table tab on the first class without one (no window).
* **The parent** (`GET /parent/children/:id/exams`) gets `seat: { rollNumber, room }` with each exam; the child's page shows "Roll no. 12" and "Room
  101" beside the exam's days. An exam for other classes (a department's, some classes') is no longer on a child's or a class's list.

Not done in round 3 (ask): the **school-level** day (teacher check-in late/absent times, the dashboard's "school now" line) does not follow an exam
day; only each class's day does. Section-level papers are still not built.

### Round 5 (2026-11-27): exam duty, and the Children of a run counted while it is written

The user (screenshots of Rooms and Students): "roll number daala to Children blank aa raha hai, yahan total children dikhao jaise save ke baad aata hai;
kis room mein kaun sa teacher rahega, duty rahegi, ek room mein 1 ya 2 teacher; jaise hi assign karun teacher ko pata chal jaaye ki mujhe is room mein
duty hai, aur exam se related time, date, room sab information."

* **Children while a run is written**: `GET /exams/:id/rooms` also sends `rolls: [{ classId, sectionId, numbers }]` (the roll numbers given in each class
  or section of the exam); the editor row's Children cell (`<output aria-label="Children in this run">`) counts the numbers between From and To of the
  chosen class/section, "–" until the run is valid.
* **Exam duty** (model **`ExamDuty`** `{ examId, room, roomKey, teacherIds (1-2) }`, tenantScope, academicYearId, unique per exam + `roomKey` = the room's
  name in small letters): one or two teachers watch a **room** (the name its runs share) for the **whole exam**; a teacher watches **one room of an exam**.
  The Rooms table has an **On duty** column: the first row of each room shows its teachers (pencil "Change duty in Room 101") or **Add teacher**; it
  opens a MultiSelect of the school's teachers (`GET /exams/:id/teachers`, read only then; a teacher on duty in another room is greyed out as "Kiran Rao ·
  Room 102"; two picked = no third) with Save / Cancel. `PUT /exams/:id/duties { room, teacherIds }` (exams.manage): [] takes them off; 400 "Up to 2
  teachers in a room", "Room 999 is not in this exam", "Choose teachers of this school"; 409 `DUTY_TAKEN` "Meena Singh is on duty in Room 101 already".
  `GET /exams/:id/rooms` sends `duties: [{ room, teachers: [{ id, name }] }]`.
* **The duty follows its room**: a run renamed while it is its room's last one moves the duty to the new name (its teachers hear "Exam duty moved to Hall
  A", body "was Room 102"; if the new room already has a duty the old one goes); the last run taken away takes the duty ("Exam duty taken off: Room
  101"); an inactive exam keeps its duties. A room with other runs left keeps its duty.
* **The teacher** hears it in the bell (`exam.duty`, link `/dashboard`): "Exam duty: Room 101", body "Half-Yearly Exam · 15 Feb to 26 Feb · with Dev
  Patel"; taken off: "Exam duty taken off: Room 101". Saving the same teachers again tells nobody; the school is not told (it did it). On their home
  (`MyExamDuties`, `GET /exams/my-duties`, any login; a non-teacher gets []) a card per room of an exam that is not over: the room, the exam and its
  days, "With Dev Patel", "29 children", the runs ("Class 5 - A · roll 1 to 30"), and a table of the days the room's classes have papers (Day, Time =
  first paper's start to last one's end, Papers: "Mathematics · Class 5 · 9:00 AM to 12:00 PM"); today is tinted, past days grey. No duty: no card.

Not done (ask): a different teacher **each day** (the duty is for the whole exam); a clash with the teacher's leave on an exam day, or with a duty in
another exam on the same day; a duty chart of its own (the printed seating plan has the teachers on duty: [printing.md](printing.md)); staff who are not teachers on duty.

### Round 6 (2026-12-03): all children on Students, the time to come, the exam first for its classes, the teachers' Exams page

The user (Hinglish, summarised): the Students tab shows **all** the children with an exam, filtered by class, and gives roll numbers to those without
one; an exam says **how long before** to come; on exam time the exam has priority **only for the classes that write it**, the usual timing stays; every
teacher, class teacher, mother teacher and helper login has an **Exam** tab with the time table and a **Rooms** tab.

* **Students**: one reading (`GET /exams/:id/students`, `classId` now optional); chips **All · n** and one per class (`?class=`), Section only for a class
  with two or more, search; columns Roll no., Student, Father's name, Class or Section, Room; 50 a page. Number the rest and Save work on what is
  chosen; up to 3000 rows in one save. A roll number stays the child's until the school changes it; it is cleared on a class or section move,
  deactivation and promotion (as before).
* **Come before the exam** (`Exam.reportBefore`, 5 to 180 minutes, optional; offered as 15, 30, 45, 60, 90): papers, class days and duty days carry
  `reportTime`, shown as "Come by 8:30 AM"; changing it is an `exam.changed`.
* **The exam first** (`exams/services/onDay.ts`): on a day a class has a paper of a **full** exam, that class has no regular lessons: class work is not
  due, no reminder, no substitute is asked, its teachers' periods read "<exam>: no class". Other classes are as usual; unit, monthly and class tests
  change nothing; the usual timetable and the teachers' check-in times are not changed. A teacher on duty (any exam kind) is not offered as free during
  the paper, and their own day says "Exam duty: Room 101" instead of Free.
* **Teacher's Exams page** (`/my-exams`, `GET /exams/teacher?examId`, teachers with `exams.view`): the year's exams; **Time table** (changed in round
  7) and **Rooms** (each room's teachers and runs of roll numbers, their own duty marked). No child's name and no marks. The `exam.duty` bell now opens
  `/my-exams?tab=rooms`.
* A room's class is named like everywhere else (`place` on the rooms read: "Class 5", or "Class 5A" with two sections). The server's refusal messages
  still say "Class 5 - A".

Not done (ask): substitutes for the lessons an invigilator misses in other classes are not listed on Leave & arrangements (their day says "Exam duty in
Room 101 at this time"); the My periods **week** table does not give way on exam days (Today does).

### Round 7 (2026-12-04): the date sheet, the class dropdown, a teacher sees only their own subjects

The user (Hinglish, summarised, with a board's printed "Examination Schedule" as the reference): choose the class in a **searchable dropdown**; the table
short and simple, not tall; a teacher sees **only the subjects they teach** (when, which classes); a class teacher has **one more tab** with every exam
of their class; the admin sets the exam, teachers see it all as a time table.

* **Date sheet** (`components/exams/DateSheet.tsx`): school name, exam and days, "Examination Schedule", whom it is for and the one time (with "Come by")
  on top, a boxed table (No., Day, Date, Subject, ...), then Instructions (come N minutes before, the exam's Note). A Time column only while the papers'
  times differ.
* **Admin, Exam Time Table**: the class chips became a Class dropdown ("· no timetable" on those without one). The Topic column is gone (the topic is
  under the subject); the duration line is only in the row being written; a shared paper says "Also all other classes" / "Also 5 other classes".
* **`GET /exams/teacher`**: `exam.papers` = every paper of the exam, each with `myClassIds` (its classes where the teacher teaches that subject);
  `exam.myClasses` = the classes they hold (class teacher, mother teacher, helper) with every paper. The old `exam.classes` is gone.
* **Teacher's Exams page**: tabs **Time table** (the whole exam), **My class exams** (`?tab=class`, only for a class held), **Rooms**. The facts card and
  the "My classes / All classes" chips are gone.
* **Highlight** (the user, the same day: "the whole school's time table, with what the teacher teaches, in that class, highlighted"; a first build
  that showed only their own papers was replaced): a row with their subject is tinted and says "You teach", their class names are marked. The same
  paper set class by class is one row; a paper every class of a big exam writes says "All classes" and names only theirs.
* The date sheet takes the page's whole width. On every tab the Exam dropdown is on **one line** with the tab's own filters: Time Table (Class, count,
  Same for several classes), Students (Class dropdown instead of the chips, Section, Search), Rooms (rooms count, Add room). Rooms' "Not in a room yet" is one line (classes,
  children, without a roll number); **Show** lists them by name.
* `SearchSelect`: a pick shows the picked name at once (a value kept in the address used to leave the old name in the box and reopen the list).

### Round 8 (2026-12-04): one exam at a time for a class

The user: "I made a half-yearly, and an annual exam on the same dates was accepted too: that is wrong. Classes that are not in the half-yearly may have
another exam or test."

* On scheduling an exam, and on changing its days or whom it is for, no class of it may be in another exam or test of the year whose days overlap
  (first and last day included): `409 EXAM_CLASH`, naming the other exam, its days and up to three classes. Any kind against any kind.
* Classes outside the other exam are free on the same days.
* A name already taken is said before a clash. Pairs made before the rule stay: they can be renamed, and moved apart; a change of their days or
  classes that still overlaps is refused. Their papers are not refused (the paper clash by time still applies).
* The dialog's error note (`ModalError`) scrolls into view.

### Round 9 (2026-12-04): Result

The user: "As the exam time table is made, every teacher should get a blank marksheet: a Result tab where, once the exam is held, all the children are
listed, and both are written there: how many marks they got and out of how many, each teacher for the subject they teach. The admin gets a Result tab
too: every child's result, and how each class did."

* Later the same day ("put the Result tab in the side bar, under Exam"): **Result is its own row of the menu**, under Exam (school) and under Exams
  (teacher), no longer a tab of either page. The exam is on the page's filter line and the first exam that has papers opens.
* **Search and look** (same day, user: "error Save ke paas, table na khiske; student name search; proper table view"): both Result pages have a
  **Student** box (name or admission number). Teacher: narrows the rows on screen, Save still sends the whole sheet. School: inside a class it
  narrows that table; on All classes (2 letters or more) `GET /exams/:id/results/students?q=` (exams.manage, at most 50, `more` says there are
  others) shows the matches under their own class. A refused mark is said under the Save button, out of the flow. The Result tables are ruled
  like the exam time table (`RESULT_TABLE`), with set column widths on the school's.
* **Teacher** (`/my-results`, `MyResultPage` + `TeacherResults`): one marksheet per paper and class (section) of a subject they teach (the same "teaches" as
  the time table highlight), chosen in a list that says where each stands; the first held one with marks due opens. Every child, a marks box, Absent,
  **Out of**, one **Save marks**. A paper still to come shows its blank sheet, closed. A class teacher's other subjects are not listed here (they are
  entered on My class > Exams as before). `GET /exams/teacher/results?examId=`.
* **Out of is the class's own**: `PUT /exams/papers/:paperId/marks` takes `maxMarks` (1 to 1000, optional). `ExamMark.outOf` keeps it only where it
  differs from the paper's (null follows the paper). The paper on the time table and its other classes keep theirs. It cannot go below a mark on the
  sheet; it can be written when the paper has none. The school changing the paper's out-of does not move a sheet that has its own. The class's exam
  list, the parent's result and total, the report card, the standings and the bell message all count by it. With no mark or absence there is nothing
  to keep it on (Save stays off).
* A teacher the **published class timetable** gives a subject to (a second teacher) may now write its marks (`services/markers.ts`).
* **School** (`/school/results`, `Results` + `ExamResults`, read only): **How each class did** (students, subjects fully marked, class average, highest) and, with a
  class chosen, every child with marks paper by paper, total and percent. `GET /exams/:id/results`, `GET /exams/:id/results/class?classId&sectionId`
  (`exams.manage`). A child's percent leaves out not-yet-entered papers; the class average is the mean of the children's percents over the papers they sat.
* No pass/fail, grade or rank on these pages (the report card has its own).

### Round 10 (2026-12-06): marks are entered once and changed once, and the phone writes them

The user: a teacher enters the marks of the children once and may edit them once; the app asks to check before saving, and after the change says it
cannot be edited again; every class the teacher teaches that subject in is listed, as on the website; "absent" is written where a child was absent.

**Since 2026-12-29 the counting below is gone:** a child's marks are changed by who entered them for **15 minutes**, as often as needed, then with a request the
school admin accepted (`marks`), and every change is kept with who and when (docs/requests.md). `409 MARKS_LOCKED` is only for the sheet's out-of. The sheet sends each
child's `locked`, `changeableUntil` and `history`, and `outOfOpen`. The rest of this round is how it was built first:

* **The rule is the server's** (`services/marksRules.ts`), so the website and the phone agree. `ExamMarkSheet` counts the saves of one paper in one
  class (section). A teacher: the first entry is free, then `EDITS_ALLOWED = 1` change; after that `PUT /exams/papers/:paperId/marks` answers
  `409 MARKS_LOCKED` and the marks stay. A school admin / principal (`FULL_ACCESS_ROLES`) is never locked, but their saves count, so a teacher finds
  a sheet the school already changed locked. A sheet marked before this rule has no record and counts as entered once.
* **A save that changes nothing is not counted** (2026-12-08, the owner chose this). `changesNothing` in `marksRules.ts` checks that every child
  sent has the same marks and absence, and the sheet is out of the same. Then nothing is written, `saves` does not move, nobody is told, and the
  answer is the sheet as it is. This holds on a locked sheet too: 200, not 409. So Save pressed again by mistake never uses up the teacher's one
  change. The phone says "Nothing changed in the marks." and sends nothing (`nothingChanged` in `features/exams/model.ts`).
* `GET /exams/papers/:paperId/marks` also says `entry` (enteredAt, editedAt, enteredBy, editedBy; null before the first save), `limited`,
  `editsLeft`, `locked`.
* **Phone** (`features/exams`, `ExamMarksScreen`): My exams already lists the papers and duty; a Result row opens the marks screen: the children, **Marks out
  of**, marks or **Absent** per child, search, one Save. Before saving it asks (`confirmWords`): the first save "Save the marks?" (one change is left),
  the change "This is the last change" (cannot be edited again). A locked sheet is read only. After a refusal the sheet is read again.
* Website: the marks windows (`TeacherResults`, `ExamsPanel`) were not changed; the lock applies there too and its error is shown. A confirm and the
  "entered at" line there are not built.

### Round 11 (2026-12-09): My papers and the chapters of a paper

The owner: the school decides its exams later in the year, and they reach every teacher's Exams page at once (that already happened). A second tab
for the teacher with only their own papers: "your English exam of this class, this date, from this time to this time, and the room if one is set".
There the teacher writes the chapters of the paper, and they show in the time table, so nobody writes chapters into the time table by hand. The UI
should be simple, with clear statuses and a filter, on the website and the phone.

**Changed 2026-12-10** (owner: "2 baar aur edit kar paye; show mat karo, ek button do syllabus; photo bhi", then "koi cheez send to admin nahi").
On 2026-12-09 a teacher's chapters waited for the school admin to accept them; they are now saved at once, with no request.

* **Model** `ExamChapters` (`models/ExamChapters.ts`, tenantScope, academicYearId): one per paper and class (unique index), with
  `approved` (what stands: text of at most 500 letters, photos, who and when) and `givenAt` (when it was first written: the start of the
  15 minutes; null on chapters from before 2026-12-29, which are locked).
* **`PUT /exams/papers/:paperId/chapters`** `{ classId, text }` (teacher, school_admin, principal; `services/chapters.service.ts`).
  * A teacher must be the main teacher of the paper's subject in that class (the Allotment; none set: the published timetable's teacher with the
    most periods, docs/timetable.md), or one the school ticked to write them (`chapterWriterIds`, docs/timetable.md > A period's teacher
    changed), otherwise the answer is `403 NOT_THEIR_SUBJECT`.
  * A class that does not write the paper gets `404 CLASS_NOT_IN_PAPER`; the same words and photos again get `409 NOTHING_CHANGED`.
  * Who wrote them changes them for **15 minutes** (2026-12-29, the owner; before, twice), then `409 CHANGE_NEEDS_REQUEST` until the school admin accepts a
    request (`exam_chapters`, docs/requests.md): one save. The admin (and the principal when allowed) changes them any time. Two saves at the same moment: the
    second is `409 CHAPTERS_SAVED_MEANWHILE`.
  * **Photos of the syllabus**: up to 3 (JPG, PNG, WebP, PDF, kept within 2 MB: docs/file-storage.md), with the words or alone (`ExamChapterFile`, `services/chapterFiles.ts`).
    The same `PUT` as a form: `data` = `{ classId, text, keep }`, `files`. A JSON save keeps the photos. Replaced photos are removed.
* **What goes with a paper** (code review, 2026-12-17): the chapters, their photos and the marks sheets belong to the paper, its subject and its
  class (`ExamChaptersService.dropOf`, `PaperService.dropWhatBelonged`). A paper taken off (inactive) drops none of them: they wait with it. A paper whose **subject**
  changes (only possible while no marks are entered) drops all its chapters, photos and sheets, so the new subject starts clean and shows no old
  syllabus; a class taken off a shared paper drops that class's only. A new time, topic or marks changes none of it.
* **`GET /exams/chapter-files/:id`**: a photo, for whoever the class's exams are shown to (`exams.view`, `exams.manage` or `timetable.edit`, the
  same as `GET /exams/class`, so a Topic button never opens a 403), by a real id (400), and only while its exam is on (404 for an inactive exam).
* **Where they show**:
  * `GET /exams/teacher` → `exam.myPapers`: one line per paper and class where the reader teaches the subject, with date, time, come-by
    time, holiday, the class's `rooms` (from the exam's rooms), `chapters` `{id, approved, approvedFiles, changeableUntil, writtenAt, changedAt, writtenBy}` and `canWriteChapters`
    (false: the website and the app show no button to write them). `waiting` and `declined` are sent as null for an app built earlier.
  * The papers of `GET /exams/:id` and `/exams/teacher` carry `chapters: [{classId, text, files}]`.
  * The papers of `GET /exams/class` and the parent's `/parent/.../exams` carry `chapters: string | null` (and `chapterFiles`) for their class.
* **Its name on every screen is "Exam syllabus"** (2026-12-29, the owner: "chapter nahi, exam syllabus bolo, confusing nahi hoga"): "chapters" are the year's list under
  Syllabus & Target > Syllabus. In the code and the API it is still `chapters`.
* The words are behind a button everywhere: **Preview** on My papers (web and phone), and **Syllabus** on the time tables (web and phone),
  whose window has the topic, the chapters and the photos. The school's Exam timetable (web) writes the words out in the table, only photos behind a
  button (2026-12-31, the owner).
* **Website** (`/my-exams`): a **My papers** tab (`?tab=mine`, shown only when the teacher has a paper), built by `components/exams/MyPapers.tsx`.
  * Each paper is a card with the subject · class, the day and date, the time, the come-by time, the room(s), and Written / Not written.
  * Like a CW & Homework card (2026-12-10): once written it says who wrote it and when, **Last changed**, and "Change till 10:45 am", with
    **Preview** (the words and photos) and **Change**; unwritten it has **Write syllabus**. **Write syllabus** / **Change** open the window
    that writes the chapters and takes the photos (`SyllabusDialog.tsx`), with **Save** ("Are you sure?" first). After the 15 minutes **Request** is there in place of **Change** (the phone the same).
  * A filter sits above the cards (All papers, Not written, Written).
* **Phone** (My exams): two tabs, **Time table** (the sheet row and the duty, as before) and **My papers**.
  * My papers groups the papers as Not written and Written (`features/exams/chaptersModel.ts`). These groups are its filter.
  * The same card as the website's, with nothing to open first (`features/exams/ui/PaperCard.tsx`); its buttons are CW & Homework's
    (`shared/ui/CardAction.tsx`).
  * Every window with a text box keeps the keyboard's height free (`shared/ui/KeyboardRoom.tsx`): a Modal is not resized for it.
  * The exam time table screen shows "Chapters: …" under a paper.
* Not built: chapters per section (a paper is for whole classes); a reminder to teachers who have not written them; the parent app's own
  screen showing them (the API sends them; the owner, 2026-12-09: the parent app comes later, leave its screens till then).

### Round 12 (2026-12-09): the class teacher's marksheet of the whole class, and exam chips

The owner: every subject teacher already has a list of the children with the marks box shut until the paper's day (Round 9); the class teacher should
also see a marksheet of the whole class, even before the exam (blank), which fills as each subject teacher saves; marks go to the class teacher and the
school; and half-yearly / annual should be a click to see each one's sheet.

* What was already there and is unchanged: a subject teacher's sheet per paper and class (marks box closed until the paper's day, `held`), the bell
  to the class teacher and the school when marks are saved (`Notify.examMarksSaved`), the school's read-only Result (how each class did, then the
  class child by child). The class teacher's own subject is on both.
* **`GET /exams/teacher/class-results?examId=`** (teacher): `ResultsService.teacherClasses`, a `ClassResultDto` for every class (section) the teacher
  holds a post in (class teacher, mother teacher) that has a paper in the exam: every child, every paper as a column (`held` false = blank, with its
  date), results null until saved, total and percent by the same rule as the school's Result. A teacher who holds no class gets `classes: []`.
  `GET /exams/teacher/results` now also says `heldClasses` so the page knows whether to show it.
* **Web** `/my-results`: the exam is a row of chips (`ChipPicker`), no longer a dropdown, on the teacher's and the school's Result; a class teacher
  gets tabs **My subjects | My class** (`?tab=class`; a class teacher who teaches no subject here opens My class). **My class** =
  `TeacherClassSheet`: read only, a student search, the shared `ClassTable` (also used by the school's Result). A paper not held yet says
  "on 20 Feb" under its heading.
* **Named "Add marks" since 2026-12-31** (the owner: a short name that says what it is for): the teacher's Result in the app (Home, More) and on the web (`/my-results`). The school's page is still **Result**.
* **App, since 2026-12-31** (the owner): **Add marks** lists only the classes they teach, **one class at a time** (a chip per class, the first on, no "All"; so do My exams > My papers and a teacher's exam time table); a subject opens its students to write the marks. A class teacher's own
  class is a page of its own, **More > Class result** (`exams.view` and `holdsClass`), with two tabs: **Teachers** (each subject, its teacher, "18 of 20 marked"; a subject
  opens its list of students: read only, a search, and the cards Marks given / Not given / Absent, each a filter; on top of them Report cards with Publish once every mark is in) and **Students** (a search; the cards Marks done / Marks left; a child
  opens every subject's marks with the same cards, Previous / Next, and **Preview marksheet**). `class-results` says per paper `teachers` and `enteredBy`. The "marks saved" notification opens it.
* **App** before that: a class teacher's list got a "My class · Class 5" section under "My subjects", a row per child (roll, total, percent) that opens to
  a line per subject (marks / Absent / – / "on <day>"). The extra read is made only when `heldClasses` is above 0.
* Tests: backend `examResults.test.ts` (3 new + `heldClasses`), web `MyResultPage.test.tsx` (3 new), `ExamResults.test.tsx` (header), app
  `exampapers.test.tsx` (1 new).

### Round 13 (2026-12-09): class tests are the teacher's, with a Class tests tab

The owner: exams (half-yearly, annual) are decided by the management, but a class test or unit test depends on the teacher: "if I want a test in my class on
18 Dec I should be able to make it; the class teacher, the admin and the teacher who takes it should all know. Give the admin side a Class tests tab too, and
let marks be entered there as well, so every child's performance is seen by the class teacher and the admin."

* The test itself is the existing teacher's `ClassTest` (classroom module, `docs/parent-teacher-flow.md` phase 5: subject, day, topic, out of, marks per
  child, parents see it coming and the marks). It is NOT an `Exam` and has nothing to do with the management's exams.
* **`GET /classroom/tests/all`** (`classwork.view`, `WorkService.allTests`): every test of the running year the caller may see, with `classId`,
  `sectionId`, `label`, `by` (who set it), `children`, `marked`, `average` and `canWrite`. The school: all of them, `classes: []`. A teacher: those of the
  classes they hold or teach in; `canWrite` for their own subject, or any subject of a class they hold. `classes` = the classes and subjects a teacher may
  set a test for (`[{ classId, sectionId, label, subjects }]`). A teacher with no class gets `{ items: [], classes: [] }`; a parent is refused. Coming
  tests first (soonest first), then the held (latest first).
* **Who is told** (`Notify.testAdded`, `marksSaved`, `testRemoved`): the class's parents and the school as before, and now the class teacher too (never
  the person who did it). A school admin enters marks through the same `PUT /classroom/tests/:id/marks`.
* **Web**: the Result pages (a teacher's `/my-results`, the school's `/school/results`) have two tabs, **Exam results | Class tests** (`?view=tests`).
  `ClassTestsBoard`: cards (subject: topic, class, day, out of, set by, status), a class filter and status chips (All / Coming / Marks due / Marks in),
  **Add a test** (teachers: class, subject, day, topic, out of), Enter / Change marks, **View marks** for a teacher who may only read, Take away.
  `AddTestDialog` and `MarksDialog` are shared with the class's Tests tab (`TestsPanel`).
* **App** (the owner: "most teachers work on the phone"): Result (teacher) and School results have tabs **Exam results | Class tests**; the Class tests list
  is grouped Marks due / Coming / Marks in. A teacher's tab has **Add a test** (`AddClassTestScreen`: class and subject asked only when there is more than
  one, day, topic, out of); a row opens `ClassTestMarksScreen`: each child's marks or Absent, one Save (checked first), the boxes shut before the test
  day and for a teacher who may only read, and **Take away this test** for whoever may write it (`features/classtests`).
* Tests: backend `classroom/__tests__/classTests.test.ts` (5), web `pages/exams/__tests__/ClassTestsTab.test.tsx` (6) + `utils/__tests__/classTests.test.ts` (3),
  app `exampapers.test.tsx` (11 new: list, form, marks screen).

**Correction the same evening (2026-12-09, the owner: "class test jo teacher apni class ke liye lena chahe wo teacher hi bana sakti hai; admin side dikh jayega ki kal is class me test hai, record rahe; tests to subject teacher hi banati hai; list ban jaye, marks sirf test hone ke baad"):**
* Setting a test, entering its marks and taking it away are the **teacher of that subject's alone** (the class's list, or the published timetable: `ownSubjects`
  in `classroom/services/access.ts`). The class teacher (for her other subjects) and the school only read; they get `403 NOT_THEIR_SUBJECT`. `canWrite` and the
  `classes` a teacher may set a test for follow the same rule. The earlier line "a school admin enters marks" no longer holds.
* The list of the class's children is there from the day the test is set (**View list**, names only); the marks boxes and Save come once the test day has come
  (the server still answers `409 TEST_NOT_HELD` before it). Web only so far: the phone app's marks screen still opens the same way (checked on the emulator 2026-12-10: coming test shows the list with shut boxes and a banner).
* **No test on a day the class writes a full exam** (2026-12-10): `addTest` asks `examsOnDay` and refuses with `409 EXAM_DAY` ("Class 1 writes Half-Yearly Exam that day. Choose another day for the test."); any other day is fine. The phone app shows this message under the form.
* **Phone fixes found on the emulator (2026-12-10)**: `PageAction.teacherOwn` shows "Add a test" for a teacher even without a school permission (`canOnSchool` only counts school permissions for teachers); `PageDef.choiceTab` hides the exam chips on the Class tests tab.

## Decisions of mine (the user did not choose: change if asked)

* A paper is for **whole classes** (all sections), not sections. Marks are entered section by section.
* "Decide that the exams have come" = **worked out from the days**, not a switch; the **school hours** are a field of a full exam.
* A school's own holiday blocks a paper being put on a day, a Sunday does not (weekly offs are not stored anywhere).
* **No publish switch**: adding a timetable is the announcement (the parents and teachers are told at once). A day with no paper of the class is shown
  as a day as usual even in the middle of a full exam.
* Marks are whole or half marks; an absent paper is 0 of its full marks in the total; marks cannot be entered before the paper's day (not before its time).
* Teachers and parents get **read** access to exams only through their class or their child; the school-wide list and the exam page stay with the
  school admin and the principal.

## Not built (ask when wanted)

* Grades (A+, B...), rank and pass/fail on the Result pages; (the result of a class is printed: [printing.md](printing.md)).
* Sections-level papers (a paper for 5-A only); a warning when a subject is set for a class that does not study it.
* Copying one exam's timetable to another, printing a timetable, exam days on the school calendar page.
* Hall tickets; (invigilation per room is built: round 5).
* The teacher's own week (`TimetableTeacherWeek`) does not give way on exam days; only the class's week does.

Tests: `backend/src/main/exams/__tests__/` (`exams`, `examPapers`, `examMarks`, `examViews`, `examDays`, `examScenarios` with the whole journey,
`exams.isolation` with the rooms, roll numbers and duties, `examScope` for round 3, `examSeating` for round 4, `examDuty` for round 5),
`FrontEnd-React/src/pages/school/__tests__/ExamStudentsRooms.test.tsx`, `components/dashboard/__tests__/MyExamDuties.test.tsx`, `backend/src/main/notifications/__tests__/examNotifications.test.ts`, `FrontEnd-React/src/utils/__tests__/exams.test.ts`,
`pages/school/__tests__/Exams.test.tsx`, `ExamDetail.test.tsx`, `SchoolClassTimetable.test.tsx`, `pages/classwork/__tests__/ClassWorkExams.test.tsx`,
`pages/parent/__tests__/ChildExams.test.tsx`, `ChildPageExams.test.tsx`, `components/schoolClass/__tests__/ClassWeekView.test.tsx`,
`components/layout/__tests__/NotificationsBell.test.tsx`.

## Time table class by class (2026-12-10)

The owner: "annual ya half year par click karun to upar saare class dikhein, jis par click karun uska time table". The app's exam time table
(`ExamTimetableScreen`, school and teacher) and the web's **Exams > Time table** of a teacher (`MyExamsPage`) have a button for every class
with a paper, the first one open, and **All classes** (the whole school in one, as before). One class alone has no buttons. The reading is the
same; only what is shown changes. The web's school page (Exam timetable) already chose a class.

## Class tests apart from Result (2026-12-11)

The owner: "class test teacher par depend karta hai, exam mein confusing rahega; Result ke right side alag banao, wahin test doon, number likhoon aur dekhoon;
admin side Exam ke niche Class tests". The **Class tests** tab of the Result pages (Round 13) is gone; the list itself and who may do what are unchanged.

* **Web**: `ClassTestsPage` at `/class-tests` (a teacher's row of the menu after Result, follows `classwork.view`) and `/school/class-tests` (school admin and
  principal, under Exam; read only). Result has no tabs.
* **App**: More > Teaching has a **Class tests** tile after Result (Add a test, marks); the head's More > Academics has Class tests after Exam. Result and
  School results show exam results only.
* **Class, day and teacher at a glance (2027-01-01, the owner):** the web list is a table (Class, Test, Date, Teacher, Out of, Marks given, Status), and the whole row opens the test. The test's
  page starts with a card: class, date, teacher, out of, marks given (and how many absent), class average (`GET /classroom/tests/:id` sends `by`). In the app the class and the day are highlighted on the row and on the test.
* **A test has its own page** (2026-12-11, "click karun to next page par student aur unke marks daal paun"): web `ClassTestPage` at `/class-tests/:testId` and
  `/school/class-tests/:testId` (a card or its button opens it; the app already opened `ClassTestMarksScreen`). The subject's teacher enters marks there once
  the day has come; the class teacher and the admin only read (the owner, asked: "admin sirf dekhe"). The app's list has the website's two filters too (class, and Coming / Marks due / Marks in), worked on what is
  already read.

## No exam and no class test on a day off (2026-12-13)

The owner made a half-yearly exam that started on a Sunday: only a paper was checked, not the exam's own days and not a class test.

* **Exam**: its first and last day cannot be a Sunday or a holiday (`400 VALIDATION_ERROR`, under `startDate` / `endDate`: "13 Dec is a Sunday:
  choose another day"). Days in between may be; they just have no paper. On a change only a day that is being set is checked, so an exam whose day
  was declared a holiday afterwards can still be renamed and moved. Exams made before this are left as they are.
* **Class test**: not on a Sunday, a holiday, or a special day without classes for that class (`409 NOT_A_SCHOOL_DAY`).
* **Paper**: as before (Sunday or holiday, `409 PAPER_ON_SUNDAY` / `PAPER_ON_HOLIDAY`).
* **The reason is on the screen (2026-12-31, the owner):** the calendar of a paper's day lists the exam's days off with why ("School off, no exam: 3 Jan (Sunday), 26 Jan (Republic
  Day)"), and the Schedule exam window says it under the date as soon as such a day is put in, not only at Save.

## Changing a class test, and what protects it (2026-12-13)

- **Change:** `PATCH /classroom/tests/:id` `{date, topic, maxMarks}` (any of the three). Only the subject's teacher; the class and the subject stay.
  Web: the pencil on a test's card. App: "Change this test" on the test.
- **Marks entered:** the test cannot be taken away (`409 TEST_HAS_MARKS`; empty every mark first). Since 2026-12-18 its day, topic and size are closed too
  once it has been held (`409 TEST_LOCKED`), and the marks change for 15 minutes, then with a request: see "Class tests, round 2" below (the old `MARKS_ABOVE_MAX` check went with it).
- **One test a day** for a class, section and subject (`409 TEST_EXISTS`, a unique index).
- **The day is inside the school year** (400 on `date`), not a day off, and not a day with a full exam paper.
- **Exam paper put on a class test's day** (full exams only, tests without marks): the paper is saved, the answer carries `testsThatDay`, the web
  says which tests, and the subject's teacher is told to move theirs (`test.clash`). Not blocked: the school cannot remove a teacher's test.
- **A child who changes section** still shows the parent the tests they have marks (or absent) in.

## No exam and no class test on a day that has passed (2026-12-13)

A day being **set or moved** is today or later: an exam's first and last day, a paper's day, a class test's day (400 on that field, "That day has
passed: choose today or a later day"). What already stands on an old day keeps it and can still be renamed, marked and changed otherwise. The web
calendars do not offer past days; the app's test form does the same. Backend test suites write exams on fixed days, so vitest.config.mts turns the
rule off (`PAST_EXAM_DAYS=allow`, read only under `NODE_ENV=test`); `pastDays.test.ts` turns it on.

## One rule for a day without school (2026-12-13)

No exam day (first and last), paper or class test is put on a day without school: a Sunday, a holiday, a special day without classes, or the
weekly off of the timings (`daysOffBetween`, exams/services/holidays.ts). A paper and a test ask about their own classes: a class has school on
the weekdays a timing it follows runs; a class no timing covers, and an exam's first and last day, use the weekdays any timing runs; with no
timing, only Sunday is off. A special day with classes opens a weekly off. Refusals: `NOT_A_SCHOOL_DAY` (test), `PAPER_ON_SUNDAY` /
`_HOLIDAY` / `_NO_CLASSES` / `_WEEKLY_OFF` (paper), 400 on `startDate` / `endDate` (exam).

- **Forms:** `GET /classroom/days-off?classId=` (teacher, school admin, principal, and whoever may change the timetable) lists the days from today to the year's end with the reason;
  the web dialogs and the app's test form do not offer them, and the app starts a new test on the next school day.
- **Declared off afterwards:** nothing is undone. Papers and coming tests carry `holiday` (the reason) and show a badge; for a holiday or a
  no-classes special day the test's subject teacher is told (`test.holiday`). A change of the timings tells nobody, it only shows the badge.
- **Marks count:** `marked` counts the children in the class now; `hasMarks` (any marks, also of one who left) keeps the test from being taken away.
- **Kind "Class test":** no new exam is of this kind (teachers add class tests under Class tests); one made before keeps it.

## Publishing the report cards (2026-12-17)

The owner asked: once every subject teacher of a class has put in the marks, the **class teacher** gets a *Preview* of the school's report card, and when the class
teacher *Publishes*, the parents see their own child's marks and report card. Not before: **a parent never sees marks straight from the subject teacher.**

* **Record:** `ExamPublish` (tenantScope, `academicYearId`), one per (exam, class, section) with `publishedAt`, `publishedBy`, `withdrawnAt`. Never deleted: *Take back* sets
  `withdrawnAt`, publishing again clears it. A class with one section is the unit with `sectionId` null.
* **Routes** (teacher, school admin, principal; `examIsActive` first): `GET /exams/:id/class-report-cards?classId&sectionId=none` (the preview: every child's report card of the
  class, in the school's own format, plus the state), `POST /exams/:id/publish`, `POST /exams/:id/unpublish` (body `{ classId, sectionId }`). The class list
  `GET /exams/teacher/class-results` now carries `report: { ready, waiting[{ subject, left }], canPublish, published }` for each class.
* **Who:** the class teacher and the mother teacher of that class (section) only (`403 NOT_CLASS_TEACHER`: "Only the class teacher publishes the report cards."); the helper teacher may
  read and **preview** (the preview says `canPublish: false`), not publish and not write a remark. School admin and principal may publish any class (the school admin and principal need no permission tick; the class teacher goes through the teacher's **`exams.view`**, which the school can take away on the Permissions page: with it taken away from both the Teacher and the Class teacher lists she gets `403 FORBIDDEN` on Preview, Publish and the remark, because these are exam screens. Code review 2026-12-18: the docs said she "always may"; the check was always there and now is written down and tested). **The school's button (2026-12-17, owner: "admin ke liye bhi publish button")**: `GET /exams/:id/results` (the Result list) now carries `report` for every class, with `canPublish` true only for admin and principal (a staff member who just reads results gets false, and the same staff member **can open the Preview**, see "Who may look" below); web, the Result page has a *Report cards* column (Waiting / Ready / Published) and an opened class has the same bar as the class teacher's (Preview, Publish, Take back); app, *School results* has a *Report cards* section with a row per class (what waits, Publish / Take back, opens the cards with the remark boxes).
* **Who may look (2026-12-18, owner: "staff ko dekhne ki permission deni chahiye, kis class ke bacchon ke marks kya hain, kisi ke bacche padh rahe honge ya koi relative"):** the Preview
  (`GET /exams/:id/class-report-cards`) is also open to whoever the school lets read the whole school's results, the permission **`exams.manage`** (a staff member, or a Coordinator who also
  teaches), for **every class**, as the school does. They only read: `canPublish: false`, no remark box, and Publish, Take back and the remark stay `403`. A staff member whose role has no
  `exams.manage`, a subject teacher with no post in the class and a parent are still `403`. Before this the Result page offered Preview to such a staff member and the route refused it.
  Route check: `requireAny(readers, class teacher or helper)` (`middleware/permission.ts`); service: `mayAct(..., "read")` asks `worksOnAllClasses(caller, "exams.manage")`.
* **Exams marked before the rule keep showing (2026-12-18, owner chose: "purane exams ko backfill karke published maan lein, parents ko kuch badla nahi dikhega"):** a missing record reads
  "not published", so on the day of the update every parent would have lost the marks they saw the day before. The one-off **`npm run migrate:exam-publish`**
  (`exams/services/backfillPublish.ts`) gives every class (section) that already has a mark in an exam a published record ("by School", the day its marks were last entered), for every school
  at once. No bell goes out. Run it again as often as you like: a class that already has a record, even one the class teacher took back, is left alone, and a class with no mark yet gets none
  (its first marks follow the new rule and wait for Publish). **Run it once when the rule goes live, before the teachers start marking new exams**, or the classes marked in between would be
  shown as published too. Not an admin override: Publish still needs every child's result.
* **Publish locks the marks (2027-01-01, the owner: the school checks the results, then sends them; a mark must not change behind it):** from Publish until *Take back* there are no
  15 minutes. Changing a mark that is in, clearing it, or the sheet's out-of is refused for a teacher (`409 CHANGE_NEEDS_REQUEST`, `MARKS_LOCKED`) until the school admin accepts a request, which
  allows one change. A child or a paper with no marks yet is still filled in, and is locked at once. The school admin is never held to it. The sheet says `published`
  (web: a *Published* badge in place of "Change till"; both: "Are you sure?" says so). `shutIn` in `published.ts`, `minutesOf` in `marks.service.ts`. Class tests are not published: nothing changed there.
* **Once sent, only the school takes it back (2027-01-01, the owner):** the class teacher may *Take back* a published class until the school has sent a child of it. After that (or when the
  class was published before children were sent one by one, so every parent sees it) it is `409 SENT_TO_PARENTS` for her; the school admin, the principal and whoever has `exams.release` still
  may (`seenByParents` in `published.ts`, `sendsResults` in `publish.service.ts`; the state says `canTakeBack`). When the school has taken every child back she may again.
* **One button for whoever sends (same day):** a person who may send results sees *Send to parent app* and no *Publish* beside it, web and app: sending publishes the class too. The Send question
  says a subject with no paper (`noPaper`), as Publish does. `POST /exams/:id/publish` still takes the school's call.
* **A teacher's mark after sending is checked again (2027-01-01, the owner):** for a mark the school has not seen: a late first mark, or a request from an app of before (a request now carries the new marks, and accepting it changes them for the parents too: docs/requests.md). When a teacher (anyone who may not send results) changes,
  clears or first enters a mark of a child who is sent, that child's `ExamRelease` is taken back **before** the mark is written (`takeBackChanged` in `published.ts`, called by `marks.service.ts`): the
  parents see nothing of the exam until the school sends the child again, and then hear "results are out" once more. The admins and the staff with `exams.manage` get *Check and send again: Asha Verma of Nursery*
  (`Notify.resultsTakenBack`), which opens the class; the Send list says *Marks changed* (`marksChanged`, from `marksChangedAt`). The request itself says "Already sent to the parents". The same mark
  saved again takes nothing back; a change by the school, or by whoever has `exams.release`, goes to the parents at once. A class published before children were sent one by one is not covered.
* **Strict gate:** every active child of the class must have a result (marks or *absent*) in every live paper of the class, else `409 MARKS_NOT_IN` ("These marks are still to come:
  English (2 children)."); also `NO_PAPERS`, `NO_STUDENTS`. Publishing twice is harmless (one bell), and so is taking a class back and publishing it again: **no second bell** goes to the parents (2026-12-18, code review; before, each take back + publish rang the whole class again). Two publishes at the same moment make one record and one bell (the unique index settles it). Inactive papers do not count.
* **Parent:** the child's exams show marks and summary only if the exam is published for the child's current class (section) **or** for a class where the child has marks
  (a moved child keeps what was written in the old class once **that** class is published). **Result by result (2026-12-18, code review):** a mark is shown only when the class (section) it was *written in* is published. A child who moved from an unpublished class into a published one sees the new class's marks and not the old class's until that is published too (`published.ts` `publishedForChild(...).shows`); the report card is cut the same way (`DocumentsService.reportCard(..., shows)`) and its rank is left out while some marks are hidden. `GET /parent/children/:id/report-card` is `409 REPORT_NOT_PUBLISHED` before that.
  `ChildExam.published` says which.
* **Bells:** staff (admin and class teacher "Marks of X") are told of every mark as before; **parents are told of a mark only once the class is published**, plus one
  "<Child>: <Exam> results are out" bell on Publish (kind `exam.marks`, opens the child's page) and "Report cards published" for the admins (link `/documents?kind=report-cards`). After
  publishing, a changed mark tells the parent again as before.
* **Screens:** web, *Result* page: a bar above each class table (waiting subjects / *Preview report cards* / *Publish* / *Take back*; `components/exams/ClassReportBar.tsx`). Teacher app,
  *Result* page: a *Report cards* row with the same states and a Publish / Take back button; pressing the row opens every child's card (`ReportCardsScreen`, a simple card per child, not the
  printed A4). The parent app needed no change. A published class that stops being complete (a child joined later, a paper was added) keeps its Published badge and also lists what is still missing (web bar, app row, shown amber); the app writes the published day in India time (a class published at 1 am on 18 Dec reads 18 Dec, not 17).
* **The class teacher's remark from her own login (same day, owner: "pehla tareeka bana do, web aur app dono mein"):** `PUT /exams/:id/remarks` `{ classId, sectionId, studentId, remark }` (class or mother
  teacher of that class, or the school; a helper, a subject teacher and a parent are `403 NOT_CLASS_TEACHER`: "Only the class teacher writes the remark."). It writes the **same `ReportRemark`** the
  school's Documents page writes (up to 300 letters, no `<` `>`; empty takes it away; one per child and exam), so whoever wrote last is what the card prints. The child must sit in that class (section) now,
  else `404 STUDENT_NOT_FOUND`. It may be written before the marks are in; **from Publish until Take back it is locked for the class teacher** (2027-01-01, `409 REMARK_LOCKED`, the preview answers `canRemark: false`), the school is never held. Screens: a *Class teacher's remark* box with
  *Save remark* under each child's card in the web Preview (not printed) and on the app's Report cards screen; the card shows the new line at once, the cards are not read again. Only the people who may
  write now see the box (`canRemark`).
* **The app's card (2027-01-01, the owner):** a student search on top (name or roll number), the total in a strip of its own (*Total marks*), no grade beside a subject and no rank. The web Preview has the same
  search (name or admission number; Print prints the cards shown). A card not searched for is only hidden, so a remark being written stays. The printed card and the parent app show no grades and no
  rank either (same day); a grade the teacher gave instead of marks stands where the marks would.
* **Rank** is nowhere by itself: a school that wants it adds the *Rank* line in Settings > Marksheet template > Edit. The line is left out of designs taken from an old template.
* **Not built:** a permission to hand publishing to someone else; a remark box before every mark is in (the Preview opens only once they are). The Documents page still prints any class (it is not blocked).
* **Existing exams:** marks entered before this change stay hidden from parents until each class is published.
* Tests: `backend/src/main/exams/__tests__/examPublish.test.ts` (state, gate, roles, parent before and after, bells, take back, preview, the helper's preview, the remark); old tests that read a parent's marks call
  `publishAllClasses` (`backend/src/test/publish.ts`) first. Web `pages/exams/__tests__/MyResultReports.test.tsx` and `pages/school/__tests__/ExamResults.test.tsx` (the school's side); app `__tests__/reportcards.test.tsx`.

## Class tests, round 2 (2026-12-18)

The owner's flow: the subject's teacher puts a test on a day for a class; the parents, the class teacher and the school see it at once; the marks follow after the test with **no Publish step**
(a class test is not an exam: the marks show to the parents the moment they are saved); the marks could be changed **twice** and were then final (until 2026-12-29: now 15 minutes, then a request). And:
"holidays, events mein koi test assign na ho; agar koi bada exam ho to bhi nahi; message mein bata dena ki already exam hai ya holiday hai, choose another date".

* **Marks: 15 minutes, then a request (2026-12-29;** before, changed twice and then final for everyone**).** The first entry of a child is free, also later for a child with no mark yet.
  Who entered it changes it (another number, absent, or cleared) for 15 minutes, as often as needed; then `409 CHANGE_NEEDS_REQUEST` until the admin accepts a request (`test_marks`, one child,
  one change). The **school admin** changes marks that are in at any time, but does not enter first marks. `getTest` sends `canMark` and each child's `locked`, `changeableUntil` and `history`
  (every change with who and when: docs/requests.md). Two people saving at the same moment: the second is `409 MARKS_SAVED_MEANWHILE`.
* **Day, topic and size close once the test is held.** `PATCH /classroom/tests/:id` is `409 TEST_LOCKED` as soon as any mark is in or the day has passed (it says: take it away and set a new one if it
  did not happen; a test without marks can still be taken away). `testDto.detailsOpen` is the opposite (no mark in and the day not passed): web and app hide the pencil / "Change this test" when it is `false`.
  An older server sends none of the three: the screens then behave as before. Taking a test away with marks in is still `409 TEST_HAS_MARKS`.
* **No test on an event.** A calendar event of the school (`CalendarEvent` kind `event`, whole school) and a school function (`SchoolEvent`: the whole school when it names no class, else the classes
  it names; a many-day function blocks every day of its range) refuse a class test on that day: `409 EVENT_DAY`, "<19 Dec> has <Sports Day>: choose another day for the test." The earlier rules stay:
  Sunday, weekly off, holiday or a special day without classes (`NOT_A_SCHOOL_DAY`), and a **full-exam paper of that class** that day (`EXAM_DAY`, "Class 5 writes Half-Yearly Exam that day. Choose another day
  for the test."). The exam rule is the class's **own paper days**, not the whole exam period: a day inside the exam with no paper of that class is allowed. (Unit tests and other non-full exams never block.)
* **The days the form does not offer.** `GET /classroom/days-off?classId=&for=test` (`testDaysOffAhead`, `classroom/services/testDays.ts`) returns the holiday and special-day list **plus** the event days and
  the class's full-exam paper days, sorted. Every item is `{ date, reason, message }` ("19 Dec has Sports Day", "Class 5 writes Half-Yearly Exam on 22 Dec", "13 Dec is a Sunday"). Without `for=test`
  the list is as before (the exam forms) and only gains the `message`. Web: `useTestDaysOff` (the calendar greys the days, a typed one shows "<message>: choose another day", the old "No school that day (...)" line
  when an older server sends no message); app: `classTestsApi.daysOff` and `newTestProblems({ off, offWords })`. The server still refuses the day if a form was filled in before the event was made.
* **Screens.** Web and app: "Change till 10:45 am" while the 15 minutes run, **Request** on a child whose marks are locked, **Changed 2 times** under the name for the record, and "Are you sure?" before Save
  (not for the admin). Only the children changed are sent.
* **Not built:** blocking a test anywhere inside an exam's period (only the class's paper days are blocked); moving a held test to another day (take it
  away, set a new one).
* Tests: `backend/src/main/classroom/__tests__/classTestRules.test.ts` (26: events, days-off list, the marks rule, the details lock), `exams/__tests__/daysOff.test.ts` and `pastDays.test.ts` (updated: items carry
  `message`, a held test is closed); web `pages/exams/__tests__/ClassTestsPage.test.tsx` and `utils/__tests__/classTests.test.ts`; app `__tests__/exampapers.test.tsx` ("2026-12-18").

## The marksheet: made from the exam timetable, and the filled sheets on the website (2026-12-21; rewritten 2027-01-01)

The owner, 2027-01-01: "marksheet me har baar set nahi karna ... jaise exam timetable hoga waisa hi marksheet; setting me ja kar bas design / template select karna hai".

* **The marks table is the class's exam timetable** (`documents/services/marksheetTable.ts`, read by the filled sheets and by the Settings page): one column for each exam of the year that has papers for the class
  (by its first day, under its own name), one line for each subject of those papers, or the lines a paper is split into. Nothing of it is saved, so a new subject, a new exam or a new name is on the sheet at once,
  and each class has its own. 12 exams at most; beyond that the full exams stay and the tests are named above the sheets (`unplaced`).
* **Settings > Marksheet template is only the design**, one for the school: the template (six looks), colours, header, footer, logos, the student's lines, total / percentage rows, bottom lines, signatures.
  *See it for* shows it on a class's own exams and subjects; made-up marks until a class has an exam timetable. One Save: `PUT /documents/marksheet/letterhead` with `design` (left out: the saved design stays).
* **Counts in final result (%)** is on the exam itself (`Exam.counts`, 0 to 100, default 100). **No screen asks for it now** (2027-01-01, the owner: "abhi ke liye hata do, clear nahi hai"): every exam counts in full; the API still takes it. 0 leaves the exam off the marksheet. It can be changed after the exam
  is over, alone (`{ counts }`), because the year's result is made after the exams; everything else of an exam that is over stays `409 EXAM_OVER`.
* **The old templates** (`MarksheetTemplate`: exams, subjects and percentages typed in Settings) are not written or read for marks any more, and are not deleted. Until a school saves its design, its student lines,
  rows and bottom lines are taken from the template it had for every class. Their percentages are not carried over: a school that used them sets them once on its exams.
* A class with no paper in any exam: `409 NO_EXAM_COLUMN` ("This class has no exam timetable yet"). The same code when every exam of it counts 0.
* **One box per line on the website** (Result > My subjects, and the marks window of a class): the same rules as the phone app (`utils/examMarks.ts`). Only the children whose boxes changed are sent.
  A sheet already saved as one number keeps one number.
* **Marksheets** (Result: the class teacher's My class, and the school's class page): every child, one A4 page each. A student search on top (2027-01-01: name or admission number on the web, where Print
  prints the ones shown; name or roll number in the app, where the arrows go through the ones found).
* **Marks never drop off a sheet** (`exams/services/marksheets.service.ts`): marks given on a line the paper no longer has show as a whole on the subject's first line. A sheet entered line by line keeps its own out-of when the paper's maximum is changed.
* **Not done:** "Promoted to" is never filled (the school's decision, no rule for it).
* Tests: `backend/src/main/exams/__tests__/examMarksheetBreak.test.ts`; web `utils/__tests__/marksheet.test.ts`, `utils/__tests__/examMarks.test.ts`, `pages/exams/__tests__/MyResultPage.test.tsx`,
  `components/settings/__tests__/MarksheetTab.test.tsx`.

## Grading system: the school's grades, and Marks or Grade for each subject (2027-01-01)

The owner: "kisi subject ko 2 tarah se de sakte hain, marks ya grade ... Schedule exam ke side mein button Grading system ... grade hamesha capital, 3 character se zyada nahi ... teacher end mein grade hi daal payega ... app par
sabse upar list ki kitne se kitne par kaunsa grade".

* **Exam timetable > Grading system** (a button beside *Schedule exam*, for `exams.manage`; it was Documents > Grading, `/documents/settings`): where each grade starts, where it ends follows from the one above, the last
  starts at 0, and the pass mark. The usual scale is A+ 90, A 80, B+ 70, B 60, C+ 50, C 40, D 33, F below, pass 33 (`GRADE_BANDS`; the web's copy is `constants/grading.ts`). A grade is capital letters, 3 at most
  ("A++"), starting with a letter. One scale for a school: report cards, marksheets and teachers use it. What the body leaves out stays (the principal's name is saved by itself on Documents).
* **Each paper says Marks or Grade** (`ExamPaper.gradeOnly`). `true`: given as a grade only, so no marks (its parts, if any, each take a grade; `400` for a part with marks), and the teacher picks one of the school's grades or Absent
  (`MARKS_NOT_ALLOWED`). `false`: marks only (`GRADE_NOT_ALLOWED`). `null`: a paper from before, which follows the old school-wide `marksEntry` (no longer on a screen; either, by default) until it is edited.
  Once a child has marks or a grade it cannot be switched (`409 PAPER_HAS_MARKS`).
* **Each part has its own Marks or Grade** (2027-01-01, the owner: "written marks ho, oral grade ho"). *Oral / Practical* stays for a grade subject. The choice on top is how the first part (Written) is given and what a part added
  starts as; pressing it changes the parts too, and each of the others can then be changed in its own box. `gradeOnly` is true only when every part is a grade. Written in marks: it is what the numbered parts leave of the total.
  Written a grade: the numbers of the other parts add up to the total.
  * Every part a grade: the result says each ("Written A, Oral B", `ExamMark.grade`), and passed or not is the average of their middles, a missed part 0 (`gradesTogether`).
  * Some in marks: the total is of those only; the grades stand under it on the class result and the report card (`gradesIn`, `lineNotes`) and do not pass or fail the child.
  * The marksheet has a line for each part, the grade ones under the added lines. The list of grades is on the marks sheet whenever a part takes one.
* **A grade subject is in no total or percentage** (nobody gave a number). It is shown on the report card and on the marksheet under the added lines, and still says passed or not: the middle of its range against the pass mark, so
  F is not passed. An exam given only in grades has no total; its result is read from the grades.
* **The list of grades with their ranges** stands on top of the sheet wherever grades are filled: the app's marks screen (`GradeKey`), the web Result page and the class's Exams panel.
* The teacher's own ranges of 2026-12-20 (`GradeScale`) are gone; `PUT /exams/grade-scale` answers `409 GRADES_BY_SCHOOL`. `GRADE_NOT_SET`: a name that is not one of the school's.
* **What is saved already stands.** A rule or a scale changed later applies to boxes filled or changed from then on.
* On a paper from before, a grade counts as the middle of its range, of what the box is out of (to the nearest half).
* Class tests are not touched. An installed staff app from before shows "Marks out of 100" above a grade subject but takes only grades; the list on top needs the new app.
* Tests: `backend/src/main/exams/__tests__/examGrades.test.ts`; web `MyResultPage.test.tsx`, `examMarks.test.ts`, `DocumentsMore.test.tsx`; app `__tests__/examgrades.test.tsx`.

## Who takes which subject (2026-12-22)

The class's subject list (Timetable & teachers) says what a class studies, with **choices** ("Third language": Sanskrit or French). Until now nothing said
which child took which, so every child was on every sheet, and a class with a choice could not publish without marking half of it absent in the other.

* **Student subjects** (the class's Timetable & teachers page for the school; **My class** for the class teacher): a dropdown per choice (one of them, Both,
  None, Not chosen yet) and, for a subject only some children take, a tick per child. The school, whoever may change students and the class teacher set it; a
  helper teacher reads it. API `GET/PUT /subjects/choices`; model `SubjectChoice`, one per child and year, only where something differs from "everything".
* **The rule** is in one place, `subjects/services/choices.ts`: a child does not take a subject that another section of the class studies and theirs does not;
  else what was said for the child; else not the other subjects of a choice they made; else they take it. With nothing recorded nothing changes.
* **What follows it:** exam marks sheets (and refused saves, `SUBJECT_NOT_TAKEN`), class tests, teacher and class results, Publish (waits only for the
  subjects each child takes), report cards, rank, the promotion pass list, admit cards, marksheets (the child's lines only), the parent's
  exams, tests and exam week, and the exam timetable.
* **Marks are never lost:** a child who was given marks in a subject and then leaves it stays on that paper and card until the marks are cleared. An absence
  alone of a subject they do not take counts for nothing (it is what teachers used to enter to finish a sheet).
* **Exam timetable:** two papers of one class may be at the same time when no child takes both (the two subjects of a choice once everyone has chosen, or two
  sections' own subjects). A choice that would seat a child in two coming papers is refused (`CHOICE_CLASH`).
* **Year by year:** choices are of one academic year and are not carried to the next; a new student takes everything (and is "not chosen yet") until said.

Not built (ask when wanted): choosing subjects at admission or on the student's page; importing choices from Excel; a parent or student choosing from the
app; carrying choices over at year rollover.

**Staff app (2026-12-25, the owner's decision):** *Student subjects* on My class (Students, for a class the teacher holds a post in) and on a class's
timetable (Class timetables), `features/students/subjects/StudentSubjectsScreen.tsx`. Same API and rule as the web; the phone shows one choice or
subject at a time (chips on top), a dropdown or a tick per child, "Set the rest to" and All / None, and one Save for every chip. `canWrite` false
reads only.

## Lines of a paper, and Send to parent app (2026-12-22)

* **What a paper is out of, and its parts (2026-12-23; the page's Marks column since 2027-01-01, the owner: "English 100 ka, oral 30 ka kar du to written 70 ka hoga, usse zyada nahi").** On the Exam timetable
  page each row says its **Marks**; a new row starts with the marks of the one before. The split is one line under the row: Written 60 + Oral 30 + Practical 10 (no "= 100" after it: the total is in the Marks box; the owner, 2027-01-01). *Oral / Practical* splits the paper: Written and Oral (names can be typed over, *Add more* gives Practical, Project, up to six). The
  school types the total and the other parts; the first part is what is left, never typed, and parts that take the whole total or more are refused at once (`utils/paperParts.ts`). Saved as
  `ExamPaper.parts: [{ name, max|null }]` (names up to 20 letters, unique). Marks left empty: whoever enters the marks writes what they are out of. A part with `max` null is given as a
  grade (see *Grading system*). Once the paper has marks its parts are only read. On the marksheet: "English Written", "English Oral". The paper is
  then out of what the lines add up to (`maxMarks` is written by the server; a different `maxMarks` sent with no lines for a paper that has lines is refused). **Marks entry** takes the paper's lines first
  (`sheetLines`: lines marks were already given on, else the paper's lines), so the teacher sees Written / Oral / Rhymes boxes. **The marksheet** has those lines
  (`tableOf`): the union of line names over the exams in the order they come, a box only where that exam has the line (a grade line is a `grade` box), an exam that leaves the paper whole puts it
  on the first line. Once marks are entered a paper's lines cannot
  change (`409 PAPER_HAS_MARKS`); taking them off or changing them before that is free.
* **Parents do not see a child's result until the school sends it** (the owner: "bydefault jab tak school publish nahi chahta parent nahi dekh sakta"). Publish (class teacher or
  school) marks the class `ExamPublish.byChild = true` and rings no parent. **Send to parent app** (school admin, principal, and since 2026-12-31 whoever has `exams.release`; web Result > open a class > *Send to parent app*)
  lists every child with what is **due now** on their fees (`fees/services/standing.ts`, overdue plus due today). The school ticks the children and sends: `POST /exams/:id/release`
  `{ classId, sectionId, studentIds, allowDues }`. A child owing fees is refused `409 FEES_DUE` unless `allowDues: true` (the school's own decision, saved as `withDues`).
  Each child's parents get the "results are out" bell **once** (`ExamRelease.notifiedAt`): sending again after a take back rings nobody twice. Later mark changes ring only released children (`onlyChildren`). `POST /exams/:id/release/withdraw` takes a child back,
  `GET /exams/:id/release` reads the sheet. Record: `ExamRelease` (one per exam + child, `withdrawnAt` when taken back). Taking the whole class back hides every child again.
* **A forgotten subject is said in the Publish window (2026-12-31, the owner):** "Computer Science has no paper in this exam." (`report.noPaper`, web and app). Counted: the academic, active subjects given to
  this class or section (its Allotments) that a child there takes, with no live paper for the class. Activities (Dance, Games) are not. It only tells; Publish is not stopped (a unit test may hold three subjects).
* **From the class teacher to the parents (2026-12-31, the owner):** a class teacher's Publish tells the school (`Notify.examReadyToSend`: "Results of Class 5 are published: Half-Yearly
  Exam"): the admins and the staff with `exams.manage`. It opens that class (web `/school/results?exam=&class=&section=`; app: the sending screen for who may send, else School results).
  Publishing again with no change, and the school's own publishing, ring nobody. The permission **`exams.release`** (staff; brings `exams.manage` with it) lets a person check and send;
  `exams.manage` alone reads results and cannot send. **Send asks first**, web and app: how many children it goes to, and under it the children with fees due by name, each with a
  **blank box**; only the ones ticked go too (`allowDues`). In the list those children have no box. This replaced the "I decide to send them anyway" tick. The school may still send
  a class its teacher has not published, once every mark is in: sending publishes it.
* **Staff app (2026-12-25):** the report cards row (School results, and My class) has **Send to parent app** for whoever may send,
  opening the same sheet on the phone (`features/exams/ui/SendToParentsScreen.tsx`: tick children, fees due, *Preview report cards*, take one back). The row
  says "Sent to the parent app: x of y", and Publish says that the school checks the results and then sends them.
* **`npm run migrate:exam-publish` is for before this rule only:** it skips a school that already has a class published child by child, but run on any other school it would open a class that has marks and no record to every parent.
* **Classes published before this rule** (`byChild` false) stay visible to every parent until the school takes the class back (`everyoneSees`; sending is refused `OPEN_TO_ALL`).
* **Who fills marks is unchanged:** the class teacher fills only their own subject; subject teachers theirs; school and staff with `exams.manage` any (the owner decided against an "all subjects" permission).
* **A part on another day** (2027-01-01, the owner: "written aaj hai, uska practical kisi aur din"): each part but the first has a small calendar in its box (*Same day* until a day is picked; picking the paper's
  own day puts it back). `ExamPaper.parts[].date`, null = with the paper. The day is inside the exam, not passed, and a school day of the class. That day is a row of its own in the timetable ("Hindi · Oral"), and
  children, parents, teachers and the admit card read "Oral: Wed, 20 Jan, 12:00 PM to 1:00 PM" under the subject. It does not take over the school day (the class timetable) and is not counted in duty days.
* An open row has two lines, each thing under its own column (`moreRow`): who enters the marks under Subject (only for a subject the class does not study), the split under Marks.
* **The time of a part** (the owner: "oral ka time bhi pucho: exam ka hi time ya alag"): the clock beside the calendar asks *Exam time* or *Another time* (`PartTimeDialog.tsx`). `ExamPaper.parts[].start` / `duration`, null = the paper's hours;
  API `parts[].startTime` / `endTime` (both or neither; left out of a change = kept, null = back to the exam time).
  A class has one thing at a time: a part on another day, or with its own time, takes its hours like a paper does (`paperParts.ts > sittingsOf`, `paper.service.ts > rowsOf`). Oral on the 14th 12 to 1: an exam 9 to 12 fits that day; oral at the exam time:
  no exam that day; an exam is there: the oral goes after it. Refused with `PAPER_CLASH` for a new or changed paper, and when the exam's time is changed on top. The web says it before Save (`utils/sittings.ts`) and its Save sends the changed papers first, then the new ones.
  Once the written's day has passed the paper is closed but for the day of a part still to come; a part that was held stays as it was (`held.ts > heldParts`).
  Marks: a line opens on its own day (`lines[].opens`), so Written is saved alone. `ExamMark.marks` stays null until every line is in, so the child counts as not marked and the class cannot be published until then.
  Filling the empty Oral later needs no request though Written is locked (`students[].open`), and it has its own 15 minutes (`parts[].at`). Each line has its own Absent (below).

## The time of an exam, and Preview (2027-01-01)

The owner: "upar timing bhi batao ki is class ki time kya hai; default sab mein ek hi timing ho jayegi, aur chahte ho to kisi ek class ki time alag bhi ho sakti hai" and "ek Preview ka button do".

* Over the table of Timetable > Exam timetable: the class, **Time: 9:00 AM to 12:00 PM** with **Change**, and **Preview**. Change asks for *All classes* or *Only Nursery*; a class with its own time says "Only Nursery" beside it.
* `Exam.timing` (one for all) and `Exam.classTimings[]` (a class's own). `PUT /exams/:id/timing { for: "all" | "class", classId?, startTime, endTime }` (`services/timing.service.ts`). Papers keep their own `start` / `duration`, which everything else reads (app, parents, admit card, duties): setting a time writes it on the papers of those classes that are not over, the ones taken off too.
* For all: a class with its own time keeps it, but the class it was set from (`classId`) goes back to the common one. Not set yet: the page shows the time the papers have, else 9:00 for 3 hours (40 minutes for a test); `classTiming` in `utils/exams.ts`.
* A paper shared with a class that stays at another time is parted (its syllabus and photos go along); refused once it has marks (`PAPER_HAS_MARKS`). Two papers of a class on one day would meet at one time: `PAPER_CLASH`. A paper that is over keeps the time it was written at, and a Time column then shows.
* The parents and teachers of the classes hear one message ("The exam is now 9:00 AM to 10:00 AM"), not one a paper.
* **Preview** (`components/exams/ExamPreview.tsx`): the class on screen as a date sheet, with the rows not saved yet, or *All classes* in one table (days down, classes across); Print prints what is shown.

## Absent for one line, Oral today, and copying a timetable (2027-01-01)

* **Absent for one line.** A paper with lines (Written, Oral) has an *Absent* beside each line's box, and *Absent in all* for the child. Away in the oral and there in the written: only the
  oral is Absent, which is 0 of its marks (the paper stays out of the same), and the child is not `absent` in the paper. Kept as `ExamMark.parts[].absent`; away for every line becomes the row's own `absent`.
  A line with Absent counts as filled, and obeys the line's day, the 15 minutes and the lock like marks. *Absent in all* before the oral's day marks only the lines already held; the oral stays open.
  Said as: "35 / 50 (Written 35, Oral Absent)" in the change record, **AB** on the marksheet's line, "Oral absent" under the marks on the class result and the report card (`absentIn`), "Oral Absent" in the parent app.
  An app from before sends no `absent` for a line: what is saved stays.
* **Oral today.** `GET /exams/teacher/today` (teacher, `exams.view`): the orals and practicals held today apart from their paper (another day, or a time of their own) in the subjects the teacher teaches, one for each
  class. On Home in the app and on the website's teacher dashboard, above the periods; a tap opens that class's marks. Nothing is drawn on other days. An oral held together with its paper is not in it.
* **Copy from class** (Exam timetable, beside Preview; there when another class of the exam has a timetable). Choose the class: its subjects open as rows in this class's table with day, marks or grade, and the
  Oral / Practical with their day and time. Nothing is saved until *Save*, and every check of a new row applies. Left out: subjects this class already has, subjects it does not study (named in a message), more
  than 15, and the syllabus (it is the other class's). A day this class cannot use (taken, school off, passed) comes empty: *Choose the day*. The hours are this class's own. `utils/copyTimetable.ts`.

## A paper with its own teacher, and at most 15 papers (2026-12-24)

The owner: a class's exam timetable must take an oral or a practical that is no subject of the class ("Maths Oral"), show each subject's teacher on the right, and let the school name the teacher who enters the marks of such a paper, from the teacher app too.
- A name typed in the Subject box of a row that the school does not have is made a subject (as before: "Add ..."). Beside it, **Teacher**: a subject the class studies shows its own teacher (read only); one it does not study shows a teacher box, optional. Saved papers show the teacher too.
- `ExamPaper.teacherId` (optional). `PaperDto.teacher`. `writesMarks(..., paper)` lets that teacher read and save the sheet in every section of the paper's classes; `withPapersGiven` (markers.ts) adds the paper's subject to what the teacher "teaches" there, so My papers and My results list it (web and app, no app change). The class teacher still only reads.
- A class has up to 15 papers in one exam (`MAX_PAPERS_PER_CLASS`; the page's Add buttons go off; the server refuses the 16th). Still one paper per day per class and each subject once in an exam.
- Class timetable page: "Class ends" is the end of the day's last period (it said the end of the last lesson put in).
Tests: `examPaperTeacher.test.ts`, `ExamSchedule.test.tsx` (The teacher of each paper), `timetable.test.ts` (dayEnds).
