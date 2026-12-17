import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { Guardian } from "../../students/models/Guardian";
import { User } from "../../users/models/User";
import { Tenant } from "../models/Tenant";
import { ALL_TENANTS } from "../plugins/tenantScope";
import { recordsOfSchool } from "./schoolSides";

/**
 * Whose number is whose (2026-12-17, the owner):
 *  - a school's phone is the school's alone: no other school has it, and it is never a parent's number (in any school);
 *  - a school's administrator belongs to one school: another school's administrator cannot have the same mobile (a parent, a teacher or
 *    the same school's other administrator may);
 *  - a parent's number is never a school's phone.
 * Only APPROVED schools count while a form is saved: a school that was rejected, or never finished, does not hold its numbers; two
 * schools still waiting are settled when the second is approved (`assertReadyToApprove`). A school's own branches and mediums may share
 * a phone. A number that is already saved on the record is never checked again (it may be older than these rules), only a new or changed one.
 *
 * Every refusal says the same words with the same code, whichever rule it is: a stranger filling the sign-up form must not learn whether a
 * number is a parent's, a school's or an administrator's (as with the parent app's login, a number's being registered is never said).
 * The check is made before the write (the numbers are in different collections, so no index can settle two schools saving the same number
 * at the same moment).
 */

export const NUMBER_UNAVAILABLE = "This number cannot be used. Try another number.";
const refuse = (path: string) => ApiError.conflict(NUMBER_UNAVAILABLE, "PHONE_UNAVAILABLE", [{ path, message: NUMBER_UNAVAILABLE }]);

const holders = (phones: string[]) => ({
  approvalStatus: "approved" as const,
  $or: [{ contactPhone: { $in: phones } }, { "profile.otherBranches.contactPhone": { $in: phones } }],
});

/**
 * A school's phone (or a branch's): `path` is the box it was typed in, `saved` what the record already has (then nothing is checked
 * when it is unchanged).
 */
export async function assertSchoolPhoneFree(tenantId: string | Types.ObjectId, phone: string, path = "schoolPhone", saved?: string | null): Promise<void> {
  if (phone === saved) return;
  const own = await recordsOfSchool(tenantId);
  if (await Tenant.exists({ ...holders([phone]), _id: { $nin: own } })) throw refuse(path);
  if (await Guardian.exists({ $or: [{ mobile: phone }, { alternateMobile: phone }] }).setOptions(ALL_TENANTS)) throw refuse(path);
}

/** The mobile of a school's administrator, saved by the administrator or on the onboarding form. */
export async function assertAdminMobileFree(
  tenantId: string | Types.ObjectId,
  userId: string | Types.ObjectId,
  mobile: string,
  path = "mobile",
  saved?: string | null
): Promise<void> {
  if (mobile === saved) return;
  const own = await recordsOfSchool(tenantId);
  const others = await User.find({ role: "school_admin", phone: mobile, _id: { $ne: userId }, tenantId: { $nin: own } }).select("tenantId").lean();
  if (others.length === 0) return;
  if (await Tenant.exists({ _id: { $in: others.map((o) => o.tenantId) }, approvalStatus: "approved" })) throw refuse(path);
}

/**
 * The numbers a parent is being saved with, each with the box it was typed in: none may be a school's phone. The caller passes only the
 * numbers that are new or changed. One question for all of them.
 */
export async function assertNotASchoolPhone(numbers: { path: string; value?: string | null }[]): Promise<void> {
  const asked = numbers.filter((n): n is { path: string; value: string } => !!n.value);
  if (asked.length === 0) return;
  const phones = [...new Set(asked.map((n) => n.value))];
  const schools = await Tenant.find(holders(phones)).select("contactPhone profile.otherBranches.contactPhone").lean();
  const used = new Set(schools.flatMap((s) => [s.contactPhone, ...(s.profile?.otherBranches ?? []).map((b) => b.contactPhone)]));
  const hit = asked.find((n) => used.has(n.value));
  if (hit) throw refuse(hit.path);
}

/**
 * Before a school is approved: its phone, its branches' phones and its administrator's mobile are checked again, because two schools
 * that were both waiting could have saved the same number, and a parent may have been given it since. Only the super admin sees this,
 * so it says which number.
 */
export async function assertReadyToApprove(tenantId: string): Promise<void> {
  const school = await Tenant.findById(tenantId).select("contactPhone profile.otherBranches").lean();
  if (!school) return;
  // Which rule failed, so the super admin looks in the right place: a school's phone is refused for another school's or a parent's number, an
  // administrator's mobile only for another school's administrator.
  const PHONE_REASON = "another school or a parent already has it";
  const MOBILE_REASON = "the administrator of another school already has it";
  const unavailable = (what: string, phone: string, path: string, reason: string) =>
    ApiError.conflict(`The ${what} ${phone} cannot be used: ${reason}. Ask the school to change it, then approve.`, "PHONE_UNAVAILABLE", [{ path, message: NUMBER_UNAVAILABLE }]);
  const check = async (what: string, phone: string | undefined, path: string, reason: string, run: (phone: string) => Promise<void>) => {
    if (!phone) return;
    try {
      await run(phone);
    } catch (err) {
      if (err instanceof ApiError && err.code === "PHONE_UNAVAILABLE") throw unavailable(what, phone, path, reason);
      throw err;
    }
  };
  await check("school phone", school.contactPhone, "schoolPhone", PHONE_REASON, (p) => assertSchoolPhoneFree(tenantId, p));
  for (const [i, b] of (school.profile?.otherBranches ?? []).entries()) {
    await check(`phone of ${b.name || `branch ${i + 2}`}`, b.contactPhone, `branches.${i}.schoolPhone`, PHONE_REASON, (p) => assertSchoolPhoneFree(tenantId, p, `branches.${i}.schoolPhone`));
  }
  const admin = await User.findOne({ tenantId, role: "school_admin" }).select("phone").lean();
  await check("administrator's mobile", admin?.phone, "mobile", MOBILE_REASON, (p) => assertAdminMobileFree(tenantId, admin!._id, p));
}
