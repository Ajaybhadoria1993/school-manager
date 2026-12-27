import { Types } from "mongoose";
import { Section } from "../../academics/models/Section";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { isViewing } from "../../academics/services/viewedYear";
import { MAX_ROLL_NUMBER } from "../constants";
import { Enrolment } from "../models/Enrolment";
import { Student } from "../models/Student";
import { nextRollInPattern } from "../rollPattern";
import { keptRollNumbers } from "./placement";

/** How full one section of the current year is. `seatsLeft` is null for a section with no seat limit. */
export interface SectionLoadDto {
  sectionId: string;
  classId: string;
  capacity: number | null;
  enrolled: number;
  seatsLeft: number | null;
  /** The next roll number in the way this section numbers its students (`nextRollInPattern`; 1 when none is given yet), never one taken; null past the last (12 digits). */
  nextRollNumber: number | null;
}

/** How full the school is this year: per section (the admission form's "seats left"), per class, and in all (the list's tiles). */
export interface CapacityDto {
  academicYear: { id: string; name: string } | null;
  sections: SectionLoadDto[];
  /**
   * Every class that has students this year, with or without sections. `nextRollNumber` is for the students who sit in the class as a
   * whole (a class without sections), in the way that class numbers them, 1 when none is given yet.
   */
  classes: { classId: string; enrolled: number; nextRollNumber: number | null }[];
  totals: {
    students: number;
    /** The seats of the sections that have a limit. */
    seats: number;
    /** Free seats in those sections (a section over its limit counts as 0, not as minus). */
    seatsLeft: number;
    fullSections: number;
    /** Of the students on the list, those admitted on a day of this year (the "New admissions" tab). */
    newAdmissions: number;
    /** Every student of the school who is inactive (left, or taken out): the "Inactive" tab. Not about the year. */
    inactive: number;
  };
}

/** Every enrolment of one section (or class as a whole) this year: its roll number, its student, and whether they sit there now. */
type UsedRoll = { r?: number | null; s: Types.ObjectId; on: boolean };

/**
 * The next roll number of one section (or class as a whole): the pattern of the students sitting there, past every number taken there
 * and past the numbers inactive students keep to come back to (`kept`; one may still be given to a new student by hand).
 */
const nextRoll = (rolls: UsedRoll[] | undefined, kept: Map<string, number>) =>
  nextRollInPattern(
    (rolls ?? []).filter((x) => x.on).map((x) => x.r),
    (rolls ?? []).map((x) => (x.on ? x.r : (kept.get(x.s.toString()) ?? x.r))),
    MAX_ROLL_NUMBER
  );

export class CapacityService {
  static async summary(tenantId: string): Promise<CapacityDto> {
    const school = new Types.ObjectId(tenantId);
    const year = await AcademicYearService.shownYear(school);
    if (!year) return { academicYear: null, sections: [], classes: [], totals: { students: 0, seats: 0, seatsLeft: 0, fullSections: 0, newAdmissions: 0, inactive: 0 } };

    // Who sits there now: in the running year the active ones, in a closed year being looked at everyone (the rule of `seatedIn`).
    const viewing = isViewing(year._id);
    const seatedMatch = viewing ? {} : { status: "active" };
    const seated = viewing ? true : { $eq: ["$status", "active"] };
    const [sections, counts, fresh, inactive] = await Promise.all([
      Section.find({ tenantId: school, academicYearId: year._id }).select("classId capacity").lean(),
      // One pass: how many sit in each section (or class as a whole), and every roll number used there this year (those of students who
      // left too: the database keeps a number once in a section and year), each marked whether its student sits there now.
      Enrolment.aggregate<{ _id: { classId: Types.ObjectId; sectionId: Types.ObjectId | null }; n: number; rolls: UsedRoll[] }>([
        { $match: { tenantId: school, academicYearId: year._id } },
        {
          $group: {
            _id: { classId: "$classId", sectionId: "$sectionId" },
            n: { $sum: { $cond: [seated, 1, 0] } },
            rolls: { $push: { r: "$rollNumber", s: "$studentId", on: seated } },
          },
        },
      ]),
      // How many of them were admitted on a day of this year.
      Enrolment.aggregate<{ n: number }>([
        { $match: { tenantId: school, academicYearId: year._id, ...seatedMatch } },
        {
          $lookup: {
            from: Student.collection.name,
            let: { id: "$studentId" },
            pipeline: [
              { $match: { tenantId: school, admissionDate: { $gte: year.startDate, $lte: year.endDate }, $expr: { $eq: ["$_id", "$$id"] } } },
              { $project: { _id: 1 } },
            ],
            as: "admitted",
          },
        },
        { $match: { "admitted.0": { $exists: true } } },
        { $count: "n" },
      ]),
      Student.countDocuments({ tenantId: school, status: "inactive" }),
    ]);

    const bySection = new Map<string, { n: number; rolls: UsedRoll[] }>();
    const byClass = new Map<string, number>();
    const wholeClassRolls = new Map<string, UsedRoll[]>();
    for (const c of counts) {
      if (c._id.sectionId) bySection.set(c._id.sectionId.toString(), { n: c.n, rolls: c.rolls });
      else wholeClassRolls.set(c._id.classId.toString(), c.rolls);
      // A class is listed while someone sits in it (a group of only students who left gives just its used roll numbers).
      if (c.n > 0) byClass.set(c._id.classId.toString(), (byClass.get(c._id.classId.toString()) ?? 0) + c.n);
    }
    // The numbers the inactive students of this year keep, to come back to.
    const kept = await keptRollNumbers(school, counts.flatMap((c) => c.rolls.filter((x) => !x.on).map((x) => x.s)));

    const loads: SectionLoadDto[] = sections.map((s) => {
      const here = bySection.get(s._id.toString());
      const enrolled = here?.n ?? 0;
      const capacity = s.capacity ?? null;
      return {
        sectionId: s._id.toString(),
        classId: s.classId.toString(),
        capacity,
        enrolled,
        seatsLeft: capacity === null ? null : Math.max(0, capacity - enrolled),
        nextRollNumber: nextRoll(here?.rolls, kept),
      };
    });
    const limited = loads.filter((l) => l.capacity !== null);

    return {
      academicYear: { id: year._id.toString(), name: year.name },
      sections: loads,
      classes: [...byClass].map(([classId, enrolled]) => ({ classId, enrolled, nextRollNumber: nextRoll(wholeClassRolls.get(classId), kept) })),
      totals: {
        students: counts.reduce((sum, c) => sum + c.n, 0),
        seats: limited.reduce((sum, l) => sum + (l.capacity ?? 0), 0),
        seatsLeft: limited.reduce((sum, l) => sum + (l.seatsLeft ?? 0), 0),
        fullSections: limited.filter((l) => l.seatsLeft === 0).length,
        newAdmissions: fresh[0]?.n ?? 0,
        inactive,
      },
    };
  }
}
