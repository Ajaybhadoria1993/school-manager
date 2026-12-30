import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { PermissionService } from "../../permissions/services/permission.service";
import type { SchoolSide } from "../../tenants/services/schoolSides";
import { sidesOfSchool } from "../../tenants/services/schoolSides";
import { StaffMember, type IStaffMember } from "../models/StaffMember";
import { Teacher } from "../models/Teacher";
import { assertMaySwitch, Leaders, type Actor } from "./leaders.service";
import { otherSidesWorked } from "./personSides";
import { StaffMemberService } from "./staffMember.service";
import { TeacherService } from "./teacher.service";
import { worksOn } from "./worksOn";

export type PersonKind = "teacher" | "staff";

/** Another side of the school this person works on, for the "has left" question. */
export interface OtherSideDto {
  id: string;
  label: string;
  /** Whether the one asking may take them off it: they can open that side, and the person is theirs to switch off there. */
  mayLeave: boolean;
}

/** The sides that were checked and are to be left (`LeaveSides.plan`). */
export interface LeavePlan {
  userId: Types.ObjectId | null;
  sides: SchoolSide[];
}

const NO_MEDIUM = () => ApiError.notFound("That medium is not part of your school.", "MEDIUM_NOT_FOUND");

/**
 * A person who works on more than one side of the school leaves (2026-12-29, the owner: "wahi puch le dono medium se hata du... checkbox me tick
 * rahega"): the question names the other sides they work on, ticked, and those left ticked are left in the same step. One left unticked goes on as it
 * was, and so does their login (personSides.ts).
 */
export class LeaveSides {
  /** The person's login (a teacher who is also on the Staff list may have it there) and their Staff record on this side. */
  private static async personOf(tenantId: string, kind: PersonKind, id: string): Promise<{ userId: Types.ObjectId | null; member: IStaffMember | null }> {
    const school = new Types.ObjectId(tenantId);
    const member = await StaffMember.findOne({ tenantId: school, ...(kind === "staff" ? { _id: id } : { teacherId: id }) }).lean<IStaffMember>();
    const teacher = kind === "teacher" ? await Teacher.findOne({ _id: id, tenantId: school }).select("userId").lean() : null;
    return { userId: teacher?.userId ?? member?.userId ?? null, member };
  }

  /** The same rules as switching them off on that side's own pages. */
  private static async assertMay(actor: Actor, kind: PersonKind, member: IStaffMember | null): Promise<void> {
    if (member) {
      await Leaders.assertMayManage(actor, member);
      return assertMaySwitch(actor, member, "staff.status");
    }
    // On that side they only teach. From the Staff page the right to switch them off was asked of their record here.
    if (kind === "teacher" && !(await PermissionService.accessOf(actor)).permissions.includes("teachers.edit")) {
      throw ApiError.forbidden("You have not been given the permission to change teachers.", "PERMISSION_DENIED");
    }
  }

  private static async assertMayOn(actor: Actor, kind: PersonKind, side: SchoolSide, userId: Types.ObjectId): Promise<void> {
    // As the top bar's switch: the administrator opens every side, anyone else the ones they work on.
    if (actor.role !== "school_admin" && !(await worksOn(side.id, actor.userId))) throw ApiError.forbidden(`You do not work in ${side.label}.`, "MEDIUM_NOT_FOUND");
    await LeaveSides.assertMay(actor, kind, await StaffMember.findOne({ tenantId: side.id, userId, status: "active" }).lean<IStaffMember>());
  }

  /** The other sides they work on. Empty for a person on one side, or without a login (two records are then two people). */
  static async list(tenantId: string, kind: PersonKind, id: string, actor: Actor): Promise<{ items: OtherSideDto[] }> {
    const { userId } = await LeaveSides.personOf(tenantId, kind, id);
    if (!userId) return { items: [] };
    const items = await Promise.all(
      (await otherSidesWorked(tenantId, userId)).map(async (side) => {
        const mayLeave = await LeaveSides.assertMayOn(actor, kind, side, userId).then(
          () => true,
          (err) => {
            if (err instanceof ApiError) return false;
            throw err;
          }
        );
        return { id: side.id.toString(), label: side.label, mayLeave };
      })
    );
    return { items };
  }

  /** Checks everything that could refuse it, on this side too, before anything is changed. A side they have already left is passed over. */
  static async plan(tenantId: string, kind: PersonKind, id: string, sideIds: string[], actor: Actor): Promise<LeavePlan> {
    const others = (await sidesOfSchool(tenantId)).filter((side) => side.id.toString() !== tenantId);
    if (sideIds.some((wanted) => !others.some((side) => side.id.toString() === wanted))) throw NO_MEDIUM();
    const { userId, member } = await LeaveSides.personOf(tenantId, kind, id);
    if (!userId) return { userId, sides: [] };
    await LeaveSides.assertMay(actor, kind, member);
    const sides = (await otherSidesWorked(tenantId, userId)).filter((side) => sideIds.includes(side.id.toString()));
    for (const side of sides) await LeaveSides.assertMayOn(actor, kind, side, userId);
    return { userId, sides };
  }

  /** Before the side that is open, so that a login closed for good is left belonging to the side they were last on. */
  static async apply({ userId, sides }: LeavePlan): Promise<void> {
    if (!userId) return;
    for (const side of sides) {
      const tenantId = side.id.toString();
      const member = await StaffMember.findOne({ tenantId: side.id, userId, status: "active" }).select("_id").lean();
      if (member) await StaffMemberService.update(tenantId, member._id.toString(), { isActive: false });
      // Their teacher record goes off with the staff one; this is for a person who only teaches there.
      const teacher = await Teacher.findOne({ tenantId: side.id, userId, isActive: true }).select("_id").lean();
      if (teacher) await TeacherService.update(tenantId, teacher._id.toString(), { isActive: false });
    }
  }
}
