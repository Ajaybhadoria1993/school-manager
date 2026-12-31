# Teaching progress (asked 2026-11-27)

The user (Hinglish, summarised): what a teacher teaches in a class and the homework they give should be visible to the admin and the class
teacher (which teacher, which class, how much, what, what homework), and to the parent for their child, daily. One tab to analyse
teaching, with filters and dates: in which class and subject what is being taught and which topic is going on. The teacher says how many
chapters there are, then each day which chapter they taught.

Asked the same day, after the first version: a planned date per chapter with a "syllabus is behind" alert, a reminder for not writing the
diary, an Excel export, and copying chapters to another section or the next year.

It builds on the class diary (docs/parent-teacher-flow.md phase 4).

## What each person does

| Who | Where | What |
| --- | --- | --- |
| Subject teacher | **CW & Homework**, or Class work > Diary | **Add chapters** (total, names, finish by, finished; or **Copy from another section or year**) in the class's Diary; **Write**: chapter, "Chapter finished", class work, homework |
| Class teacher | CW & Homework (**My class**), Diary | **Reads** every subject of their class; does the above only for the subjects they teach there (2026-12-10, owner: "class teacher bas dekh sakta hai") |
| School admin, principal | **Teacher Daily Report** | Every teacher's day; **Reminder** (on or off, and the time) |
| Staff | Teacher Daily Report | Only with the permission `progress.view` (Permissions) |
| Parent | Child's page > Diary | The day's chapter, what was taught, homework; chapters done per subject (not whether they are late) |

**Who is a subject's teacher (2026-12-09):** the usual teacher the class's subject list (the Allotment) names, **and** any teacher a lesson of the class's *published* timetable names (`timetableTeaching` in `classroom/services/access.ts`; any week; a draft gives nothing). A school fills the timetable with teachers and often never sets the usual teacher, so a subject teacher saw no subject in My subjects and could not write the diary, targets or tests. Used by My subjects, the diary writer, class tests, targets, Teacher progress and My classes.

## CW & Homework and Teacher Daily Report (asked 2026-12-03)

"A section where a teacher writes today's class work and homework, class teachers too; the admin sees in the side bar which teacher taught
what today; the class teacher sees which teacher taught what in their class." Both pages read and write the **same class diary**.

| Page | Menu | Who | What |
| --- | --- | --- | --- |
| **CW & Homework** (`/class-diary`) | teacher, Main (`classwork.view`) | every teacher | **My subjects**: every class and subject they teach, the day's periods first with their times, "n of m written", **Write / Change** (the diary window). Subjects not on that day's timetable stand apart |
| same, tab **My class** | | class / Mother teacher, helper | every subject of their class that day: time, subject, teacher (Absent / On leave), class work, homework, or "Not written yet". The class teacher writes only the subjects they teach, and reads the rest; the helper looks |
| **Teacher Daily Report** (`/teacher-activity`) | school, Academics (`progress.view` for staff) | school admin, principal, allowed staff | one day, teacher by teacher (who has written first; 10 a page): figures (teachers who wrote, class work given, homework given, not given, away) of the teacher and class chosen; a closed row per subject that says **Given** / **Not given** / **Not yet** / **Away** for its **class work** and its **homework**, with the date and time each was given under it (amber when that was after the day itself), and "by Farhan Khan" when the subject's other teacher gave it (below); a row with something given opens on a press to the chapter, the full words and small photos (a photo opens large, and is only read when it comes near the screen); **Open all** / **Close all** for the teachers on the page (website; the phone opens a subject on its own screen); **Remind** beside a teacher who has something not given (below); "CW 1 of 2" and "HW 1 of 2" beside each name (2026-12-30; the app's list says CW + HW, Only CW, Only HW, Not given); filters teacher, class, status (Teacher and Class follow each other: a teacher chosen leaves only their classes of the day in the list, a class only its teachers). Looks only. The admin and the principal also have **Reminder**. With no subject given to any class it says so (**Assign subjects**) |

