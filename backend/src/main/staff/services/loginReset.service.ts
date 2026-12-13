import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { LoginInviteService, type LoginInviteDelivery } from "../../auth/services/loginInvite.service";
import { recordsOfSchool } from "../../tenants/services/schoolSides";
import { StaffMember } from "../models/StaffMember";
import { Teacher } from "../models/Teacher";
import type { ResetLoginInput } from "../schemas/staff.schemas";
import { assertOneSchool, freeLeftEmail } from "./oneSchool";
import { StaffMemberService, type StaffMemberDto } from "./staffMember.service";
import { TeacherService, type TeacherDto } from "./teacher.service";
import { TeacherLogin } from "./teacherLogin.service";

const STAFF_EMAIL_IN_USE = () => {
  const message = "Another staff member already has this email";
  return ApiError.conflict(`${message}.`, "EMAIL_IN_USE", [{ path: "email", message }]);
};

/**
 * Reset login (2026-12-01, the school's administrator only): the way out when a login's password is set but its email is wrong (somebody else
 * opened the invitation) or can no longer be opened. The email of such a login is never edited (TeacherLogin.assertEmailCanChange); instead the
 * same login starts again on the email given: no password, signed out everywhere, an invitation to the new email, Pending until a password is
 * chosen. The login and the person's records stay the same ones, so nothing kept about them is lost.
 */
export class LoginResetService {
  static async teacher(tenantId: string, id: string, { email }: ResetLoginInput): Promise<TeacherDto & { invite: LoginInviteDelivery }> {
    const teacher = await Teacher.findOne({ _id: id, tenantId }).lean();
    if (!teacher) throw ApiError.notFound("Teacher not found", "TEACHER_NOT_FOUND");
    if (!teacher.isActive) throw ApiError.conflict(`${teacher.name} has left. Bring them back first.`, "TEACHER_HAS_LEFT");
    if (!teacher.userId) throw ApiError.conflict(`${teacher.name} has no login to reset.`, "TEACHER_HAS_NO_LOGIN");
    const invite = await LoginResetService.startAgain(tenantId, teacher.userId, email);
    return { ...(await TeacherService.get(tenantId, id)), invite };
  }

  static async staff(tenantId: string, id: string, { email }: ResetLoginInput): Promise<StaffMemberDto & { invite: LoginInviteDelivery }> {
    const member = await StaffMember.findOne({ _id: id, tenantId }).lean();
    if (!member) throw ApiError.notFound("Staff member not found", "STAFF_NOT_FOUND");
    if (member.status === "inactive") throw ApiError.conflict(`${member.name} is inactive. Make them active first.`, "INVALID_STATE");
    if (!member.userId) throw ApiError.conflict(`${member.name} has no login to reset.`, "INVALID_STATE");
    const invite = await LoginResetService.startAgain(tenantId, member.userId, email);
    return { ...(await StaffMemberService.get(tenantId, id)), invite };
  }

  /**
   * Starts the login again and moves the email on every record of the person: their teacher record on each medium, their staff record, and the
   * teacher record a staff record is linked to (a principal who teaches). Everything is checked before anything is changed.
   */
  private static async startAgain(tenantId: string, userId: Types.ObjectId, email: string): Promise<LoginInviteDelivery> {
    await assertOneSchool(tenantId, { email, active: true });
    await TeacherLogin.assertFree(email, userId, tenantId);
    const records: { tenantId: string; staffIds: Types.ObjectId[]; teacherIds: string[] }[] = [];
    for (const side of await recordsOfSchool(tenantId)) {
      const school = side.toString();
      const staff = await StaffMember.find({ tenantId: school, userId }).select("teacherId").lean();
      const own = await Teacher.find({ tenantId: school, userId }).select("_id").lean();
      const staffIds = staff.map((s) => s._id);
      const teacherIds = [...new Set([...own.map((t) => t._id.toString()), ...staff.flatMap((s) => (s.teacherId ? [s.teacherId.toString()] : []))])];
      if (staffIds.length > 0 && (await StaffMember.exists({ tenantId: school, email, _id: { $nin: staffIds } }))) throw STAFF_EMAIL_IN_USE();
      for (const teacherId of teacherIds) await TeacherService.assertFree(school, null, null, teacherId, email);
      records.push({ tenantId: school, staffIds, teacherIds });
    }

    await freeLeftEmail(tenantId, email);
    await TeacherLogin.reset(userId, email);
    for (const record of records) {
      if (record.staffIds.length > 0) await StaffMember.updateMany({ tenantId: record.tenantId, _id: { $in: record.staffIds } }, { $set: { email } });
      if (record.teacherIds.length > 0) await Teacher.updateMany({ tenantId: record.tenantId, _id: { $in: record.teacherIds } }, { $set: { email } });
    }
    return LoginInviteService.send(userId);
  }
}
