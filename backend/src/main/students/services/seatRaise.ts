import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { MAX_SECTION_CAPACITY } from "../../academics/constants";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Section } from "../../academics/models/Section";
import { seatsHeldBySections } from "../../academics/services/seats";
import { Enrolment } from "../models/Enrolment";
import { classSeatsTaken, seatsTaken, type Placement } from "./placement";

/** What raising the seats of a place changed, for the screen to tell the person ("Class 5 now has 45 seats"). */
export interface SeatsChanged {
  classId: string;
  className: string;
  /** The section whose seats were raised; null when it was the class itself (a class with no sections). */
  sectionId: string | null;
  sectionName: string | null;
  sectionCount: number;
  from: number;
  to: number;
  /** The class's seats before and after, when raising a section made the class's seats too few for its sections; otherwise null. */
  classFrom: number | null;
  classTo: number | null;
}

export interface SeatRaise {
  /** Null when nothing needed to change (no limit, or the seats already are `to` or more). */
  changed: SeatsChanged | null;
  /** Puts the seats back as they were, when a later step of the same request fails (there are no transactions, see AdmissionService). */
  undo: () => Promise<void>;
}

const NOTHING: SeatRaise = { changed: null, undo: async () => undefined };

/**
 * Raises the seats of the place a student is being put in to `to`: the section's, or the class's own when it has no sections. A section's
 * seats are part of its class's, so when the section outgrows what the class has, the class's seats grow to hold its sections. Seats are
 * only ever raised here, never lowered. The caller has already checked that `to` leaves room for the student (placement.assertSeat).
 */
export async function raiseSeats(school: Types.ObjectId, academicYearId: Types.ObjectId, placement: Placement, to: number): Promise<SeatRaise> {
  const from = placement.capacity;
  if (from === null || to <= from) return NOTHING;

  if (placement.sectionId === null) {
    await SchoolClass.updateOne({ _id: placement.classId, tenantId: school }, { $set: { capacity: to } });
    return {
      changed: { classId: placement.classId.toString(), className: placement.className, sectionId: null, sectionName: null, sectionCount: 0, from, to, classFrom: null, classTo: null },
      undo: async () => {
        await SchoolClass.updateOne({ _id: placement.classId, tenantId: school }, { $set: { capacity: from } });
      },
    };
  }

  if (to > MAX_SECTION_CAPACITY) {
    throw ApiError.badRequest(`A section can have up to ${MAX_SECTION_CAPACITY} seats.`, "SEATS_TOO_MANY", [
      { path: "raiseSeatsTo", message: `At most ${MAX_SECTION_CAPACITY} seats in a section` },
    ]);
  }
  const sectionId = placement.sectionId;
  await Section.updateOne({ _id: sectionId, tenantId: school }, { $set: { capacity: to } });
  const klass = await SchoolClass.findOne({ _id: placement.classId, tenantId: school }).select("capacity").lean();
  const held = await seatsHeldBySections(school.toString(), placement.classId.toString(), academicYearId);
  const classFrom = klass?.capacity ?? null;
  const classRaised = classFrom !== null && held > classFrom;
  if (classRaised) await SchoolClass.updateOne({ _id: placement.classId, tenantId: school }, { $set: { capacity: held } });
  return {
    changed: {
      classId: placement.classId.toString(),
      className: placement.className,
      sectionId: sectionId.toString(),
      sectionName: placement.sectionName,
      sectionCount: placement.sectionCount,
      from,
      to,
      classFrom: classRaised ? classFrom : null,
      classTo: classRaised ? held : null,
    },
    undo: async () => {
      await Section.updateOne({ _id: sectionId, tenantId: school }, { $set: { capacity: from } });
      if (classRaised) await SchoolClass.updateOne({ _id: placement.classId, tenantId: school }, { $set: { capacity: classFrom } });
    },
  };
}

/**
 * Gives each of these sections as many seats as it has students in that year, when it has more students than seats (a section with no
 * seat limit is left alone), and the class as many as its sections hold together, when they no longer fit in it. Never fewer. For the
 * ways in that take everyone and let the seats follow: a bulk upload that was told to, and the promotion.
 */
export async function fitSections(school: Types.ObjectId, academicYearId: Types.ObjectId, sectionIds: string[]): Promise<SeatsChanged[]> {
  const raised: SeatsChanged[] = [];
  for (const sectionId of sectionIds) {
    const section = await Section.findOne({ _id: sectionId, tenantId: school, academicYearId }).select("classId name capacity").lean();
    if (!section || section.capacity == null) continue;
    const students = await seatsTaken(school, academicYearId, section._id);
    if (students <= section.capacity) continue;
    await Section.updateOne({ _id: section._id, tenantId: school }, { $set: { capacity: students } });

    const klass = await SchoolClass.findOne({ _id: section.classId, tenantId: school }).select("name capacity").lean();
    const held = await seatsHeldBySections(school.toString(), section.classId.toString(), academicYearId);
    const classRaised = !!klass && klass.capacity != null && held > klass.capacity;
    if (classRaised) await SchoolClass.updateOne({ _id: klass._id, tenantId: school }, { $set: { capacity: held } });
    raised.push({
      classId: section.classId.toString(),
      className: klass?.name ?? "",
      sectionId: section._id.toString(),
      sectionName: section.name,
      sectionCount: await Section.countDocuments({ tenantId: school, classId: section.classId, academicYearId }),
      from: section.capacity,
      to: students,
      classFrom: classRaised ? klass.capacity! : null,
      classTo: classRaised ? held : null,
    });
  }
  return raised;
}

/** The same for classes that have no sections: their own seats grow to the students they have. A class with sections grows with them. */
export async function fitClasses(school: Types.ObjectId, academicYearId: Types.ObjectId, classIds: string[]): Promise<SeatsChanged[]> {
  const raised: SeatsChanged[] = [];
  for (const classId of classIds) {
    if (await Section.exists({ tenantId: school, classId, academicYearId })) continue;
    const klass = await SchoolClass.findOne({ _id: classId, tenantId: school }).select("name capacity").lean();
    if (!klass || klass.capacity == null) continue;
    const students = await classSeatsTaken(school, academicYearId, klass._id);
    if (students <= klass.capacity) continue;
    await SchoolClass.updateOne({ _id: klass._id, tenantId: school }, { $set: { capacity: students } });
    raised.push({ classId, className: klass.name, sectionId: null, sectionName: null, sectionCount: 0, from: klass.capacity, to: students, classFrom: null, classTo: null });
  }
  return raised;
}

/** Every section and class of a year that has more students than seats gets the seats for them: a new year, once its students are in. */
export async function fitYear(school: Types.ObjectId, academicYearId: Types.ObjectId): Promise<SeatsChanged[]> {
  const inYear = { tenantId: school, academicYearId, status: "active" as const };
  const sections = await Enrolment.distinct("sectionId", { ...inYear, sectionId: { $ne: null } });
  const classes = await Enrolment.distinct("classId", { ...inYear, sectionId: null });
  return [...(await fitSections(school, academicYearId, sections.map(String))), ...(await fitClasses(school, academicYearId, classes.map(String)))];
}
