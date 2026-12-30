# Admission inquiries (2026-12-06)

A parent comes, calls or writes to ask about admission. The **receptionist** writes down what matters (the family, the child, the class they ask
for, where they heard of the school) so the school can ring back; the **school admin and the principal** see every inquiry. When the child is
admitted, the inquiry points at the student.
(The user: "parent inquiry ke liye aate hain to important data save kar sake jisse baad mein connect kar paye; admin side bhi all inquiry; main
kaam receptionist ka hai".)

**The admin writes too (2026-12-26, the owner: "admin side inquiries m add inquiry button nhi h ... yaha bhi rkho").** Till then (2026-12-06) the school admin and
the principal only read (`403 INQUIRIES_READ_ONLY`); now they have Add inquiry, Edit, Add a follow-up and Admit like the desk (the receptionist, or any kind the
school ticks `inquiries.manage` for), on the website and the phone. The mobile app has an **Inquiries** page (More > People, read
only): tabs Open, Today, Late, Admitted, Closed; figures Open / Visited / Admitted / Not interested; each row opens to its details and every talk.

## What an inquiry keeps (`Inquiry`, `backend/src/main/inquiries/`)

- `number` `INQ-0001`, running per school (the highest so far + 1; two written at once cannot share it: a unique index and a retry).
- The family: parent's name, **mobile** (10 digits, +91 and 0 are taken off), email (lower case).
- **The children** (`children[]`, 1 to 5, 2026-12-29, the owner: "1 s jda bacche h unh ki deatils bhi"): each one's name, date of birth, boy or
  girl, the **class wanted** (`classId` when the school has it, `className` always; a name typed when there is no such class), the present school,
  and once admitted `admittedStudentId` and `admittedAt`. The family is talked to once for all of them, so the **session** asked for (plain text,
  "2027-2028"), the status, the next follow-up and the talks are the inquiry's. An inquiry kept before then (one child, its boxes on the inquiry)
  is given its list of one when the server starts (`inquiriesWithChildren`, safe to run again).
- `source`: walk-in, phone call, website, referral, social media, newspaper / hoarding, other. A note.
- `status`: **New**, **Follow-up**, **Visited**, **Admitted**, **Not interested**. New, Follow-up and Visited are *open*.
- `nextFollowUp`: the day to ring them again (not before today when set; an old day on an inquiry that is late is not sent again by an edit).
- `followUps[]`: every talk with the family, in order: when, who, what was said, the status after it. Up to 200. Never edited or removed.
- An inquiry is **never deleted**: a family that does not come is Not interested.
- Year-free on purpose (`YEAR_FREE_MODELS`): an inquiry is about a future admission and goes on from one session to the next.

## Rules

- Saving sends nothing. A **WhatsApp button** thanks the family, with the inquiry's number (a teacher, staff member or other person too, in words of their own), after asking (2026-12-27; `docs/whatsapp.md`).
- The same child (same mobile and name, any case) cannot have two **open** inquiries: `409 INQUIRY_EXISTS` names the child and the first inquiry.
  Once it is closed (Admitted or Not interested) the family may inquire again. Two children of one inquiry may not share a name.
- A change sends the whole `children` list: a child kept sends its `id`, a child without one is new, one left out is taken off. An **admitted child
  stays** (`409 INQUIRY_CHILD_ADMITTED`); an id that is not on the inquiry is `400 INQUIRY_CHILD_NOT_FOUND`.
- A follow-up on a **New** inquiry makes it **Follow-up** unless the person chose another status. Closing it (Admitted, Not interested)
  clears the next follow-up day.
- `POST /:id/admitted { studentId, childId? }` points **that child** at a student of the same school (`STUDENT_NOT_FOUND` otherwise) and writes
  "Aarav admitted to the school" in the talks ("Admitted to the school" for a one-child inquiry). `childId` may be left out while only one child is
  still waiting (`400 INQUIRY_CHILD_REQUIRED` otherwise). A child already admitted, or every child, is `409 INQUIRY_CHILD_ADMITTED`; a student who is
  already another child of the inquiry is `409 INQUIRY_STUDENT_TAKEN`. Once **every** child is admitted the inquiry is closed as Admitted; until then
  its status stays. Add student does this by itself after an admission started from an inquiry's Admit (each child has their own Admit, on the
  website and the phone). The inquiry's page then carries `family`: the parents' numbers, relations and the address of the first admitted
  child, and the next child's admission starts with them (the numbers are looked up as if typed).
