# Feedback about a child (asked 2026-12-18)

The owner (Hinglish, summarised): in the **teacher's mobile app** a new option **Feedback** (More > Teaching, right after Class tests, and a fourth card on the
home beside CW & HW, Marks and Leave). The teacher sees the children of their class, taps one and writes feedback; as many as they like, each with its **day and
time**. The **parent never sees it**. Only the child's **class teacher** and the **school (admin)** read it. If a subject teacher writes about a child, it goes to
that child's class teacher and the admin, **not** to the class's other teachers.

## Rules

- **Who writes**: a teacher, about the children of the classes they hold a post in or teach a subject in (the same classes as My class). A child of any other class
  is `404 STUDENT_NOT_FOUND`. Parents and staff do not write (`403`).
- **The school writes too** (2026-12-30, the owner: "admin bhi feedback de paye ... uss class k teacher ko uss bacche ka feedback mille"): the school admin and
  the principal, about any active child with a class this year (else `404`), by the same `POST /classroom/feedback` (`FeedbackService.addAsSchool`). The note is
  kept with the child's class (author `teacherId: null`, `role`); the child's **class teacher** reads it (as they read every note of their class) and hears it on
  the bell, with the school; a subject teacher does not. The answer adds `classTeachers` (their names): Save says "Sent to Asha Verma (class teacher)", or that the
  class has no class teacher yet, so only the school sees it. Every note's `author` carries `role` ("School admin", "Principal", null for a teacher), shown as
  "Katil (School admin)".
- **Who reads** (`GET /classroom/feedback?studentId=`): the school every note; the child's class teacher (or Mother teacher) every teacher's note about the children
  of their class; any other teacher only the notes they wrote themselves (`canSeeAll: false`). A parent: `403`.
- A note is trimmed, 1 to 1000 letters, never changed or taken away. Newest first, at most 200 a read.
- **The bell** (`student.feedback`): the class teacher and the school are told "Dev Patel wrote feedback about Asha Verma" with the note as its body. The writer is not
  told, nor any other teacher. A class teacher's own note tells the school only.
- Model `StudentFeedback` (`classroom/models/StudentFeedback.ts`): `tenantScope`, `academicYearId`, class and section of the child when it was written, the author
  (user, teacher, name). Service `classroom/services/feedback.service.ts`; routes `POST` and `GET /api/v1/classroom/feedback`.

## Where it shows

- **App (teacher)**: `features/feedback`: the class's children (a class picker when the teacher has several), one child's page with a box, Save feedback and the notes
  ("All feedback" for the class teacher, "Your feedback" for the others, each with the writer, `18 Dec, 4:06 pm`).
- **Website (school admin, principal)**: a **Feedback** card on the student's page (`components/students/detail/StudentFeedbackCard.tsx`), read only, and
  the **Feedback Inbox** (People > Feedback Inbox, `/feedback-inbox`, `pages/feedback/FeedbackInbox.tsx`): every note of the school, newest first, with the child (their
  page opens), the class, who wrote it, day and time, and Show older for the pages before.
- **App (school admin, principal)**: More > People > **Feedback Inbox** (`features/feedback/ui/FeedbackInboxScreen.tsx`), the same list.
- API: `GET /classroom/feedback/all?before=&limit=` (school admin and principal only; `before` is the time of the last note read, `limit` 1 to 100, 30 by default;
  answer `{ items: [{ id, text, createdAt, author, student, classLabel }], more }`).

- **Write feedback (school)**: website Feedback Inbox (header button: find the child by name or admission number, write, Save) and the Feedback card on a student's
  page (for an active child with a class); app More > People > Feedback Inbox > Write feedback (find the child, then their feedback page with the box and every note).

## Replies, "Also send to", Inbox filters (2026-12-30, the owner: "yeh suggestions saare kro")

- **Replies**: `POST /classroom/feedback/:id/replies { text }` (1 to 1000 letters, up to 50 a note, `TOO_MANY_REPLIES`). Whoever may read the note answers it:
  the school, the child's class teacher, its writer, the teachers it was sent to; anyone else `404 FEEDBACK_NOT_FOUND` (404 before 400). The others on it hear
  "Asha Verma replied about Aadhya Sharma" on the bell (kind `student.feedback`). Every note carries `replies` (oldest first, with `author` and `mine`), on the
  child's page, in the Inbox and in the teacher's app; Reply sits under each note (a staff member given the Inbox only reads).
- **Also send to**: `GET /classroom/feedback/teachers?studentId=` (admin, principal) gives the child's class teacher and the teachers who teach the class a
  subject (from the subject list and the timetable). The school's note may send `alsoTeachers` (their ids; any other id is `400 FEEDBACK_TEACHER_NOT_IN_CLASS`):
  kept as `sharedWith` (names), they read the note and its replies and hear it on the bell. Write feedback shows "Goes to Asha Verma (class teacher)" and the
  choice; Save says everyone it went to.
- **Choosing the child** (2026-12-30, the owner: no blank screen): Write feedback lists the active children at once. The app has the class chips on top
  (All classes first) and the search under them; the website a Class dropdown above the search (the first 50, then "choose a class or search"). The
  search looks in the class chosen, or in all.
- **Inbox filters**: `GET /classroom/feedback/all?classId=&by=school|<teacherId>`. Website: Class and Written by dropdowns; app: class chips and Written by.

## Not built (ask when wanted)

- A teacher's own Feedback page on the website (the owner asked for the app).
- "Writing sahi karo" (the owner's line about correcting the writing before it is saved) was read as "write it properly, then submit", not as an automatic
  spelling fixer. Ask if a fixer was meant.
