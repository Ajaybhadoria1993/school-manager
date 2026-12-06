# Admission inquiries (2026-12-06)

A parent comes, calls or writes to ask about admission. The **receptionist** writes down what matters (the family, the child, the class they ask
for, where they heard of the school) so the school can ring back; the **school admin and the principal** see every inquiry. When the child is
admitted, the inquiry points at the student.
(The user: "parent inquiry ke liye aate hain to important data save kar sake jisse baad mein connect kar paye; admin side bhi all inquiry; main
kaam receptionist ka hai".)

**The admin only reads (2026-12-06, the owner: "admin kabhi nahi banayega, web par bhi sirf dekhna").** The school admin and the principal see every inquiry and its
talks; they never write, change, follow up or admit one: those routes answer `403 INQUIRIES_READ_ONLY` for them, and the website hides New inquiry, Edit, Add a follow-up
and Admit. The desk (the receptionist, or any kind the school ticks `inquiries.manage` for) writes. The mobile app has an **Inquiries** page (More > People, read
only): tabs Open, Today, Late, Admitted, Closed; figures Open / Visited / Admitted / Not interested; each row opens to its details and every talk.

## What an inquiry keeps (`Inquiry`, `backend/src/main/inquiries/`)

- `number` `INQ-0001`, running per school (the highest so far + 1; two written at once cannot share it: a unique index and a retry).
- The family: parent's name, **mobile** (10 digits, +91 and 0 are taken off), email (lower case).
- The child: name, date of birth, boy or girl, the **class wanted** (`classId` when the school has it, `className` always; a name typed when there is
  no such class), the **session** asked for (plain text, "2027-2028"), the present school.
- `source`: walk-in, phone call, website, referral, social media, newspaper / hoarding, other. A note.
- `status`: **New**, **Follow-up**, **Visited**, **Admitted**, **Not interested**. New, Follow-up and Visited are *open*.
- `nextFollowUp`: the day to ring them again (not before today when set; an old day on an inquiry that is late is not sent again by an edit).
- `followUps[]`: every talk with the family, in order: when, who, what was said, the status after it. Up to 200. Never edited or removed.
- `admittedStudentId` once the child is admitted. An inquiry is **never deleted**: a family that does not come is Not interested.
- Year-free on purpose (`YEAR_FREE_MODELS`): an inquiry is about a future admission and goes on from one session to the next.

## Rules

- The same child (same mobile and name, any case) cannot have two **open** inquiries: `409 INQUIRY_EXISTS` names the first. Once it is closed
  (Admitted or Not interested) the family may inquire again.
- A follow-up on a **New** inquiry makes it **Follow-up** unless the person chose another status. Closing it (Admitted, Not interested)
  clears the next follow-up day.
- `POST /:id/admitted { studentId }` points the inquiry at a student of the same school (`STUDENT_NOT_FOUND` otherwise), closes it as Admitted and
  writes "Admitted to the school" in its talks. Add student does this by itself after an admission that was started from an inquiry.
- 404 before 400 for every route with an id and a body (`inquiryExists`).

## API (`/api/v1/inquiries`)

| Call | Permission | What |
|---|---|---|
| `GET /` `?status=open\|new\|...&due=today\|overdue\|upcoming&search=&page=&limit=` | `inquiries.view` | The list (newest first; with `due`, by follow-up day), `total`, `hasMore`, and `counts` for the tabs (all, open, dueToday, overdue, byStatus) in the same answer. Search: parent, child, mobile or number. |
| `GET /:id` | `inquiries.view` | One inquiry with its talks, newest first. |
| `POST /` | `inquiries.manage`, never the admin | Write an inquiry. |
| `PUT /:id` | `inquiries.manage` | Change it: only what is sent; `null` or `""` takes a box away. |
| `POST /:id/follow-ups` | `inquiries.manage` | `{ note, status?, nextFollowUp? }`: a talk with the family. |
| `POST /:id/admitted` | `inquiries.manage` | `{ studentId }`. |

`inquiries.manage` includes `inquiries.view` (`IMPLIES`) but the admin and the principal cannot use it. `GET /academics/structure` (the classes to choose from) is also open to `inquiries.manage`.
The school admin and the principal read everything (`FULL_ACCESS_ROLES`) and write nothing here.

## The Receptionist starts with the desk (`DEFAULT_PERMISSIONS.receptionist`)

Until the school saves a list of its own in **Permissions**, a Receptionist can: see and **add students** and **teachers**, see the staff, **see
students', teachers' and staff attendance**, see the **fee structure** and **students' fees** and take payments (`fees.collect`), see the
**transport** pages (vehicles, drivers, routes, live tracking), see the **certificates and ID cards** (`documents.view`), the **calendar**, and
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

## Not built

- The mobile Inquiries page only reads: the reception writes inquiries on the website.
- Mobile Add student and Add teacher have no photo / resume picker, no sibling or inquiry prefill, no "add your own field" and no other boards or branches (website only).
- The website has no "Document status" page (mobile only).
- No bell or dashboard card for "ring today" yet (the Ring today tab has it).
- No import of inquiries from the school's website form or a spreadsheet.
