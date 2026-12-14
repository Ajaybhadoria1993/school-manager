import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { reportError } from "../../../utils/logger";
import { isDuplicateKey } from "../../academics/services/shared";
import { joinedSide } from "../../attendance/services/sharedPerson";
import { sidesOfSchool } from "../../tenants/services/schoolSides";
import { MAX_STAFF_MEMBERS } from "../constants";
import { StaffMember, type IStaffMember } from "../models/StaffMember";
import { Teacher } from "../models/Teacher";
import { worksOn } from "./worksOn";
import { TeacherMediumService, type TeacherMediumDto } from "./teacherMedium.service";

const NO_MEDIUM = () => ApiError.notFound("That medium is not part of your school.", "MEDIUM_NOT_FOUND");
const NOT_FOUND = () => ApiError.notFound("Staff member not found", "STAFF_NOT_FOUND");

/**
 * A staff member who works on more than one side of the school (2026-12-05), like a teacher of two mediums: one person, one login, a record on
 * each side, the same role (so the same Permissions) everywhere. One who also teaches (their Teacher record has their login) is added as a
 * teacher: their staff role's rights go with their login to every side they teach on.
 */
export class StaffMediumService {
  private static async teachingWithThisLogin(tenantId: string, member: Pick<IStaffMember, "teacherId" | "userId">): Promise<boolean> {
    if (!member.teacherId || !member.userId) return false;
    return !!(await Teacher.exists({ _id: member.teacherId, tenantId, userId: member.userId }));
  }

  /** Every side of the school and whether this person works there. Empty for a school with one medium. */
  static async list(tenantId: string, staffId: string): Promise<{ items: TeacherMediumDto[] }> {
    const member = await StaffMember.findOne({ _id: staffId, tenantId }).select("userId").lean();
    if (!member) throw NOT_FOUND();
    const sides = await sidesOfSchool(tenantId);
    const items = await Promise.all(
      sides.map(async (side) => {
        const here = side.id.toString() === tenantId;
        const teaches = here || (!!member.userId && (await worksOn(side.id, member.userId)));
        return { id: side.id.toString(), label: side.label, here, teaches };
      })
    );
    return { items };
  }

  /** Adds the person to another side, with the login they already have. Safe to repeat. */
  static async add(tenantId: string, staffId: string, mediumId: string): Promise<{ items: TeacherMediumDto[] }> {
    const target = (await sidesOfSchool(tenantId)).find((side) => side.id.toString() === mediumId && mediumId !== tenantId);
    if (!target) throw NO_MEDIUM();
    const member = await StaffMember.findOne({ _id: staffId, tenantId }).lean();
    if (!member) throw NOT_FOUND();
    if (!member.userId) throw ApiError.conflict(`${member.name} has no login yet. Give login access first.`, "STAFF_HAS_NO_LOGIN");
    if (member.status !== "active") throw ApiError.conflict(`${member.name} is inactive. Make them active first.`, "INVALID_STATE");

    if (await StaffMediumService.teachingWithThisLogin(tenantId, member)) {
      await TeacherMediumService.add(tenantId, member.teacherId!.toString(), mediumId);
      return StaffMediumService.list(tenantId, staffId);
    }

    const side = target.id;
    let record = await StaffMember.findOne({ tenantId: side, userId: member.userId }).select("status").lean();
    if (record) {
      if (record.status !== "active") await StaffMember.updateOne({ _id: record._id, tenantId: side }, { $set: { status: "active" } });
    } else {
      const sameEmail = member.email ? await StaffMember.findOne({ tenantId: side, email: member.email }).select("name userId status").lean() : null;
      if (sameEmail?.userId) throw ApiError.conflict(`${sameEmail.name} in ${target.label} has this email and a login of their own.`, "EMAIL_IN_USE");
      if (sameEmail) {
        // The same person, added there by hand without a login: joined rather than made twice.
        await StaffMember.updateOne({ _id: sameEmail._id, tenantId: side }, { $set: { userId: member.userId, status: "active" } });
        record = sameEmail;
      } else {
        if ((await StaffMember.countDocuments({ tenantId: side })) >= MAX_STAFF_MEMBERS) throw ApiError.conflict(`${target.label} has reached the limit of ${MAX_STAFF_MEMBERS} staff members.`, "LIMIT_REACHED");
        const codeFree = member.employeeCode && !(await StaffMember.exists({ tenantId: side, employeeCode: member.employeeCode }));
        try {
          record = await StaffMember.create({
            tenantId: side,
            name: member.name,
            nameKey: member.nameKey,
            email: member.email,
            mobile: member.mobile,
            role: member.role,
            roleOther: member.roleOther,
            accessMode: member.accessMode,
            permissions: member.permissions,
            canSubscribe: member.canSubscribe,
            gender: member.gender,
            dateOfBirth: member.dateOfBirth,
            address: member.address,
            designation: member.designation,
            employeeCode: codeFree ? member.employeeCode : null,
            joiningDate: member.joiningDate,
            status: "active",
            userId: member.userId,
            invitedBy: member.invitedBy,
          });
        } catch (err) {
          if (!isDuplicateKey(err)) throw err;
          // Two clicks at once: the other one made it.
        }
      }
    }
    const there = record ?? (await StaffMember.findOne({ tenantId: side, userId: member.userId }).select("_id").lean());
    if (there) await joinedSide("staff", { tenantId, personId: member._id }, { tenantId: side.toString(), personId: there._id });
    return StaffMediumService.list(tenantId, staffId);
  }

  /** The person's own details and role are the same on every side: changed on one, they change on the others. */
  static async mirror(tenantId: string, userId: Types.ObjectId, set: Record<string, unknown>): Promise<void> {
    if (Object.keys(set).length === 0) return;
    const others = (await sidesOfSchool(tenantId)).filter((side) => side.id.toString() !== tenantId);
    for (const side of others) {
      await StaffMember.updateOne({ tenantId: side.id, userId }, { $set: set }).catch(async (err) => {
        if (!isDuplicateKey(err)) return reportError(err, { step: "keep a staff member's details the same on every medium", tenantId });
        // An email already used by someone else on that side: the rest still changes there.
        const { email: _taken, ...rest } = set;
        await StaffMember.updateOne({ tenantId: side.id, userId }, { $set: rest });
      });
    }
  }
}