- **A brother or sister already studying here** (2026-12-30, the owner): on a new inquiry, once the whole number is typed, the website and the
  phone ask `POST /inquiries/family { mobile }` once and say under the number "Already studying here: Riya Sharma (Class 5 A)": the children of
  this school's parent with that number who study now (one who left is not named; another school's parents are never read). Only a help: it
  saves nothing, and a failure says nothing.
- The WhatsApp thank-you names every child and their classes in the same order ("Aarav, Anaya" / "Class 3, Nursery").
- An app from before 2026-12-29 that sends `childName`, `childDob`, ... on the inquiry itself is read as a list of one child.
- 404 before 400 for every route with an id and a body (`inquiryExists`).

## API (`/api/v1/inquiries`)

| Call | Permission | What |
|---|---|---|
| `GET /` `?status=open\|new\|...&due=today\|overdue\|upcoming&search=&page=&limit=` | `inquiries.view` | The list (newest first; with `due`, by follow-up day), `total`, `hasMore`, and `counts` for the tabs (all, open, dueToday, overdue, byStatus) in the same answer. Search: parent, child, mobile or number. |
| `GET /:id` | `inquiries.view` | One inquiry with its talks, newest first. |
| `POST /` | `inquiries.manage`, never the admin | Write an inquiry. |
| `PUT /:id` | `inquiries.manage` | Change it: only what is sent; `null` or `""` takes a box away. |
| `POST /:id/follow-ups` | `inquiries.manage` | `{ note, status?, nextFollowUp? }`: a talk with the family. |
| `POST /:id/admitted` | `inquiries.manage` | `{ studentId, childId? }`: one child admitted. |
| `POST /family` | `inquiries.manage` | `{ mobile }`: `{ children: [{ name, className }] }`, the children of that number studying here now. |

`inquiries.manage` includes `inquiries.view` (`IMPLIES`) but the admin and the principal cannot use it. `GET /academics/structure` (the classes to choose from) is also open to `inquiries.manage`.
The school admin and the principal read everything (`FULL_ACCESS_ROLES`) and write nothing here.

## The Receptionist starts with the desk (`DEFAULT_PERMISSIONS.receptionist`)

Until the school saves a list of its own in **Permissions**, a Receptionist can: see and **add students** and **teachers**, see the staff, **see
students', teachers' and staff attendance**, see the **fee structure** and **students' fees** and take payments (`fees.collect`), see the
**transport** pages (vehicles, drivers, routes), see the **certificates and ID cards** (`documents.view`), the **calendar**, and
the **inquiries** (see and write). She cannot change a student, a teacher or the fees, nor make anyone inactive: the admin ticks more (or
unticks) on the Permissions page, and a school that has already saved a list for Receptionist keeps it. The mobile app's menu follows the same list.

## Whose papers have come (2026-12-06, mobile app: More > Office > Document status)

`GET /api/v1/documents/status/students|teachers|staff` `?show=all|missing|complete&search=&classId=&page=&limit=` (`DocumentStatusService`): for each active
student of the running year what the school's document list asks of them (`StudentFileService.asked`: a TC and marksheet from Class 1, a caste
certificate for SC / ST / OBC, switched-off papers not asked), for each active teacher the 17 joining papers, for each staff member the teacher's
list (if they also teach) or the staff list. Answer: `items` (name, sub, received, asked, missing[]), `total`, `hasMore`, `counts` (all, complete,
missing). Each list needs the permission to see that kind of person (`students.view`, `teachers.view`, `staff.view`): the receptionist has all three.
Nothing is compulsory; this only says what is still to come. The mobile page has tabs To come / Complete, chips Students / Teachers / Staff (only
the ones the person may see), and a Documents button on a teacher's or staff member's row to upload.

## Mobile: Add student and Add teacher (2026-12-06, More > People)

