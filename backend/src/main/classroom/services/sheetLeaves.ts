import { Types } from "mongoose";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { LeaveRequest, type ILeaveRequest } from "../models/LeaveRequest";
import { fromDay, toDay } from "./calendar.service";

/** A child's leave as the attendance sheet says it. */
export interface SheetLeaveDto {
  id: string;
  fromDate: string;
  toDate: string;
  days: number;
  reason: string;
  appliedBy: string;
  /** "pending": a parent asked and nobody has answered yet. */
  status: "approved" | "pending";
  /** The school wrote it down and this caller may take it away. */
  removable: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The leave of a class's children around one day: who is on approved leave that day (`onLeave`: their day starts as Leave), the leave to
 * say beside each child for that day (an approved one before one still waiting), and what starts after today. `records`: the caller may
 * take away what the school wrote down.
 */
export async function sheetLeaves(tenantId: string, children: { id: string; name: string }[], date: string, records: boolean) {
  const today = todayInIndia();
  const rows: ILeaveRequest[] = await LeaveRequest.find({
    tenantId: new Types.ObjectId(tenantId),
    studentId: { $in: children.map((c) => new Types.ObjectId(c.id)) },
    status: { $in: ["approved", "pending"] },
    toDate: { $gte: fromDay(date < today ? date : today) },
  })
    .sort({ fromDate: 1 })
    .lean();
  const dtoOf = (l: ILeaveRequest): SheetLeaveDto => ({
    id: l._id.toString(),
    fromDate: toDay(l.fromDate),
    toDate: toDay(l.toDate),
    days: Math.round((l.toDate.getTime() - l.fromDate.getTime()) / DAY_MS) + 1,
    reason: l.reason,
    appliedBy: l.appliedBy,
    status: l.status === "approved" ? "approved" : "pending",
    removable: records && !!l.bySchool && l.status === "approved",
  });
  const onLeave = new Set<string>();
  const of = new Map<string, SheetLeaveDto>();
  for (const l of rows) {
    if (toDay(l.fromDate) > date || toDay(l.toDate) < date) continue;
    const child = l.studentId.toString();
    if (l.status === "approved") onLeave.add(child);
    if (!of.has(child) || (of.get(child)!.status === "pending" && l.status === "approved")) of.set(child, dtoOf(l));
  }
  const names = new Map(children.map((c) => [c.id, c.name]));
  const upcoming = rows.filter((l) => toDay(l.fromDate) > today).map((l) => ({ ...dtoOf(l), studentId: l.studentId.toString(), name: names.get(l.studentId.toString()) ?? "A student" }));
  return { onLeave, of, upcoming };
}
