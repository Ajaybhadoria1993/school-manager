import { Types } from "mongoose";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { streamOf } from "../../students/classNumber";
import { Enrolment } from "../../students/models/Enrolment";
import { SubjectChoice } from "../models/SubjectChoice";

/** In another stream (Class 10 to Class 11 Science, Commerce to Science) the subjects are chosen anew. */
export const choosesAnew = (fromClassName: string, toClassName: string): boolean => streamOf(fromClassName)?.toLowerCase() !== streamOf(toClassName)?.toLowerCase();

/** A child sent to another stream once the year runs (Class 10 to 11 Science, when the board's result comes): what was copied for them was the old class's. */
export async function forgetChoices(school: Types.ObjectId, yearId: Types.ObjectId, studentId: Types.ObjectId): Promise<void> {
  await SubjectChoice.deleteOne({ tenantId: school, academicYearId: yearId, studentId });
}

/**
 * Which subjects a child takes goes along into the next year (2026-12-29): Sanskrit chosen in Class 7 is Sanskrit in Class 8, and a
 * subject they do not take is still not theirs. Only for a child who has a place in that year, in a class of the same stream. What is
 * written for them there already stays. The old year keeps its own record. Safe to run twice.
 */
export async function copyChoicesToYear(school: Types.ObjectId, fromYearId: Types.ObjectId, toYearId: Types.ObjectId): Promise<void> {
  const choices = await SubjectChoice.find({ tenantId: school, academicYearId: fromYearId }).select("studentId takes notTaking").lean();
  if (choices.length === 0) return;
  const students = { $in: choices.map((c) => c.studentId) };
  const [before, after, classes] = await Promise.all([
    Enrolment.find({ tenantId: school, academicYearId: fromYearId, studentId: students }).select("studentId classId").lean(),
    Enrolment.find({ tenantId: school, academicYearId: toYearId, studentId: students }).select("studentId classId").lean(),
    SchoolClass.find({ tenantId: school }).select("name").lean(),
  ]);
  const nameOf = new Map(classes.map((c) => [c._id.toString(), c.name]));
  const classIn = (places: typeof before) => new Map(places.map((p) => [p.studentId.toString(), nameOf.get(p.classId.toString())]));
  const [was, now] = [classIn(before), classIn(after)];
  const going = choices.filter((c) => {
    const [from, to] = [was.get(c.studentId.toString()), now.get(c.studentId.toString())];
    return !!from && !!to && !choosesAnew(from, to);
  });
  if (going.length === 0) return;
  await SubjectChoice.bulkWrite(
    going.map((c) => ({
      updateOne: {
        filter: { tenantId: school, academicYearId: toYearId, studentId: c.studentId },
        update: { $setOnInsert: { takes: c.takes, notTaking: c.notTaking } },
        upsert: true,
      },
    }))
  );
}