* Any day up to today (arrows). The address keeps the day, tab and filters.
* A class teacher or helper who teaches no subject of their own opens on **My class** (My subjects is still there to choose).
* Times of periods that follow each other are written as one stretch (a Mother teacher's day: "08:30 to 10:30").
* A subject is **due** on a day when the class's published timetable has it; a class with no published timetable has every subject with a
  teacher on a weekday; nothing on a holiday or a Sunday without a timetable. A class's and the school's look show what is due or written.
* A teacher who only took a period as a substitute cannot write that subject's diary (unchanged rule).
* `GET /classroom/day-diary?view=mine|class|school&date` (`services/dayDiary.service.ts`): `school` is `403` for a teacher (unless also staff
  with `progress.view`); `mine` and `class` are a teacher's only. Items: class, subject, teacher, `teacherAway`, `times`, `due`, `canWrite`,
  `chapters`, `entry`. Saving is the diary's `PUT /classroom/diary`.
* The diary window's fields are now named **Class work (CW)** and **Homework (HW)**.

## When a diary can be changed (asked 2026-12-06)

The owner’s rule, **kept by the server** (`classroom/services/diaryRules.ts`) so the website and the phone agree; the screens only say it.

* **Changes (2026-12-29**, the owner: "har cheez 15 min tk hi rhe"; before, two changes a day): the class work (with its chapter), the homework and each photo
  are changed or taken off by who gave them for **15 minutes**, as often as needed; then with a request the school admin accepted (`409 CHANGE_NEEDS_REQUEST`,
  `diary_entry` / `diary_photo`, docs/requests.md). Each half has its own 15 minutes; filling the empty one is giving. Two saves at the same moment: the second is
  `409 DIARY_SAVED_MEANWHILE`.
* **Class work (CW) any time (2026-12-08**, the owner: "CW to kabhi bhi upload, jaise 2-3 din ka ek saath kar diya, time nahi mila"): a day
  gone by takes its class work, its CW photos and its chapter whenever the teacher writes them.
* **Homework (HW) until the next school day (2026-12-08**, the owner: "HW usi din, ya agar next day off ya koi function hai to agle din"):
  its words and photos are written, changed or taken off only while every day after it, up to today, is no school for that class: a
  **Sunday**, a **holiday** of the calendar (the school's own or a standard one it kept), or a **special day** of that class with no classes or
  with a function (activity). Saturday's homework can be given on Sunday morning; on Monday it is closed (`409 HOMEWORK_CLOSED`), even
  with an accepted photo request (docs/requests.md). A break longer than 62 days closes it. Reads carry `homeworkOpen`; the write window
  greys the Homework box and its photos then. `diaryOpenOn` in `diaryRules.ts`; "today" is the school's clock (`utils/clock.ts`).
* The school admin is not held to the 15 minutes, but is to the homework's day. An entry from before the rule does not say who gave it: it is locked.
* `DiaryEntry.editCount`; `createdAt` is when it was first written, `updatedAt` when it was last changed. Both are returned as
  `entry.writtenAt` and `entry.editedAt` by `GET /diary` and `GET /day-diary`, so the admin sees when it was entered (Teacher Daily Report,
  the class’s Diary, the phone). `entry.halves` says of each half whether it is
  given, when it was first given (`givenAt`; 2026-12-30, the owner: "kab likha tha date aur time ke saath"; a photo alone counts, a later change does not
  move it, an entry from before 2026-12-29 has the time it was written) and until when the caller may change it (`changeableUntil`). The teacher's card
  says "Written 30 Dec, 9:04 pm by ..."; class work and homework given at different times say theirs apart. `editsLeft` and `locked` are sent only for the phone app from before 2026-12-29.
* **Two teachers of one subject on one day (2026-12-30, the owner)** share its one diary: the parents see one class work and one homework. The school's
  report (`view=school`) has the subject under each of them, with that teacher's own periods, "over" and Away; what the other one wrote is **Given**
  there with their name (`entry.halves.<half>.by`, absent when it is the row's own), and neither can be reminded of it any more. A period given to a
  teacher for that one day (`Substitution.planned`) is under that teacher, and the daily reminder goes to them (`takersOf` in
  `arrangement.service.ts`). The figures on top count such a subject once; "Teachers who wrote" counts only who wrote. `view=mine` has the
  teacher's own periods; `view=class` has one row per subject.
* **Before Save** the website and the phone say that it can be changed for 15 minutes and then not without the school admin (the admin is not asked).

## Syllabus (asked 2026-12-05 as "Topics", named Syllabus 2026-12-30)

"A subject teacher gets a tab for topics (chapters): writes the topics of each class they teach and completes each when it is done, so the
admin knows in each class how many are done and how many are left." 2026-12-30: "topic ka matlab yahan chapter hi hai ... topic ki jagah
Syllabus naam rakho; teacher likhe ki is class mein is subject mein total itne chapters hain, phir target mein dekhna easy; mobile app par bhi."
One `Syllabus` list per class subject (the chapters above); the word "topic" is not used for it any more.

| Page | Tab | What |
| --- | --- | --- |
| **Syllabus & Target** (every teacher; web `/my-syllabus`, a sidebar row after Class tests; app: a button after Feedback, in More and on the home) | **Syllabus** | one card for each class and subject they teach: how many chapters, how many done; each chapter **Complete** / **Undo** (app: under *Show chapters*); **Write syllabus** / **Edit list** opens the window: **Total chapters** and a name for each |
| **Teacher Daily Report** (web) | **Syllabus** | **one class at a time** (a **Class** dropdown with arrows, kept as `?class=`): the class's Chapters, Done, Left and No syllabus; its subjects (teacher, done, left) on the left, the chosen subject's chapters with the day each was done on the right (under the list on a phone) |
| **Academics > Syllabus** (app; the school admin, the principal, staff with `progress.view`) | | the class chips, a row per subject (teacher, "3 of 12 done"); opened, every chapter with the day it was done |

* **No chapter is said to be going on, and none is highlighted** (2026-12-30, the owner): a teacher may leave chapter 2 for later and teach 5, so a
  guess misleads. A chapter is only done or not done. The **Class** dropdown has class names only.
* A chapter left without a name is saved as "Chapter 3". A name is up to 50 letters (a longer one saved before 2026-12-30
  stays). Taking saved chapters off (a smaller total: the last ones go) needs a tick ("Yes, remove
  2 chapters") before Save; one that was taught is never taken off (`409 CHAPTER_IN_USE`).
* **Finish by** and **Copy from another section or year** are on the website's window only; a planned day is kept when the app saves.
* **Undo** asks first ("Undo this chapter?", **Yes, undo**), so a press by mistake takes nothing back.
* Until 2026-12-30 Syllabus and Target were tabs of CW & Homework, which now has only **My subjects** and (for who holds a class) **My class**;
  with no class of their own there are no tabs. The old web addresses go to the new page.
* One line under the tabs of both pages (web and app) says what the open tab is for; **My class** names the class(es).
* No day to choose: the syllabus is of the whole year. A year that is over is only read.
* **A new session (2026-12-30, the owner)** starts with the same chapters, all **Not done**: when the year changes by itself
  (`docs/academic-years.md`), `copySyllabusToYear` gives each class subject last session's names in the same order, without done or planned
  days. **Targets, class work and homework start empty.** The old session keeps its own lists, done days, targets and diary, read with the
  year picker. The diary of a class without sections is read for its own session too, so a day of March does not show last session's class.
* The class diary's chapter picker, the targets, the parent's page and the late-chapter bell read the same list.
* `GET /progress` and `GET /targets` say `mine` for a subject the signed-in teacher teaches: given to them, or named for it in the
  published timetable.

## Targets (asked 2026-12-08, made simple 2026-12-09)

"Teacher side ek tab do Target ... admin dekh paye progress." Then: "subject teacher set kare, lock ho jaye, dobara change karne mein
permission admin ki, aur mobile par bhi." Then (2026-12-09): "exam time table ko restrict mat karo ... teacher likh de aur admin dekh
jaye bas, class teacher bhi dekh paye ... kitne chapter, approx kab tak, target date de aur saath mein option: before month end, month end,
before half year exam ... simple, zyada extra nahi."

* **A target is one line**: **From chapter** and **To chapter**, each chapter's **name** if the teacher likes (**Chapter names (optional)** opens a box for each), the **Target date**, and **When** (Before month end, Month end, Before quarterly exam,
  Before half-yearly exam, Before annual exam). Just words: not tied to the exam timetable. A subject may have several lines.
  (2026-12-30, the owner: "kahan se kahan tak, aur chapter ke naam".) A target of before that day says only how many ("4 chapters") until it is changed.
* **The syllabus helps (2026-12-30):** the window says **Total chapters: 12** and lists the names of the chapters chosen; only a chapter the
  syllabus does not name has a box for its name. Everywhere a target is read, a chapter goes by its name in the syllabus (`syllabus` of
  `GET /targets`), else by the name written with the target; a name equal to the syllabus's is not kept with the target.
* **Add target** and **Edit** open a window with those boxes and **Save**. **Remove** asks first ("Are you sure?") and works only after its box is
  ticked. Each is saved on its own.
* **Who writes**: the subject's own teacher (the class teacher writes only her own subject; `403 NOT_THEIR_SUBJECT`). The school admin
  and the principal may write too.
* **Who reads**: the teacher their own subjects; the **class teacher** every subject of her class (under "My class: Class 8"); the
  school every class. Beside each subject: its teacher and the chapters done ("3 of 10 chapters done", from its syllabus).
* **No lock** (2026-12-29, the owner: "approval ki koi zarurat nahi"): a line is added, changed or taken off any time, with nothing asked and no request.

| Where | What |
| --- | --- |
| **Syllabus & Target > Target** (web `/my-syllabus?view=targets`, app the same) | a card per subject the teacher teaches: the saved targets, each with **Edit** and **Remove**, and **Add target**; for a class teacher, "My class" with the other subjects to read |
| **Teacher Daily Report > Targets** (web) and app Academics > **Teacher targets** | every subject (class, subject, teacher, chapters done, its targets with the chapters' names). On the web (2026-12-30) the classes are cards on top, each with how many targets it has; under them a card per subject that has targets, then one list of the subjects with none |

API (`/api/v1/classroom`):

* `GET /targets?classId&sectionId` (`classwork.view` or `progress.view`): `{ classes, rows: [{ classId, sectionId, classLabel,
  subjectId, subjectName, teacherName, mine, setBy, topicsDone, topicsTotal, syllabus: [names], lines: [{ id, chapters, from?, to?, names?, by, when }] }] }`; the
  rows teaching progress shows the caller.
* `PUT /targets` `{ classId, sectionId, subjectId, lines: [{ id?, from 1-60, to, names?, by, when }] }` (`classwork.manage`): the whole list,
  up to 24. `404 TARGET_NOT_FOUND`. `names` go with the chapters in order from `from` ("" for one not named). `chapters` (how many) in place of
  `from` and `to` is still taken: an old target, or an older app, whose unchanged lines keep the chapters and names they have.

Model: `SubjectTarget` (classroom/models/SubjectTarget.ts), one per class (or section), subject and year.

## Teaching progress: taken off (2026-12-03)

The page `/teaching-progress` (days, class, subject and teacher filters; Daily updates, Chapter progress, Teachers; Excel **Export**) was
removed from the website at the user's word, with its menu row: Teacher Daily Report and CW & Homework are what is used now. Its old address
goes to the home. **No screen** now shows chapter progress across classes, a range of days, or downloads the Excel; a class's Diary still
shows each subject's chapters and the late ones. The server's `/progress`, `/progress/log` and `/progress/export` are still there (no web
page calls them); the page is in git history if it is wanted back.

## Planned dates and "behind schedule"

* Each chapter may have a **Finish by** day (a day of the session). Planning is optional.
* A chapter is **late** when that day is gone (the day itself is in time) and it is not finished. Finishing it clears it.
* Once a day (at the reminder time) the chapters that have just become late are told in one bell line to the subject's teacher, the class
  teacher and the school (`syllabus.behind`; it opens that class's Diary). Each is told once; a new planned day is told again when it goes. This does not depend on the
  diary reminder being on.

## Copying chapters

The Chapters window lists the same subject's chapters of the class's other sections and of any section of the class in an earlier year.
Choosing one **adds** its chapters to the window (a name already there is not added twice); nothing is saved until **Save**. Planned days
come along only from this year's lists; "finished" never does. For a new year nothing has to be copied: the lists come along by themselves (above).

## The diary reminder (`diary.reminder`)

* On by default at **4:00 PM** India; the school admin or principal changes it (Teacher Daily Report > Reminder; 12 PM to 9 PM).
* Each teacher gets one bell line with the classes and subjects whose diary of today is not written; it opens CW & Homework on that day (`/class-diary?date=`), also when pressed days later.
* A class with a published timetable: only the subjects it has that day. Without one: every subject with a teacher, not on a Sunday.
* Nobody on a holiday (or a special day without classes), and not a teacher marked absent or on leave, or on their weekly day off.
* The API server asks every 5 minutes (`startReminders` in `server.ts`); once per school per day (`ClassworkReminder.lastRunOn`), nothing
  after 10 PM. **It goes only while the server is running** (a host that sleeps sends it when it wakes, before 10 PM).
* A bell line, which also rings the teacher's phone where phone push is set up (docs/notifications.md > Phone push). No email or SMS.
* **Remind (2026-12-30)**: Teacher Daily Report asks one teacher now, for the day that is open. Whoever may set the reminder (`progress.manage`)
  has it, on the website beside the teacher's name and on the phone in the opened subject. It is asked once more first, with what is not given.
  * What is asked: the subjects shown "Not given" of that teacher on that day, whatever the filters; "(class work)" or "(homework)" when only that half is
    left. The homework of a day that is closed for it is not asked. An absent teacher and a period not over yet are not asked (`409 DIARY_NOTHING_LEFT`).
  * The line says "Write today's diary", or "Write the diary of 29 Dec" for a day gone by, and opens that day (`/class-diary?date=`; for a
    Principal who teaches, whose login has no CW & Homework page, the class's own Diary).
  * The same teacher is not asked for the same day again within 30 minutes, the daily reminder counted too (`409 REMINDED_ALREADY`, with the time).
    A teacher with no open login cannot be reached (`409 TEACHER_HAS_NO_LOGIN`).
* **On the staff app** (2026-12-30, the owner) a teacher who presses the line in Notifications, or the notification on the phone itself, gets CW & Homework
  on that day (`features/notifications/open.ts` `diaryDay`); a line from before that has no day in its link, so it opens the day it came. Every other
  line only marks itself read.

## API (`/api/v1/classroom`)

* `PUT /syllabus` `{ classId, sectionId, subjectId, chapters: [{ id?, name, done?, plannedOn? }] }` (`classwork.manage`; the subject's
  teacher, the class teacher or the school). One list per class, subject and year, up to 60. `plannedOn` left out = unchanged, `null` =
  none; outside the session `400`. A chapter that was taught is not taken off: `409 CHAPTER_IN_USE`.
* `GET /syllabus/sources?classId&sectionId&subjectId` (`classwork.manage`, may write that subject): the lists to copy from.
* `PUT /diary` also takes `chapterId` (left out = unchanged, `null` = none) and `chapterDone`. A chapter alone is enough to save.
  `404 CHAPTER_NOT_FOUND` for a chapter of another subject. `GET /diary` returns each subject's `chapters` (`plannedOn`, `late`).
* `GET /progress?from&to&classId&sectionId&subjectId&teacherId`, `GET /progress/log?...&page&limit` and `GET /progress/export?...`
  (`classwork.view` or `progress.view`). Up to 366 days; the export `400 TOO_MANY_ROWS` over 20,000 updates.
* `GET|PUT /reminder` `{ enabled, time }` (school admin, principal).
* `POST /reminder/send` `{ teacherId, date }` (`progress.manage`): Remind, one teacher now.
* `GET /parent/children/:id/diary` returns each entry's `chapter` and `progress` per subject.

Models: `Syllabus` (classroom/models/ClassWork.ts), `DiaryEntry.chapterId`, `ClassworkReminder`.

## Decisions (not confirmed by the user)

* Chapters are kept per section and year; a new year gets last year's by itself, another section's are copied by hand from the Chapters window.
* The class teacher gets a bell when another teacher writes their class's diary.
* Writing a diary stays optional; the reminder asks, nothing forces.
* The reminder is on by default for every school.
* Parents are not shown that a chapter is late.

## Not built

Email/SMS for the reminder, a second daily reminder by itself, copying many subjects or sections at once.
