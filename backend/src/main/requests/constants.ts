import { ApiError } from "../../utils/ApiError";

/**
 * What can be locked once it is given (2026-12-08, the owner): a file, once uploaded, is neither replaced nor deleted, and a child's marks, once
 * entered, are not changed, unless the school admin (or the principal, when the admin allows it) accepts a request for that one change.
 *
 * - `student_document`: a student's document side (target = the student, part = the document key, or "key:back").
 * - `person_document`: a teacher's or a staff member's joining document side (target = their teacher or staff record, part as above).
 * - `diary_photo`: one CW/HW photo (target = the photo, part "photo").
 * - `diary_entry`: the words of a subject's day (target = the diary entry, part "taught", with its chapter, or "homework").
 * - `marks`: one child's marks in one exam paper (target = the paper, part = the student).
 * - `test_marks`: one child's marks in one class test (target = the test, part = the student).
 * - `exam_chapters`: the chapters of one class in an exam paper (target = its ExamChapters, part "chapters"). Rows of 2026-12-09 and 10 name the paper and
 *   the class instead; they are only read.
 *
 * `person_resume`, `inquiry_resume` and `subject_target` are only for the requests sent before 2026-12-29: a resume and a subject's targets are not
 * locked any more (the owner), so no new request names them.
 */
export const CHANGE_KINDS = ["student_document", "person_document", "person_resume", "inquiry_resume", "diary_photo", "diary_entry", "marks", "test_marks", "subject_target", "exam_chapters"] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];

/** pending → approved (one change allowed) → used; or pending → declined. */
export const REQUEST_STATUSES = ["pending", "approved", "declined", "used"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const MAX_REASON = 300;
export const MAX_NOTE = 300;

/** Thrown by an upload, a delete or a marks save that would change what is locked, with no accepted request. */
export const CHANGE_NEEDS_REQUEST = (what: string) =>
  ApiError.conflict(`${what} cannot be changed or deleted now. Send a request to the school admin; once it is accepted you can change it once.`, "CHANGE_NEEDS_REQUEST");

/**
 * A few minutes to put a slip right (2026-12-30, the owner: "uplado hone k baad 15 min tk wo chaeng kr paye ya remove kr paye fir lock ho jaye"): the
 * person who gave a document changes or removes it on their own for this long after it was first given (the record's `createdAt`, which an
 * upload again does not move); then it is locked, and a change needs an accepted request (the parent: the school changes it). Since 2026-12-29 it is
 * so for everything given (the owner: "har cheez 15 min tk hi rhe"): CW/HW words and photos, exam and class test marks, the exam syllabus.
 */
export const CHANGE_GRACE_MINUTES = 15;
const GRACE_MS = CHANGE_GRACE_MINUTES * 60_000;

/** Until when `userId` may still change this given file on their own, or null (someone else gave it, or the minutes are over). */
export function changeableUntil(given: { createdAt?: Date | null; uploadedBy?: { toString(): string } | null } | null | undefined, userId: string | null | undefined): Date | null {
  if (!given?.createdAt || !given.uploadedBy || !userId || given.uploadedBy.toString() !== userId) return null;
  const until = new Date(given.createdAt.getTime() + GRACE_MS);
  return until > new Date() ? until : null;
}