The owner chose the **full form** (not a short one). `features/students/admit` is the website's Add student in steps: Personal (child, category, address), Academic
(class, section, roll number, new or old student, previous school), Parents (up to 4; a mobile number the school already has is looked up and the parent kept
as they are), then More details and the steps the school added. What each step asks comes from `GET /students/settings` (needed / optional / not asked,
the school's own fields, the steps and where each detail sits); the checks use the server's words and the server's refusals are shown under their boxes. A full
section asks "Add a seat and admit?" (`raiseSeatsTo`), a student who looks the same asks "Admit anyway?" (`confirmNotDuplicate`). `features/teachers/add` is
Add teacher: Personal (with Give login access: the email gets the invitation), Job details (only when the school asks any), Teaching (subjects, most periods,
days off). Menu: People > Add student (`students.add`), Add teacher (`teachers.add`). The app's fallback list for a Receptionist (`core/utils/permissions.ts`) is the
same as the server's default.

## Website (`FrontEnd-React`)

- Menu: **People > Inquiries** (`/inquiries`, `inquiries.view`).
- `/inquiries`: tabs **Open, Ring today, Late, Admitted, Not interested, All** with their numbers, a search, **New inquiry** (a window), the list.
  One request brings the list and the numbers; the search asks once the typing has stopped. A follow-up day that has passed is red.
- `/inquiries/:id`: the family and the child on the left; **Add a follow-up** (what was said, the status now, the next day to ring) and the talks on
  the right; **Edit**; **Admit** (for someone who may also add students, on an open inquiry): opens Add student with the child's names, birthday,
  gender, class, present school and the parent's name, mobile and email already in it (the parent is the Father until changed), and closes
  the inquiry as Admitted once the student is made.

## The desk on the phone as on the website (2026-12-12)

- **Inquiries**: Call, **Add follow-up** (what was said, the status, the next day to ring), **Change**, **Admit** (Add student opens with what the family said and the
  inquiry is closed once the child is admitted); a teacher, staff member or other: Change, Open resume, Add resume. The school admin and the principal too (since 2026-12-26).
- **Any days**: `GET /inquiries` and `/inquiries/people` take `from` and `to` (the days they came; both or neither). The list starts with All, on both sides.
- `POST /inquiries/people/:id/resume/share` (inquiries.view): a link that opens the resume, for one day.
- **Home**: any day, not only today (`GET /dashboard/reception?date=`), on both sides.
- **Leave & arrangements**: **Put in teachers** gives a free teacher to each period of an away teacher and to the class's attendance. The page used to fail for a
  receptionist without `staffleaves.view`, because the leave list was asked for too; it is now asked only of who may see it.

## Not built

- Mobile Add student and Add teacher have no photo / resume picker, no sibling prefill, no "add your own field" and no other boards or branches (website only).
- On the phone the school timings, class timetables and special days are only looked at (website only).
- The website has no "Document status" page (mobile only).
- No bell or dashboard card for "ring today" yet (the Ring today tab has it).
- No import of inquiries from the school's website form or a spreadsheet.

## The reception's desk, added 2026-12-07

On top of the 2026-12-06 list she now also has `staff.add` (Add staff on the website; the **mobile number is needed** for every new staff member),
`letters.view` + `letters.manage` (joining and experience letters), and `timetable.edit` (the school timings, class timetables, a teacher's week, the exams of
a class; it also brings **Leave & arrangements**, because that page is under the same permission).

- **Papers.** A first paper of a student is part of adding the student (`students.add`); changing or removing one still takes `students.edit`
  (same rule as teachers' papers with `teachers.add` / `teachers.edit`). On the phone: the **Document status** rows and the student's page have a
  **Documents** button (camera or photo; a PDF goes on the website).
- **Letters on the phone.** More > Office > Letters: open a person, **Make joining letter** (a person who works here) or **Make experience letter** (one
  who left); the template is filled like on the website, the text can be changed, one request makes it (`features/office/letterModel.ts`).
- **Teacher timetable** (website: Timetable > Teacher timetable, `/school/teacher-timetable`; phone: More > Academics > Teacher timetable): type a
  teacher's name, choose them, and every class they teach and the hours are shown day by day.
- **Exam timetable** (website: Timetable > Exam timetable, `/school/exam-timetable`; phone: More > Academics > Exam timetable): choose a class, and
  its exams are shown paper by paper with the day and the time. On the website (2026-12-07, owner: "proper time table ka view rakho, pehli class selected
  ho, abhi blank aata hai") the page opens on the first class at once, and each exam is the school's date sheet (`DateSheet`: No., Day, Date, Subject,
  Marks, the one time and "Come by" on top, the instructions under it; an exam with no papers yet says "Timetable not made yet"). Looking only: no exam is made or changed and no marks are shown (the Exam page of
  the school's admin, `exams.manage`, does that). It reads `GET /exams/class`, which `timetable.edit` already allows, so no permission changed.
- Timings on the phone are read only (the website changes them).

## The receptionist's home page (2026-12-07)

Owner: "reception ke dashboard me batao kaun se bachche aaye, teacher staff sab ka dikhe, aur reception ki jo important cheezein hain wo dikhao".
A receptionist whose role does not have `dashboard.view` now opens the **front desk's home** (`ReceptionHome`) instead of the plain staff home.
It covers **today only**, read in one request: `GET /api/v1/dashboard/reception?date=` (today when none). Each part is the same as its own page
and is `null` for a person who may not open that page (`RECEPTION_KEYS` in `dashboard/constants.ts`). The route lets in anyone who has one of
`attendance.view`, `attendance.teachers`, `attendance.staff` or `inquiries.view`.

| Part | Permission | What she sees |
|---|---|---|
| Students present | `attendance.view` | Present + late out of the children marked; the number absent; the classes **not marked yet**; **Absent children** with the reason and the primary parent's name, relation and mobile (a `tel:` link), first 100 |
| Teachers in / Staff in | `attendance.teachers` / `attendance.staff` | In out of everyone working today; **Teachers & staff today**: everyone, missing first (Not in yet, Absent, On leave, Late with the time and the minutes late, In with the time), a filter by status and a Teachers / Staff tab |
| Fees today | `fees.collect` | Fees taken today and the number of receipts, the same sum as the Day book |
| New inquiries + **Calls to make** | `inquiries.view` | Families who asked today; open inquiries whose follow-up day is today or has passed (missed first, marked "Missed"), each with the mobile and a link to the inquiry |
| Coming up | `calendar.view` | The same list as on the admin dashboard |

Her own attendance card stays on top. It is live: the request shares the `Dashboard` tag, so a save of attendance, inquiries or fees anywhere reads
it again. "Not in yet" = a working day with no mark yet (or a teacher with no login); after school ends the day it reads Absent, as on the sheets.
Tests: `dashboard/__tests__/receptionDashboard.test.ts`, `components/dashboard/__tests__/ReceptionHome.test.tsx`.

## Teachers, staff and others who came (2026-12-08)

The owner: "teacher jitne aate h unka data, resume ... same for others; simple student teacher staff or others". The Inquiries page
(web and app) has four tabs: **Student** (the families above, every status), **Teacher**, **Staff** and **Others**. The status tabs (Open,
Ring today, Late, Admitted, Not interested, All) are gone; the status and the follow-up day stay on each family's row.

- `PersonInquiry` (year-free, never deleted): `kind` teacher / staff / other, `name` and `mobile` (needed), `email`, `wants` (the subject,
  the work, or what they came for), `notes`, and `resume` (name, size, when). The file itself is `InquiryResume` (one per person), so a
  list never reads it. A PDF up to 10 MB (compressed to within 2 MB) or a Word file up to 2 MB, checked by its bytes (`profile/services/resume.service.ts` `documentType`).
- API: `GET /inquiries/people?kind=&search=&page=`, `POST /inquiries/people`, `PUT /inquiries/people/:id`,
  `PUT|DELETE /inquiries/people/:id/resume`, `GET /inquiries/people/:id/resume/file`. Same permissions as the families:
  `inquiries.view` reads, `inquiries.manage` writes; the school admin and the principal do both (the 403 `INQUIRIES_READ_ONLY` was taken away on 2026-12-26).
- Both lists carry the number of each kind (`counts.kinds` on `GET /inquiries`, `counts` on `/people`), so every tab shows its number
  with one request.
- The app adds a person (name, mobile, what for, email, note, and a resume from the phone's files, optional: `@react-native-documents/picker`,
  `core/device/resume.ts`) from the tab's Add inquiry. Downloading a resume is on the website.
