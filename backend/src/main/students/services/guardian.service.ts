import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { isDuplicateKey } from "../../academics/services/shared";
import { TeacherLogin } from "../../staff/services/teacherLogin.service";
import { Guardian, type IGuardian } from "../models/Guardian";
import { Student } from "../models/Student";
import { MAX_GUARDIANS } from "../constants";
import type { AddGuardianInput, UpdateGuardianInput } from "../schemas/students.schemas";
import { StudentService } from "./student.service";
import { fullName, GUARDIAN_NOT_FOUND, invalid, OWN_PARENT_KEYS, ownDetailsOf, placesOf, STUDENT_NOT_FOUND, type GuardianMatchDto, type OwnParentKey } from "./shared";

const MOBILE_TAKEN = () =>
  ApiError.conflict("Another guardian in your school has this mobile number.", "GUARDIAN_MOBILE_TAKEN", [
    { path: "mobile", message: "Another guardian in your school has this mobile number" },
  ]);

export class GuardianService {
  /**
   * A parent for a student who came without one (a bulk upload needs only a name and a class). A parent the school already has by this
   * mobile number is LINKED as saved (never copied, never changed), but when they have a child here only for a relative of theirs
   * (`input.familyRelation`, the owner's rule); a new one is made. The first parent of a student is the primary
   * contact. A child has one father and one mother, up to four guardians in all, and a parent is linked once.
   */
  static async addToStudent(tenantId: string, studentId: string, input: AddGuardianInput) {
    const school = new Types.ObjectId(tenantId);
    const student = await Student.findOne({ _id: studentId, tenantId: school, status: "active" }).select("guardians").lean();
    if (!student) throw STUDENT_NOT_FOUND();
    if (student.guardians.length >= MAX_GUARDIANS) throw invalid("name", `A student can have at most ${MAX_GUARDIANS} guardians`);

    const same = input.mobile ? await Guardian.findOne({ tenantId: school, mobile: input.mobile }).lean() : null;
    if (same && student.guardians.some((g) => g.guardianId.equals(same._id))) {
      throw ApiError.conflict(`${same.name} is already a parent of this student.`, "GUARDIAN_ALREADY_LINKED", [{ path: "mobile", message: "This parent is already added" }]);
    }
    if ((input.relation === "Father" || input.relation === "Mother") && student.guardians.some((g) => g.relation === input.relation)) {
      throw invalid("relation", `A child has only one ${input.relation.toLowerCase()}: choose Guardian or Other for this one`);
    }
    if (same && !input.familyRelation) {
      const others = await Student.find({ tenantId: school, "guardians.guardianId": same._id }).select("firstName lastName status").sort({ nameKey: 1, _id: 1 }).lean();
      const children = others.map((o) => (o.status === "inactive" ? `${fullName(o)} (inactive)` : fullName(o)));
      if (children.length > 0) {
        const message = `This number is already ${same.name}'s, parent of ${children.join(", ")}. If they are not related, enter another number for the parent login`;
        throw ApiError.conflict(`${message}.`, "GUARDIAN_EXISTS", [{ path: "mobile", message, parent: same.name, children }]);
      }
    }

    let made: Types.ObjectId | null = null;
    try {
      let guardianId = same?._id;
      if (!guardianId) {
        guardianId = (
          await Guardian.create({
            tenantId: school,
            name: input.name,
            mobile: input.mobile ?? null,
            alternateMobile: input.alternateMobile ?? null,
            email: input.email ?? null,
            occupation: input.occupation ?? null,
          })
        )._id;
        made = guardianId;
      }
      // The student may have gained a parent a moment ago: the link is only added to a list that still has room, and the first one is primary.
      const added = await Student.updateOne(
        { _id: student._id, tenantId: school, "guardians.guardianId": { $ne: guardianId }, [`guardians.${MAX_GUARDIANS - 1}`]: { $exists: false } },
        // A parent already in the school is linked as saved, but this child keeps its own name and details where they differ.
        { $push: { guardians: { guardianId, relation: input.relation, isPrimary: student.guardians.length === 0, ...(same ? ownDetailsOf(input, same) : {}) } } }
      );
      if (added.modifiedCount === 0) throw ApiError.conflict("Someone changed this student's parents a moment ago. Open the student and try again.", "ALREADY_EXISTS");
      if (same && input.familyRelation) await Student.updateOne({ _id: student._id, tenantId: school }, { $set: { familyRelation: input.familyRelation } });
    } catch (err) {
      if (made) await Guardian.deleteOne({ _id: made, tenantId: school });
      if (isDuplicateKey(err)) throw MOBILE_TAKEN();
      throw err;
    }
    return StudentService.get(tenantId, studentId);
  }

