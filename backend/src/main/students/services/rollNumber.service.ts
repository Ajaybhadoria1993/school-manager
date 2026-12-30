import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { isDuplicateKey } from "../../academics/services/shared";
import { MAX_ROLL_NUMBER, type RollOrder } from "../constants";
import { Enrolment } from "../models/Enrolment";
import { Student } from "../models/Student";
import { nextRollInPattern } from "../rollPattern";
import type { GiveRollNumbersInput } from "../schemas/students.schemas";
import { keptRollNumbers } from "./placement";
import { fullName } from "./shared";

/** One student of a section, as far as their roll number goes. */
interface Seat {
  enrolmentId: Types.ObjectId;
  studentId: Types.ObjectId;
  was: number | null;
  name: string;
  gender: string;
  admissionNumber: string;
}

const byText = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
const FIRST: Partial<Record<RollOrder, string>> = { girls: "Female", boys: "Male" };

/** The order the numbers are given in: A to Z, the girls (or the boys) before the others, or by admission number. */
function inOrder(seats: Seat[], order: RollOrder): Seat[] {
  const later = (s: Seat) => (FIRST[order] && s.gender !== FIRST[order] ? 1 : 0);
  return [...seats].sort((a, b) => (order === "admission" ? byText(a.admissionNumber, b.admissionNumber) : later(a) - later(b)) || byText(a.name, b.name) || byText(a.admissionNumber, b.admissionNumber));
}

/** A new year starts with no roll numbers (2026-12-29): they are given to the whole school, or to a class, in one go. */
export class RollNumberService {
  /**
   * Gives the students of the running year their roll numbers, section by section (a class without sections as one). Everyone: 1, 2, 3... in
   * the order asked for, whatever number they had. `onlyMissing`: who has a number keeps it, the others go on after it the way the section
   * is numbered (`nextRollInPattern`), past the numbers kept for students who left. A section whose numbers cannot be written keeps the ones it had.
   */
  static async give(tenantId: string, input: GiveRollNumbersInput): Promise<{ updated: number; classes: number }> {
    const school = new Types.ObjectId(tenantId);
    const year = await AcademicYear.findOne({ tenantId: school, status: "active" }).select("_id").lean();
    if (!year) throw ApiError.conflict("Your school has no running academic year yet.", "NO_ACTIVE_YEAR");
    if (input.classId && !(await SchoolClass.exists({ _id: input.classId, tenantId: school }))) {
      throw ApiError.badRequest("Choose a class of your school.", "CLASS_NOT_FOUND", [{ path: "classId", message: "Choose a class of your school" }]);
    }
    const all = await Enrolment.find({ tenantId: school, academicYearId: year._id, ...(input.classId ? { classId: input.classId } : {}) })
      .select("studentId classId sectionId rollNumber status")
      .lean();
    const here = all.filter((e) => e.status === "active");
    const [students, kept] = await Promise.all([
      Student.find({ tenantId: school, _id: { $in: here.map((e) => e.studentId) }, status: "active" }).select("firstName lastName gender admissionNumber").lean(),
      keptRollNumbers(school, all.filter((e) => e.status !== "active").map((e) => e.studentId)),
    ]);
    const studentOf = new Map(students.map((s) => [s._id.toString(), s]));

    const sections = new Map<string, { seats: Seat[]; held: number[]; kept: number[] }>();
    for (const e of all) {
      const key = `${e.classId.toString()}:${String(e.sectionId ?? "")}`;
      const section = sections.get(key) ?? { seats: [], held: [], kept: [] };
      sections.set(key, section);
      const s = studentOf.get(e.studentId.toString());
      if (e.status === "active" && s) {
        section.seats.push({ enrolmentId: e._id, studentId: e.studentId, was: e.rollNumber ?? null, name: fullName(s), gender: s.gender ?? "", admissionNumber: s.admissionNumber });
      } else {
        // A number on a place nobody sits in is still taken: the database holds one number once.
        if (typeof e.rollNumber === "number") section.held.push(e.rollNumber);
        const away = kept.get(e.studentId.toString());
        if (away !== undefined) section.kept.push(away);
      }
    }

    let updated = 0;
    const classes = new Set<string>();
    for (const [key, section] of sections) {
      const given = RollNumberService.numbers(section, input);
      const changed = section.seats.filter((s) => given.has(s) && given.get(s) !== s.was).map((s) => ({ ...s, roll: given.get(s)! }));
      if (changed.length === 0) continue;
      await RollNumberService.write(school, changed);
      updated += changed.length;
      classes.add(key.split(":")[0]);
    }
    return { updated, classes: classes.size };
  }

  /** The number each student of a section gets; one who keeps theirs is not in the answer. */
  private static numbers(section: { seats: Seat[]; held: number[]; kept: number[] }, input: GiveRollNumbersInput): Map<Seat, number> {
    const given = new Map<Seat, number>();
    if (!input.onlyMissing) {
      const held = new Set(section.held);
      let next = 1;
      for (const seat of inOrder(section.seats, input.order)) {
        while (held.has(next)) next += 1;
        given.set(seat, next);
        next += 1;
      }
      return given;
    }
    const rolls = section.seats.flatMap((s) => (s.was === null ? [] : [s.was]));
    const taken = [...rolls, ...section.held, ...section.kept];
    for (const seat of inOrder(section.seats.filter((s) => s.was === null), input.order)) {
      const next = nextRollInPattern(rolls, taken, MAX_ROLL_NUMBER);
      if (next === null) break;
      given.set(seat, next);
      rolls.push(next);
      taken.push(next);
    }
    return given;
  }

  /** A number is held by one student at a time, so the old ones go first. When a new one cannot be written, the section has its old ones again. */
  private static async write(school: Types.ObjectId, changed: (Seat & { roll: number })[]): Promise<void> {
    const clear = () => Enrolment.updateMany({ tenantId: school, _id: { $in: changed.map((s) => s.enrolmentId) } }, { $set: { rollNumber: null } });
    const put = (rows: { id: Types.ObjectId; roll: number }[]) =>
      rows.length > 0 ? Enrolment.bulkWrite(rows.map((r) => ({ updateOne: { filter: { _id: r.id, tenantId: school }, update: { $set: { rollNumber: r.roll } } } }))) : null;
    await clear();
    try {
      await put(changed.map((s) => ({ id: s.enrolmentId, roll: s.roll })));
    } catch (err) {
      await clear();
      await put(changed.flatMap((s) => (s.was === null ? [] : [{ id: s.enrolmentId, roll: s.was }])));
      if (isDuplicateKey(err)) throw ApiError.conflict("One of these roll numbers was just given to another student. Please try again.", "ROLL_NUMBER_TAKEN");
      throw err;
    }
  }
}
