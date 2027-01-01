import { Schema, Types } from "mongoose";
import type { RequestCaller } from "../../requests/services/changeRequest.service";

/**
 * What was done to a child's marks, kept with the sheet (an exam's ExamMarkSheet, a class test) (2026-12-29, the owner: "record rahe ki kitni baar change
 * kiya hai aur kab, date with time"): the first entry (`from` null) and every change after it, with who and when. The words are kept as they
 * read then ("15 / 20", "Absent"), so a paper whose size changes later does not rewrite them. Marks taken away are `to` null; the lines stay.
 */
export interface IMarkLog {
  studentId: Types.ObjectId;
  from: string | null;
  to: string | null;
  at: Date;
  by: { userId: Types.ObjectId; name: string; role: string };
  /** Who accepted the request that carried this mark (2027-01-01); `by` is then the teacher who asked. */
  acceptedBy?: string | null;
}

/** The oldest lines go when a sheet has more than this many. */
export const MAX_MARK_LOG = 1000;

export const markLogSchema = new Schema<IMarkLog>(
  {
    studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true },
    from: { type: String, default: null },
    to: { type: String, default: null },
    at: { type: Date, required: true },
    by: { type: new Schema({ userId: { type: Schema.Types.ObjectId, ref: "User", required: true }, name: String, role: String }, { _id: false }), required: true },
    acceptedBy: { type: String },
  },
  { _id: false }
);

type Result = { marks?: number | null; absent?: boolean; grade?: string | null; parts?: { name: string; marks: number | null; grade: string | null; absent?: boolean }[] };

/** A child's result in words, or null when there is none. */
export function resultText(r: Result | null | undefined, outOf: number | null): string | null {
  if (!r) return null;
  if (r.absent) return "Absent";
  const lines = (r.parts ?? []).filter((p) => p.absent || (p.marks ?? null) !== null || p.grade).map((p) => `${p.name} ${p.absent ? "Absent" : (p.grade ?? p.marks)}`);
  // Some lines are in and the others wait for their day.
  if (r.marks === null || r.marks === undefined) return lines.length > 0 ? lines.join(", ") : null;
  // Given as grades line by line: the grades say it all.
  if (r.grade && lines.length > 0) return lines.join(", ");
  const whole = r.grade ? `Grade ${r.grade}` : `${r.marks}${outOf ? ` / ${outOf}` : ""}`;
  return lines.length > 0 ? `${whole} (${lines.join(", ")})` : whole;
}

/** The lines to add for the children whose words are different now. */
export function logOf(children: { studentId: string; from: string | null; to: string | null }[], caller: RequestCaller, name: string, at = new Date(), acceptedBy?: string): IMarkLog[] {
  const by = { userId: new Types.ObjectId(caller.userId), name, role: caller.role };
  return children.filter((c) => c.from !== c.to).map((c) => ({ studentId: new Types.ObjectId(c.studentId), from: c.from, to: c.to, at, by, ...(acceptedBy ? { acceptedBy } : {}) }));
}

/** The `$push` of new lines, or nothing. */
export const pushLog = (lines: IMarkLog[]) => (lines.length === 0 ? {} : { $push: { markLog: { $each: lines, $slice: -MAX_MARK_LOG } } });

export interface MarkLogDto {
  from: string | null;
  to: string | null;
  at: string;
  by: string;
  role: string;
  /** Changed by a request this person accepted. */
  acceptedBy?: string;
}

/** Each child's lines, oldest first. */
export function logByChild(log: IMarkLog[] | undefined): Map<string, MarkLogDto[]> {
  const byChild = new Map<string, MarkLogDto[]>();
  for (const l of log ?? []) {
    const id = l.studentId.toString();
    byChild.set(id, [...(byChild.get(id) ?? []), { from: l.from ?? null, to: l.to ?? null, at: l.at.toISOString(), by: l.by.name, role: l.by.role, ...(l.acceptedBy ? { acceptedBy: l.acceptedBy } : {}) }]);
  }
  return byChild;
}