  /** The primary contact of a student: the parent the school calls first, and the one whose number signs in to the parent app. */
  static async makePrimary(tenantId: string, studentId: string, guardianId: string) {
    const school = new Types.ObjectId(tenantId);
    const chosen = new Types.ObjectId(guardianId);
    const linked = await Student.exists({ tenantId: school, _id: studentId, status: "active", "guardians.guardianId": chosen });
    const guardian = linked ? await Guardian.findOne({ tenantId: school, _id: chosen }).select("mobile").lean() : null;
    if (!guardian) throw GUARDIAN_NOT_FOUND();
    if (!guardian.mobile) throw invalid("mobile", "Add this parent's mobile number first: the primary contact signs in to the parent app with it");
    await Student.updateOne(
      { tenantId: school, _id: studentId },
      { $set: { "guardians.$[chosen].isPrimary": true, "guardians.$[other].isPrimary": false } },
      { arrayFilters: [{ "chosen.guardianId": chosen }, { "other.guardianId": { $ne: chosen } }] }
    );
    return StudentService.get(tenantId, studentId);
  }

  /**
   * The guardian of this school with this mobile number, with their children here (name, admission number, this year's class),
   * or null. This is how a second child of a family is admitted: the screen finds the parent and links them instead of typing
   * them again. Only this school's guardians are searched.
   */
  static async lookup(tenantId: string, mobile: string): Promise<GuardianMatchDto | null> {
    const school = new Types.ObjectId(tenantId);
    const guardian = await Guardian.findOne({ tenantId: school, mobile }).lean();
    return guardian ? GuardianService.withChildren(school, guardian) : null;
  }

  /** A guardian as the lookup and the edit answer: their details and every child of theirs at the school. */
  static async withChildren(school: Types.ObjectId, guardian: IGuardian): Promise<GuardianMatchDto> {
    const [academicYearId, children] = await Promise.all([
      AcademicYearService.activeYearId(school),
      Student.find({ tenantId: school, "guardians.guardianId": guardian._id })
        .select("firstName lastName admissionNumber guardians status")
        .sort({ nameKey: 1, _id: 1 })
        .lean(),
    ]);
    const places = await placesOf(school, academicYearId, children.map((c) => c._id));
    return {
      id: guardian._id.toString(),
      name: guardian.name,
      mobile: guardian.mobile ?? null,
      alternateMobile: guardian.alternateMobile ?? null,
      email: guardian.email ?? null,
      occupation: guardian.occupation ?? null,
      children: children.map((child) => {
        const place = places.get(child._id.toString());
        return {
          id: child._id.toString(),
          name: fullName(child),
          admissionNumber: child.admissionNumber,
          relation: child.guardians.find((link) => link.guardianId.equals(guardian._id))?.relation ?? "Guardian",
          className: place?.className ?? null,
          sectionName: place?.sectionName ?? null,
          sectionCount: place?.sectionCount ?? 0,
          ...(child.status === "inactive" ? { inactive: true } : {}),
        };
      }),
    };
  }

