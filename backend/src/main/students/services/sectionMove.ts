import { Types } from "mongoose";
import { sectionedName } from "../../academics/sectionName";
import { ApiError } from "../../../utils/ApiError";
import { logger } from "../../../utils/logger";
import { MAX_SECTION_CAPACITY } from "../../academics/constants";
import { Section } from "../../academics/models/Section";
import { MAX_ROLL_NUMBER } from "../constants";
import { Enrolment } from "../models/Enrolment";
import { EnrolmentChange } from "../models/EnrolmentChange";
import { Student } from "../models/Student";
import { actorRecord, type Actor } from "./actor";

/** One end of the move: a section as it is now. */
interface Place {
  _id: Types.ObjectId;
  name: string;
  capacity?: number | null;
}

/** A student of a section, as the "choose who moves" window lists them. */
export interface SectionStudentDto {
  id: string;
  name: string;
  rollNumber: number | null;
  admissionNumber: string;
}

/** The students studying in a section, by roll number. */
export async function sectionStudents(tenantId: string, sectionId: string): Promise<SectionStudentDto[]> {
  const school = new Types.ObjectId(tenantId);
  const section = await Section.findOne({ _id: sectionId, tenantId: school }).select("academicYearId").lean();
  if (!section) throw ApiError.notFound("Section not found", "SECTION_NOT_FOUND");
  const places = await Enrolment.find({ tenantId: school, academicYearId: section.academicYearId, sectionId: section._id, status: "active" }).select("studentId rollNumber").lean();
  const students = await Student.find({ tenantId: school, _id: { $in: places.map((p) => p.studentId) } }).select("firstName lastName admissionNumber").lean();
  const byId = new Map(students.map((s) => [s._id.toString(), s]));
  return places
    .map((p) => {
      const student = byId.get(p.studentId.toString());
      return { id: p.studentId.toString(), name: `${student?.firstName ?? ""} ${student?.lastName ?? ""}`.trim(), rollNumber: p.rollNumber ?? null, admissionNumber: student?.admissionNumber ?? "" };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Students of a section go to another section of the same class (2026-11-30): all of them when the section is being removed (the ones who
 * study there and the ones who left, so that one brought back later is not left in a section that is gone), or the ones chosen (`only`,
 * studying students) when its seats are being lowered. A roll number is kept when it is free in the new section; a taken one is replaced
 * by the next number after the highest. The new section's seats grow when they would not hold everyone. Each move of a studying student is
 * kept in their history, with the reason.
 *
 * Everything is checked before anything is written; the answer undoes it all if what follows fails (no transactions).
 */
export async function moveSectionStudents(
  tenantId: string,
  actor: Actor,
  place: { classId: Types.ObjectId; className: string; academicYearId: Types.ObjectId },
  from: Place,
  to: Place,
  options: { only?: string[]; reason?: string } = {}
): Promise<{ moved: number; undo: () => Promise<void> }> {
  const school = new Types.ObjectId(tenantId);
  const inSection = (sectionId: Types.ObjectId) => ({ tenantId: school, academicYearId: place.academicYearId, sectionId });
  const [here, staying] = await Promise.all([
    Enrolment.find(inSection(from._id)).select("studentId rollNumber status").sort({ rollNumber: 1, _id: 1 }).lean(),
    Enrolment.find(inSection(to._id)).select("rollNumber status").lean(),
  ]);
  const chosen = options.only ? new Set(options.only) : null;
  const leaving = chosen ? here.filter((e) => e.status === "active" && chosen.has(e.studentId.toString())) : here;
  if (chosen && leaving.length !== chosen.size) {
    throw ApiError.badRequest(`Choose students who study in ${sectionedName(place.className, from.name, 2)}.`, "SECTION_STUDENTS_INVALID", [{ path: "move", message: "Reload and choose the students again" }]);
  }

  const active = leaving.filter((e) => e.status === "active");
  const together = active.length + staying.filter((e) => e.status === "active").length;
  if (together > MAX_SECTION_CAPACITY) {
    throw ApiError.conflict(
      `${sectionedName(place.className, to.name, 2)} would have ${together} students: a section can have at most ${MAX_SECTION_CAPACITY}. Choose another section, or move some students first.`,
      "SECTION_SEATS_TOO_MANY"
    );
  }

  // The roll numbers first: the free ones are kept, then the others are numbered after the highest in use.
  const used = new Set(staying.map((e) => e.rollNumber).filter((n): n is number => typeof n === "number"));
  const rolls = new Map<string, number | null>();
  const taken: typeof leaving = [];
  for (const e of leaving) {
    const roll = e.rollNumber ?? null;
    if (roll !== null && used.has(roll)) taken.push(e);
    else {
      rolls.set(e._id.toString(), roll);
      if (roll !== null) used.add(roll);
    }
  }
  // The lowest number not in use: the numbers in use are few, so this stops within a few steps (a roll number may have 12 digits).
  const lowestFree = () => {
    let n = 1;
    while (used.has(n)) n += 1;
    return n <= MAX_ROLL_NUMBER ? n : null;
  };
  for (const e of taken) {
    const after = Math.max(0, ...used) + 1;
    const roll = after <= MAX_ROLL_NUMBER ? after : lowestFree();
    rolls.set(e._id.toString(), roll);
    if (roll !== null) used.add(roll);
  }

  const done: typeof leaving = [];
  let history: Types.ObjectId[] = [];
  let seatsRaised = false;
  const undo = async () => {
    try {
      if (history.length > 0) await EnrolmentChange.deleteMany({ tenantId: school, _id: { $in: history } });
      for (const e of done) await Enrolment.updateOne({ _id: e._id, tenantId: school }, { $set: { sectionId: from._id, rollNumber: e.rollNumber ?? null } });
      if (seatsRaised) await Section.updateOne({ _id: to._id, tenantId: school }, { $set: { capacity: to.capacity } });
    } catch (err) {
      logger.error("section_move_undo_failed", err, { tenantId, section: from._id.toString() });
    }
  };

  try {
    for (const e of leaving) {
      await Enrolment.updateOne({ _id: e._id, tenantId: school }, { $set: { sectionId: to._id, rollNumber: rolls.get(e._id.toString()) ?? null } });
      done.push(e);
    }
    if (to.capacity != null && together > to.capacity) {
      await Section.updateOne({ _id: to._id, tenantId: school }, { $set: { capacity: together } });
      seatsRaised = true;
    }
    if (active.length > 0) {
      const by = await actorRecord(actor);
      const at = (section: Place, rollNumber: number | null) => ({ classId: place.classId, className: place.className, sectionId: section._id, sectionName: section.name, rollNumber });
      history = (
        await EnrolmentChange.insertMany(
          active.map((e) => ({
            tenantId: school,
            academicYearId: place.academicYearId,
            studentId: e.studentId,
            enrolmentId: e._id,
            kind: "moved",
            from: at(from, e.rollNumber ?? null),
            to: at(to, rolls.get(e._id.toString()) ?? null),
            reason: options.reason ?? `Section ${from.name} removed`,
            by,
          }))
        )
      ).map((c) => c._id as Types.ObjectId);
    }
    return { moved: active.length, undo };
  } catch (err) {
    await undo();
    throw err;
  }
}
