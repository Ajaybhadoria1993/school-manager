# Feedback about a child (asked 2026-12-18)

The owner (Hinglish, summarised): in the **teacher's mobile app** a new option **Feedback** (More > Teaching, right after Class tests, and a fourth card on the
home beside CW & HW, Marks and Leave). The teacher sees the children of their class, taps one and writes feedback; as many as they like, each with its **day and
time**. The **parent never sees it**. Only the child's **class teacher** and the **school (admin)** read it. If a subject teacher writes about a child, it goes to
that child's class teacher and the admin, **not** to the class's other teachers.

## Rules

- **Who writes**: a teacher, about the children of the classes they hold a post in or teach a subject in (the same classes as My class). A child of any other class
  is `404 STUDENT_NOT_FOUND`. The school (admin, principal) and parents do not write (`403`).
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

## Not built (ask when wanted)

- A teacher's own Feedback page on the website (the owner asked for the app).
- Filters on the Feedback Inbox (class, teacher, a word): it is one list, newest first.
- "Writing sahi karo" (the owner's line about correcting the writing before it is saved) was read as "write it properly, then submit", not as an automatic
  spelling fixer. Ask if a fixer was meant.
