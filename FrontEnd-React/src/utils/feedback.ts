import type { FeedbackAuthor } from "../types";

/** "Katil (School admin)" for the school's note, the teacher's name for a teacher's (2026-12-30). */
export const feedbackBy = (author: FeedbackAuthor) => (author.role ? `${author.name} (${author.role})` : author.name);

/** "Father: Umesh Sharma" (or the primary parent, "Mother: Rina", when no father is given): who the child is, beside the class. */
export function parentLine(s: { fatherName?: string | null; primaryGuardian?: { name: string; relation: string } | null }): string | null {
  if (s.fatherName) return `Father: ${s.fatherName}`;
  return s.primaryGuardian ? `${s.primaryGuardian.relation}: ${s.primaryGuardian.name}` : null;
}

/** What Save says: whom the school's note reached. A class with no class teacher yet keeps it for the school (and the teachers chosen). */
export function feedbackSentTo(classTeachers: string[], also: string[] = []): string {
  const to = [...classTeachers.map((n) => `${n} (class teacher)`), ...also];
  if (to.length === 0) return "Feedback saved. This class has no class teacher yet, so only the school sees it.";
  return `Feedback saved. Sent to ${to.join(", ")}.`;
}
