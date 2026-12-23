import type { ReleaseChild } from "../types";

/** The children who can be sent with nothing to ask: not sent yet, and no fee due. */
export const clearOf = (children: readonly ReleaseChild[]): string[] => children.filter((c) => !c.sent && c.fees.dueNow <= 0).map((c) => c.id);

/** Everyone not sent yet, whatever their fees say. */
export const unsentOf = (children: readonly ReleaseChild[]): string[] => children.filter((c) => !c.sent).map((c) => c.id);

/** The chosen children who are not sent yet and owe fees: sending them is the school's own decision. */
export const owingIn = (children: readonly ReleaseChild[], picked: ReadonlySet<string>): ReleaseChild[] => children.filter((c) => picked.has(c.id) && !c.sent && c.fees.dueNow > 0);

/** "Sent on 22 Dec by Anita Rao", with what was due that day when it was sent anyway. */
export function sentWords(sent: NonNullable<ReleaseChild["sent"]>, rupees: (n: number) => string): string {
  const day = new Date(sent.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return `Sent ${day} by ${sent.by}${sent.withDues > 0 ? `, with ${rupees(sent.withDues)} due` : ""}`;
}
