# Change requests (upload lock)

Built 2026-12-08. The owner asked for it in these words: "upload kro to pucho are u sure ... na hi change hogi na hi delete, uske liye admin
ki permission leni hogi ... admin side ek tab banao Request ka ... same for result".

## The rule

What is given is its giver's to change or take away for **15 minutes**. After that, changing or deleting it needs a **request** that the
school admin accepts (2026-12-29, the owner: "har cheez 15 min tk hi rhe, fir admin s approve lena pdhega"; the details are under "15 minutes" below).

- **Under the rule:**
  - documents: student, teacher and staff papers, front and back sides
  - class work (CW, with its chapter) and homework (HW): their words, each on its own, and each photo
  - a child's exam marks and class test marks
  - the chapters (syllabus) of an exam paper, words and photos together
- **Not under it:**
  - profile photos
  - **resumes** (a teacher's, and of a person who came) and a subject's **targets** (2026-12-29, the owner: "resume ke liye koi rule mat rakho ... targets bhi hatao, approval ki
    zarurat nahi"): whoever may write them changes or removes them any time; no "Are you sure?", no 15 minutes, no request
  - the out-of of a marks sheet: the teacher changes it only while every mark on the sheet is in their own 15 minutes; then only the admin does (no request)
- **Asked first:** before anything is uploaded or saved, an **"Are you sure?"** window says that it can be changed for 15 minutes and then not without the
  school admin's permission. On mobile this is an `Alert`.
- **Who decides:** the **school admin** is never locked and never asked. The **principal** is the same only when the admin turns on
  *Permissions > "Principal can accept or decline requests"* (`RequestSetting.principalMayDecide`, stored on the root school).
  The session carries this as `decidesRequests`.
- **One request, one change:** an accepted request allows **one** change and is then marked `used`. Changing it again needs a new request.
- **Marks: the request carries the new marks** (2027-01-01, the owner; `services/newMarks.ts`), for exam and class test marks. The teacher writes the new number, grade, lines or Absent with the
  reason; the admin sees **40 / 50 → 45 / 50**, and **Accept writes it at once** and marks the request `used`, so nothing is left for the teacher to change.
  - Checked when it is sent by the rules of saving (`MarksService.prepare`, `WorkService.prepareMarks`): the same marks are `409 SAME_MARKS`, empty boxes `400 NEW_MARKS_MISSING`, another teacher's subject 403.
  - Checked again on Accept: marks (or the out-of) changed meanwhile are `409 MARKS_MOVED_ON`, and the request waits on, to be declined. A line filled meanwhile (the oral) stays and is no reason to refuse.
  - The record says the teacher as who changed it, and who accepted it (`markLog.acceptedBy`).
  - A result already sent to the parents **stays with them** with the new marks when the one who accepts may send results (they have seen the number); otherwise it is taken back as before.
  - An app from before 2027-01-01 sends no `newMarks`: its request allows one change, as for everything else.
- **Front and back:** every paper has an optional **back side**. Its row shows once the front side is given. Files are stored with
  `side: "front" | "back"`, and `?side=back` is added on the file routes. Old files have no side and count as front.

## 15 minutes to put it right

The owner: "uplado hone k baad 15 min tk wo chaeng kr paye ya remove kr paye fir lock ho jaye ... parent baar baar uplaod nhi kr skte".

- **A paper** (a student's, a teacher's or a staff member's, front or back) is changed or removed by **the person who gave it**, on their own, for
  **15 minutes** after it was first given (`CHANGE_GRACE_MINUTES`, the record's `createdAt`: giving it again does not move it; removing it and giving
  it anew does). Anyone else, or after the 15 minutes, needs an accepted request (`CHANGE_NEEDS_REQUEST`); the admin never does.
- Whoever gives a student's papers (`students.add` or `students.edit`) also removes them under the same lock (before: `students.edit` only).
- **A parent** gives only a paper the school does not have (a given one is `409 DOCUMENT_GIVEN`, "ask the school"). Their own is theirs to give again
  or take off (`DELETE /parent/children/:id/documents/:key`) for 15 minutes; then locked, until the school removes it. A desk member who did not
  give the parent's paper needs a request to change it.
- Each file says `changeableUntil` to the person who may still change it. "Are you sure?" says it before the upload, on the website, the staff app
  and the parent app: check it; 15 minutes to change or remove it; then only with the admin's permission (the parent: only the school). The row
  shows "Change till 4:15 pm"; the staff app and the parent app have Remove.
- **Everything else given** (2026-12-29) has the same 15 minutes, for the one who gave it: `changeableUntil` in `requests/constants.ts`. Changes inside them are
  not limited and do not move the time. Filling what is empty (the homework later in the day, a child with no mark yet, one more photo) is giving, not
  changing: it is free and starts its own 15 minutes. What was given before this rule and does not say by whom is locked.
- **Exam marks: until Publish** (2027-01-01, the owner). Once the class is published in the exam there are no 15 minutes: a change takes a request at once, until the class is taken back (docs/exams.md). If the child's result is already sent to the parents the request says so, and the accepted marks go to the parents at once (above).
- Clearing something inside the 15 minutes and giving it again starts them again (as with papers); the marks' record keeps both lines.

## The record of a child's marks (2026-12-29)

The owner: "record rahe ki kitni baar change kiya hai aur kab kab, date with time". `markLog` on `ExamMarkSheet` and `ClassTest` (`exams/models/markLog.ts`) keeps the
first entry and every change: from, to, when, who. Sent as each child's `history`. The count is the lines after the first entry; the same marks saved again
add none; a new out-of adds a line to every child it changes. The newest 1000 lines of a sheet are kept. Screens: **Changed 2 times** under the child's name
opens the list, for the teacher and the school (web: the marks windows and the class test's page; app: the two marks screens). Marks changed before this have no lines.

## API (`/api/v1/requests`)

| Route | Who | What |
|---|---|---|
| `POST /` `{kind, targetId, part, reason, newMarks?}` | anyone who works there | ask. 409 `NO_REQUEST_NEEDED` for a decider, and for a resume or targets; `REQUEST_ALREADY_OPEN` for a second open one |
| `GET /mine` | askers | own requests, newest first. A page works out each thing's lock from this |
| `GET /?status=pending\|all` | deciders | `{items, pending}`, newest first |
| `POST /:id/decide` `{approve, note?}` | deciders | accept or decline. The asker gets a notification, which opens the page the request was about |
| `GET/PUT /settings` | read: all; write: school admin | `principalMayDecide` |

`kind` and `part` together say what the request is about:

| kind | targetId | part |
|---|---|---|
| `student_document` | student id | document key, or `key:back` |
| `person_document` | teacher record (lowest) or staff record | document key, or `key:back` |
| `diary_photo` | diary file id | `photo` |
| `diary_entry` | diary entry id | `taught` (with its chapter) or `homework` |
| `marks` | paper id | student id |
| `test_marks` | class test id | student id |
| `exam_chapters` | exam chapters id (`chapters.id` of My papers) | `chapters` |

`person_resume`, `inquiry_resume` and `subject_target` are only in the requests sent before 2026-12-29; none is taken any more.

Every locked change goes through `ChangeRequestService.unlock` (or `unlockAll` for several things at once). It returns at once for a
decider. For anyone else it uses up an accepted request, or refuses with **409 `CHANGE_NEEDS_REQUEST`**. The server writes the title
and detail the admin reads (`services/describe.ts`), for example "Student's Aadhaar card of Asha Verma · Student · Class 5 · Adm. no. A1".

## Screens

- **Web:**
  - A **Requests** page (`/requests`, menu People > Requests, shown to deciders only) with Waiting and All tabs, and Accept / Decline.
  - A locked thing shows **Request** in place of Upload again or Remove. Request opens "Send request to admin" with a reason box.
    While the request waits, the thing shows **Request sent**.
  - Hook: `useChangeLock(needed)`. It makes one read of `/requests/mine`, and only when something given is on the page.
- **Mobile:**
  - More > People > **Requests** (deciders), using `features/requests`.
  - On a locked thing, "Request to change" appears in place of a new photo. This covers documents, CW/HW words and photos, the
    per-child marks lock (exams and class tests) and the exam syllabus.
- The page's list of what comes names CW/HW once, as **CW/HW photos** (the owner); a request about the words comes there too, marked CW/HW.

## Known limits

- HW (its words and photos) changes only until the next school day (`HOMEWORK_CLOSED`, docs/teaching-progress.md), even after a request is accepted; no request
  can be sent for it then. CW changes any day.
- Anyone who works in the school can send a request for a thing that is not theirs to write; accepted, it still opens nothing (the save answers 403).
- The school's Result page (`/school/results`) does not show the marks' record; the admin sees it in the class's marks window.
- Not browser-checked or phone-checked yet. The APK has not been built (the owner asked to wait).

## Exam chapters (2026-12-29)

Kind `exam_chapters` again: the chapters of one class in a paper show at once when they are written, are their writer's to change for 15 minutes, and then take an
accepted request (one save). Adding or taking off a photo is a change too. Rows of 2026-12-09 and 10 name the paper and the class instead of the chapters: they
are only read, and open nothing. docs/exams.md > Round 11.
