import { ApiError } from "../../utils/ApiError";

/**
 * What can be locked once it is given (2026-12-08, the owner): a file, once uploaded, is neither replaced nor deleted, and a child's marks, once
 * entered, are not changed, unless the school admin (or the principal, when the admin allows it) accepts a request for that one change.
 *
 * - `student_document`: a student's document side (target = the student, part = the document key, or "key:back").
 * - `person_document`: a teacher's or a staff member's joining document side (target = their teacher or staff record, part as above).
 * - `person_resume`: a teacher's resume (target = the teacher record, part "resume").
 * - `inquiry_resume`: the resume of a person who came to the desk (target = the inquiry, part "resume").
 * - `diary_photo`: one CW/HW photo (target = the photo, part "photo").
 * - `marks`: one child's marks in one exam paper (target = the paper, part = the student).
 * - `exam_chapters`: the chapters a teacher sends for one paper of an exam in one class (target = the paper, part = the class). Unlike the
 *   others it carries the change itself: accepted, the chapters are the paper's at once; declined, the old ones stay (exams chapters.service).
 * - `subject_target`: the targets of one subject of a class (target = its SubjectTarget, part "targets"): how many chapters by which date.
 */
export const CHANGE_KINDS = ["student_document", "person_document", "person_resume", "inquiry_resume", "diary_photo", "marks", "subject_target", "exam_chapters"] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];

/** pending → approved (one change allowed) → used; or pending → declined. */
export const REQUEST_STATUSES = ["pending", "approved", "declined", "used"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const MAX_REASON = 300;
export const MAX_NOTE = 300;

/** Thrown by an upload, a delete or a marks save that would change what is locked, with no accepted request. */
export const CHANGE_NEEDS_REQUEST = (what: string) =>
  ApiError.conflict(`${what} cannot be changed or deleted now. Send a request to the school admin; once it is accepted you can change it once.`, "CHANGE_NEEDS_REQUEST");
