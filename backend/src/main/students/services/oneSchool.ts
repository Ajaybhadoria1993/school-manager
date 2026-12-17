import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { ALL_TENANTS } from "../../tenants/plugins/tenantScope";
import { recordsOfSchool } from "../../tenants/services/schoolSides";
import { Guardian } from "../models/Guardian";
import { Student } from "../models/Student";

/**
 * One student, one school at a time (2026-12-13, the owner: a child cannot be active in two schools; the old school makes them inactive
 * first). Parents are under no such rule. The mediums, boards and branches of one school are one school here. A child is known by a national
 * number (Aadhaar, APAAR ID, PEN, Samagra ID), or by name, date of birth and a parent's mobile number.
 */
export interface ChildIdentity {
  nameKey: string;
  /** null for a student with no birthday yet: then the national numbers, or the name with a parent's mobile number, tell who they are. */
  dateOfBirth: Date | null;
  parentMobiles: string[];
  aadhaarNumber?: string | null;
  apaarId?: string | null;
  pen?: string | null;
  samagraId?: string | null;
}

const NUMBERS = ["aadhaarNumber", "apaarId", "pen", "samagraId"] as const;
const MESSAGE = "This student is already active in another school";

/** Which box of the form shows that this child is active elsewhere; null when they are not. Which school is never said. */
async function foundElsewhere(own: Types.ObjectId[], child: ChildIdentity): Promise<string | null> {
  const elsewhere = { tenantId: { $nin: own }, status: "active" as const };
  for (const field of NUMBERS) {
    const value = child[field];
    if (value && (await Student.exists({ ...elsewhere, [field]: value }).setOptions(ALL_TENANTS))) return field;
  }
  if (child.parentMobiles.length === 0) return null;
  // With no birthday (or with a school that has none on record) the name and a parent's mobile number tell who the child is.
  const born = child.dateOfBirth ? { dateOfBirth: { $in: [child.dateOfBirth, null] } } : {};
  const namesakes = await Student.find({ ...elsewhere, nameKey: child.nameKey, ...born }).select("guardians").setOptions(ALL_TENANTS).lean();
  const ids = namesakes.flatMap((s) => s.guardians.map((g) => g.guardianId));
  if (ids.length === 0) return null;
  const family = await Guardian.exists({ _id: { $in: ids }, mobile: { $in: child.parentMobiles } }).setOptions(ALL_TENANTS);
  return family ? "firstName" : null;
}

export async function assertNotActiveElsewhere(tenantId: string | Types.ObjectId, child: ChildIdentity, who?: string): Promise<void> {
  const path = await foundElsewhere(await recordsOfSchool(tenantId), child);
  if (!path) return;
  const subject = who ?? "This student";
  throw ApiError.conflict(`${subject} is already active in another school. That school has to make them inactive first.`, "PERSON_IN_OTHER_SCHOOL", [{ path, message: MESSAGE }]);
}

/** The mobile numbers of a child's parents, from the school's own guardian records. */
export async function parentMobilesOf(school: Types.ObjectId, guardians: { guardianId: Types.ObjectId }[]): Promise<string[]> {
  const rows = await Guardian.find({ tenantId: school, _id: { $in: guardians.map((g) => g.guardianId) } }).select("mobile").lean();
  return rows.flatMap((g) => (g.mobile ? [g.mobile] : []));
}