  /** The parent has other children than this one (so the details a child gives are kept for that child alone). */
  private static async hasOtherChildren(school: Types.ObjectId, guardian: IGuardian, studentId: string): Promise<boolean> {
    const student = await Student.exists({ _id: studentId, tenantId: school, "guardians.guardianId": guardian._id });
    if (!student) throw STUDENT_NOT_FOUND();
    return !!(await Student.exists({ tenantId: school, _id: { $ne: student._id }, "guardians.guardianId": guardian._id }));
  }

  /** What this child holds of their own for the parent: the values that differ from the shared parent's; one that is the same, or emptied, is let go. */
  private static async setOwn(school: Types.ObjectId, studentId: string, guardian: IGuardian, details: Partial<Record<OwnParentKey, string | null>>) {
    const set: Record<string, unknown> = {};
    for (const key of OWN_PARENT_KEYS) {
      if (details[key] === undefined) continue;
      const value = details[key]?.trim() || null;
      const same = value === null || value.toLowerCase() === (guardian[key] ?? "").toLowerCase();
      set[`guardians.$[mine].${key}`] = same ? null : value;
    }
    if (Object.keys(set).length === 0) return;
    await Student.updateOne({ _id: studentId, tenantId: school }, { $set: set }, { arrayFilters: [{ "mine.guardianId": guardian._id }] });
  }

  /**
   * Changes a guardian's own details (for every child they are linked to, unless the change is made from the page of a child whose number
   * has other children: then the name, email and occupation are that child's alone). A new mobile number must not be another guardian's
   * (the database refuses it), and it is no longer verified: the number is what the parent will sign in to the parent app with.
   */
  static async update(tenantId: string, id: string, input: UpdateGuardianInput): Promise<GuardianMatchDto> {
    const school = new Types.ObjectId(tenantId);
    const current = await Guardian.findOne({ _id: id, tenantId: school }).lean();
    if (!current) throw GUARDIAN_NOT_FOUND();

    // From a child's page, when the number has other children (a relative's, maybe with other parents): the name, email and occupation are
    // this child's own and the others are not touched. The number is the parent's: it is changed below, for every child.
    const { studentId, ...details } = input;
    if (studentId && (await GuardianService.hasOtherChildren(school, current, studentId))) {
      await GuardianService.setOwn(school, studentId, current, details);
      input = details.mobile !== undefined ? { mobile: details.mobile } : {};
      if (Object.keys(input).length === 0) return GuardianService.withChildren(school, current);
    }

    const mobile = input.mobile ?? current.mobile;
    const alternate = input.alternateMobile !== undefined ? input.alternateMobile : current.alternateMobile;
    if (mobile && alternate && mobile === alternate) {
      throw invalid("alternateMobile", "The alternate number must differ from the mobile number");
    }

    const set: Record<string, unknown> = {};
    if (input.name !== undefined) set.name = input.name;
    if (input.mobile !== undefined && input.mobile !== current.mobile) Object.assign(set, { mobile: input.mobile, mobileVerifiedAt: null });
    if (input.alternateMobile !== undefined) set.alternateMobile = input.alternateMobile;
    if (input.email !== undefined) set.email = input.email;
    if (input.occupation !== undefined) set.occupation = input.occupation ?? null;
    if (Object.keys(set).length === 0) return GuardianService.withChildren(school, current);

    try {
      const updated = await Guardian.findOneAndUpdate({ _id: id, tenantId: school }, { $set: set }, { new: true }).lean();
      if (!updated) throw GUARDIAN_NOT_FOUND();
      // The parent's account (the one their children's notifications go to) says their name and number too.
      if (updated.userId && (set.name !== undefined || set.mobile !== undefined)) {
        await TeacherLogin.sync(updated.userId, { ...(set.name !== undefined ? { name: updated.name } : {}), ...(set.mobile !== undefined ? { phone: updated.mobile } : {}) });
        // Whoever signed in with the old number is signed out: the new number signs in afresh.
        if (set.mobile !== undefined) await TeacherLogin.signOut(updated.userId);
      }
      return GuardianService.withChildren(school, updated);
    } catch (err) {
      if (isDuplicateKey(err)) throw MOBILE_TAKEN();
      throw err;
    }
  }
}
