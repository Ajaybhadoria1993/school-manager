import type { ReleaseChild } from "../types";

/** The children who can be sent with nothing to ask: not sent yet, and no fee due. */
export const clearOf = (children: readonly ReleaseChild[]): string[] => children.filter((c) => !c.sent && c.fees.dueNow <= 0).map((c) => c.id);

/** The children not sent yet who owe fees: the school is asked about each of them when it sends. */
export const owingOf = (children: readonly ReleaseChild[]): ReleaseChild[] => children.filter((c) => !c.sent && c.fees.dueNow > 0);

/** "Sent on 22 Dec by Anita Rao", with what was due that day when it was sent anyway. */
export function sentWords(sent: NonNullable<ReleaseChild["sent"]>, rupees: (n: number) => string): string {
  const day = new Date(sent.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return `Sent ${day} by ${sent.by}${sent.withDues > 0 ? `, with ${rupees(sent.withDues)} due` : ""}`;
}

/** "Computer Science has no paper in this exam.", "Hindi, Science and Drawing have no paper in this exam." */
export const noPaperLine = (subjects: string[]): string =>
  subjects.length === 1 ? `${subjects[0]} has no paper in this exam.` : `${subjects.slice(0, -1).join(", ")} and ${subjects[subjects.length - 1]} have no paper in this exam.`;
