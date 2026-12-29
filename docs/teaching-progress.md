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
| **Teacher Daily Report** (`/teacher-activity`) | school, Academics (`progress.view` for staff) | school admin, principal, allowed staff | one day, teacher by teacher (who has written first; 10 a page): figures (teachers who wrote, written, not written), filters teacher, class, written or not. Looks only. The admin and the principal also have **Reminder**. With no subject given to any class it says so (**Assign subjects**) |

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
  given and until when the caller may change it (`changeableUntil`). `editsLeft` and `locked` are sent only for the phone app from before 2026-12-29.
* **Before Save** the website and the phone say that it can be changed for 15 minutes and then not without the school admin (the admin is not asked).

## Topics tabs (asked 2026-12-05)

"A subject teacher gets a tab for topics (chapters): writes the topics of each class they teach and completes each when it is done, so the
admin knows in each class how many are done and how many are left; in the daily report, a Topic tab." The topics **are** the chapters
above (one `Syllabus` list): no new record and no new API.

| Page | Tab | What |
| --- | --- | --- |
| **CW & Homework** (every teacher) | **Topics** (`?view=topics`) | one card for each class and subject they teach: the topics, **Complete** / **Undo**, a box to **Add** the next, **Edit list** (rename, remove, finish by, copy from another section or year); done and left |
| **Teacher Daily Report** | **Topics** | **one class at a time** (a **Class** dropdown with arrows, kept as `?class=`): the class's Done, Left and No topics; its subjects (teacher, **topic now**, done, left) on the left, the chosen subject's topics with the day each was done on the right (under the list on a phone). Asked the same day instead of every class on one long page; the teacher filter went with it |

* **Topic now**: the one the diary taught last while not finished; else the first not done ("Going on" once one is done, "Next" before).
* No day to choose: topics are of the whole year. A year that is over is only read.
* The class diary's chapter picker, the parent's page and the late-chapter bell read the same list.

## Targets (asked 2026-12-08, made simple 2026-12-09)

"Teacher side ek tab do Target ... admin dekh paye progress." Then: "subject teacher set kare, lock ho jaye, dobara change karne mein
permission admin ki, aur mobile par bhi." Then (2026-12-09): "exam time table ko restrict mat karo ... teacher likh de aur admin dekh
jaye bas, class teacher bhi dekh paye ... kitne chapter, approx kab tak, target date de aur saath mein option: before month end, month end,
before half year exam ... simple, zyada extra nahi."

* **A target is one line**: how many **Chapters**, the **Target date**, and **When** (Before month end, Month end, Before quarterly exam,
  Before half-yearly exam, Before annual exam). Just words: not tied to the exam timetable. A subject may have several lines.
* **Who writes**: the subject's own teacher (the class teacher writes only her own subject; `403 NOT_THEIR_SUBJECT`). The school admin
  and the principal may write too.
* **Who reads**: the teacher their own subjects; the **class teacher** every subject of her class (under "My class: Class 8"); the
  school every class. Beside each subject: its teacher and the topics done ("3 of 10 topics done", from the Topics tab).
* **No lock** (2026-12-29, the owner: "approval ki koi zarurat nahi"): a line is added, changed or taken off any time, with nothing asked and no request.

| Where | What |
| --- | --- |
| **CW & Homework > Target** (web `?view=targets`, app CW & HW > **Target**) | a card per subject the teacher teaches: the saved lines, changed or taken off there, **Add target** (Chapters, Target date, When), **Save targets**; for a class teacher, "My class" with the other subjects to read |
| **Teacher Daily Report > Targets** (web) and app Academics > **Teacher targets** | every subject (class, subject, teacher, topics done, its targets); a Class filter on the web |

API (`/api/v1/classroom`):

* `GET /targets?classId&sectionId` (`classwork.view` or `progress.view`): `{ classes, rows: [{ classId, sectionId, classLabel,
  subjectId, subjectName, teacherName, mine, setBy, topicsDone, topicsTotal, lines: [{ id, chapters, by, when }] }] }`; the
  rows teaching progress shows the caller.
* `PUT /targets` `{ classId, sectionId, subjectId, lines: [{ id?, chapters 1-60, by, when }] }` (`classwork.manage`): the whole list,
  up to 24. `404 TARGET_NOT_FOUND`, `409 CHANGE_NEEDS_REQUEST`.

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
come along only from this year's lists; "finished" never does. For a new year: open the section's diary > Chapters > Copy from last year.

## The diary reminder (`diary.reminder`)

* On by default at **4:00 PM** India; the school admin or principal changes it (Teacher Daily Report > Reminder; 12 PM to 9 PM).
* Each teacher gets one bell line with the classes and subjects whose diary of today is not written; it opens the first of them.
* A class with a published timetable: only the subjects it has that day. Without one: every subject with a teacher, not on a Sunday.
* Nobody on a holiday (or a special day without classes), and not a teacher marked absent or on leave, or on their weekly day off.
* The API server asks every 5 minutes (`startReminders` in `server.ts`); once per school per day (`ClassworkReminder.lastRunOn`), nothing
  after 10 PM. **It goes only while the server is running** (a host that sleeps sends it when it wakes, before 10 PM).
* A bell line in the app only: no email, SMS or push.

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
* `GET /parent/children/:id/diary` returns each entry's `chapter` and `progress` per subject.

Models: `Syllabus` (classroom/models/ClassWork.ts), `DiaryEntry.chapterId`, `ClassworkReminder`.

## Decisions (not confirmed by the user)

* Chapters are kept per section and year; copying is by hand from the Chapters window.
* The class teacher gets a bell when another teacher writes their class's diary.
* Writing a diary stays optional; the reminder asks, nothing forces.
* The reminder is on by default for every school.
* Parents are not shown that a chapter is late.

## Not built

Email/SMS/push for the reminder, reminding a teacher a second time, copying many subjects or sections at once.
