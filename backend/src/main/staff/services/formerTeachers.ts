import { Types } from "mongoose";
import { StaffMember } from "../models/StaffMember";

/**
 * The Teacher records of staff members who were stopped from teaching (2026-12-20). The person is on the Staff list alone, so lists of teachers
 * leave these out; the records stay for the past (who taught, who marked).
 */
export async function formerTeacherIds(tenantId: string | Types.ObjectId): Promise<Types.ObjectId[]> {
  const rows = await StaffMember.find({ tenantId: new Types.ObjectId(String(tenantId)), formerTeacherId: { $ne: null } }).select("formerTeacherId").lean();
  return rows.map((r) => r.formerTeacherId!);
}
