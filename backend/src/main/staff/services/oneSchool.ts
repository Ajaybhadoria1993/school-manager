import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { LoginInviteService } from "../../auth/services/loginInvite.service";
import { recordsOfSchool } from "../../tenants/services/schoolSides";
import { ALL_TENANTS } from "../../tenants/plugins/tenantScope";
import { CrewMember } from "../../transport/models/CrewMember";
import { User, type UserRole } from "../../users/models/User";
import { StaffMember } from "../models/StaffMember";
import { Teacher } from "../models/Teacher";

/**
 * One person, one school at a time (2026-12-13, the owner: every school is independent; names may repeat, but the mobile number or the email
 * of somebody working in one school cannot be added in another until the first makes them inactive). Teachers, staff, drivers and attendants;
 * not parents or students (a family has children in two schools). The mediums, boards and branches of one school are one school here.
 */
export interface Contact {
  mobile?: string | null;
  email?: string | null;
  /** Working there: not left, not switched off. */
  active: boolean;
}

const MESSAGE = "This person is already onboarded in another school";
const refusal = (path: "mobile" | "email") =>
  ApiError.conflict(`${MESSAGE}. They can be added here once that school makes them inactive.`, "PERSON_IN_OTHER_SCHOOL", [{ path, message: MESSAGE }]);

/** Is somebody with this number or email working in a school other than this one? Which school is never said: it is not this school's business. */
async function worksElsewhere(own: Types.ObjectId[], field: "mobile" | "email", value: string): Promise<boolean> {
  const there = { tenantId: { $nin: own }, [field]: value };
  if (await Teacher.exists({ ...there, isActive: true }).setOptions(ALL_TENANTS)) return true;
  if (await StaffMember.exists({ ...there, status: { $ne: "inactive" } }).setOptions(ALL_TENANTS)) return true;
  // Drivers and attendants have no email.
  return field === "mobile" && !!(await CrewMember.exists({ ...there, isActive: true }).setOptions(ALL_TENANTS));
}

/**
 * `next` is the person as they will be; `current`, as they are now (none for a new person). Only what changes is judged, and everything when
 * an inactive person is made active again: an inactive record can always be corrected.
 */
export async function assertOneSchool(tenantId: string, next: Contact, current?: Contact): Promise<void> {
  if (!next.active) return;
  const back = !!current && !current.active;
  const own = await recordsOfSchool(tenantId);
  for (const field of ["mobile", "email"] as const) {
    const value = next[field];
    if (!value || (current && !back && (current[field] ?? null) === value)) continue;
    if (await worksElsewhere(own, field, value)) throw refusal(field);
  }
}

const SCHOOL_LOGINS: readonly UserRole[] = ["teacher", "staff", "principal", "accountant", "receptionist", "management"];

/**
 * The login of somebody who left another school still holds their email, and an email opens one login on the whole platform. This says whether
 * it may be taken off that login: a teacher's or staff member's, switched off, of another school.
 */
async function leftLogin(tenantId: string, email: string): Promise<{ _id: Types.ObjectId; username?: string } | null> {
  const holder = await User.findOne({ email }).select("role isActive tenantId username").lean();
  if (!holder || holder.isActive || !holder.tenantId || !SCHOOL_LOGINS.includes(holder.role)) return null;
  const own = await recordsOfSchool(tenantId);
  return own.some((id) => id.equals(holder.tenantId!)) ? null : holder;
}

export async function emailIsLeftBehind(tenantId: string, email: string): Promise<boolean> {
  return !!(await leftLogin(tenantId, email));
}

/**
 * Takes the email off such a login, so that the person's new school can give one. The old account stays with what is kept against it; if the
 * first school has them back, "Give login access" sends a new invitation.
 */
export async function freeLeftEmail(tenantId: string, email: string): Promise<void> {
  const holder = await leftLogin(tenantId, email);
  if (!holder) return;
  await User.updateOne({ _id: holder._id, isActive: false }, { $unset: { email: "" }, ...(holder.username ? {} : { $set: { invitePending: true } }) });
  await LoginInviteService.cancel(holder._id);
}
