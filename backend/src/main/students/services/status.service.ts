import { Types } from "mongoose";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { PhotoService } from "../../documents/services/photo.service";
import { rupees } from "../../fees/services/accountCalc";
import { FeeLeavingService, type LeftDues } from "../../fees/services/leaving.service";
import { Enrolment } from "../models/Enrolment";
import { EnrolmentChange, type ITransferSchool } from "../models/EnrolmentChange";
import { Guardian } from "../models/Guardian";
import { Student, type IStudent } from "../models/Student";
import { StudentStatusLog, type StatusAction } from "../models/StudentStatusLog";
import type { ListInactiveQuery } from "../schemas/students.schemas";
import { actorRecord, type Actor, type ActorRecord } from "./actor";
import { ApiError } from "../../../utils/ApiError";
import { day, escapeRegex, fullName, placesOf, placeTitle, STUDENT_NOT_FOUND, type StudentDetailDto } from "./shared";
import { StudentService } from "./student.service";
import { nextRollNumberIn, resolvePlacement, seatsFull, seatsTakenIn } from "./placement";
import { assertNotActiveElsewhere, parentMobilesOf } from "./oneSchool";
import { planRelations, type RelationAnswer } from "./relatives";

/** Who is doing it, as the session knows them (the name is read here, from their account). */
export type StatusActor = Actor;

/** An inactive student, with what is needed to recognise them and to see who made them inactive, when and why. */
export interface InactiveStudentDto {
  id: string;
  name: string;
  gender: IStudent["gender"];
  admissionNumber: string;
  dateOfBirth: string | null;
  className: string | null;
  sectionName: string | null;
  sectionCount: number;
  /** For one with no place in the running year (they left when it began, or before): the last class they studied in, and the year. */
  last: { className: string; sectionName: string | null; sectionCount: number; year: string } | null;
  rollNumber: number | null;
  /** An active student of the same class (and section) who has `rollNumber` now (given by hand while this one is away); null when it is free. */
  rollNumberTakenBy: string | null;
  parentName: string | null;
  parentMobile: string | null;
  reason: string | null;
  /** The transfer certificate details, when the student left for another school. */
  transfer: ITransferSchool | null;
  /** What they owed when the school admin let them leave with fees due, and why. */
  dues: { amount: number; reason: string } | null;
  inactiveAt: string;
  inactiveBy: { name: string; role: string };
}

export interface InactivePage {
  items: InactiveStudentDto[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

type By = ActorRecord;
type Places = Awaited<ReturnType<typeof placesOf>>;

const uniqueIds = (ids: string[]) => [...new Set(ids)].map((id) => new Types.ObjectId(id));

/**
 * Active and inactive students. A student who leaves (or was admitted by mistake) is made **inactive**: kept whole (`status`
 * `inactive`, and their enrolments too), out of every list, seat count, export, sibling list and search, and active again with one click
 * when they return. Nothing here deletes a student, ever. Every action says how many were done and how many were skipped (not found,
 * another school's, or not in the right state), and never fails the whole request for one of them. Each is written to
 * StudentStatusLog with who did it, when and why.
 */
export class StudentStatusService {
  /** The class and section each of these students has this year (the log must say who the student was). */
  private static async placesFor(school: Types.ObjectId, studentIds: Types.ObjectId[], inYear?: Types.ObjectId): Promise<{ yearId: Types.ObjectId | null; places: Places }> {
    const year = inYear ? { _id: inYear } : await AcademicYear.findOne({ tenantId: school, status: "active" }).select("_id").lean();
    return { yearId: year?._id ?? null, places: await placesOf(school, year?._id ?? null, studentIds) };
  }

  private static async log(
    school: Types.ObjectId,
    action: StatusAction,
    by: By,
    reason: string | null,
    students: Pick<IStudent, "_id" | "firstName" | "lastName" | "admissionNumber">[],
    places: Places
  ) {
    if (students.length === 0) return;
    await StudentStatusLog.insertMany(
      students.map((s) => ({
        tenantId: school,
        action,
        studentId: s._id,
        name: fullName(s),
        admissionNumber: s.admissionNumber,
        className: places.get(s._id.toString())?.className ?? null,
        sectionName: places.get(s._id.toString())?.sectionName ?? null,
        reason,
        by,
      }))
    );
  }

  /** Makes active students inactive. Their roll number is freed (kept on the student, to give back); their seat is free again. */
  static async deactivate(
    tenantId: string,
    actor: StatusActor,
    ids: string[],
    reason: string | null,
    transfer: ITransferSchool | null = null,
    /** The year their place is read from (and its roll number freed in); the running year when not given. */
    inYear?: Types.ObjectId,
    /** Students the school admin let go with fees due (`FeeLeavingService.check`, asked first by whoever calls this for a person). */
    dues?: LeftDues
  ): Promise<{ deactivated: number; skipped: number }> {
    const school = new Types.ObjectId(tenantId);
    const wanted = uniqueIds(ids);
    const students = await Student.find({ tenantId: school, _id: { $in: wanted }, status: "active" }).lean();
    const { yearId, places } = await StudentStatusService.placesFor(school, students.map((s) => s._id), inYear);
    const by = await actorRecord(actor);
    const at = new Date();

    const moved: typeof students = [];
    await Promise.all(
      students.map(async (s) => {
        const roll = places.get(s._id.toString())?.rollNumber ?? null;
        // The condition is the last word when two people press at the same moment: only the first one counts.
        const done = await Student.updateOne({ _id: s._id, tenantId: school, status: "active" }, { $set: { status: "inactive", inactive: { at, by, reason, rollNumber: roll, transfer, dues: dues?.get(s._id.toString()) ?? null } } });
        if (done.modifiedCount === 0) return;
        moved.push(s);
        await Enrolment.updateMany({ tenantId: school, studentId: s._id, status: "active" }, { $set: { status: "inactive" } });
        if (yearId) await Enrolment.updateOne({ tenantId: school, studentId: s._id, academicYearId: yearId }, { $set: { rollNumber: null } });
        const was = places.get(s._id.toString());
        if (transfer && yearId && was) {
          // A transfer to another school stays in the student's history: where they were, who let them go, when, and the certificate.
          await EnrolmentChange.create({
            tenantId: school,
            academicYearId: yearId,
            studentId: s._id,
            enrolmentId: new Types.ObjectId(was.enrolmentId),
            kind: "transferred_out",
            from: { classId: new Types.ObjectId(was.classId), className: was.className, sectionId: was.sectionId ? new Types.ObjectId(was.sectionId) : null, sectionName: was.sectionName, rollNumber: was.rollNumber },
            to: null,
            reason,
            school: transfer,
            by,
          });
        }
      })
    );
    await StudentStatusService.log(school, "deactivated", by, reason, moved.filter((s) => !dues?.has(s._id.toString())), places);
    // One who left with fees due: the record says how much and why, beside the reason.
    for (const s of moved) {
      const left = dues?.get(s._id.toString());
      if (!left) continue;
      await StudentStatusService.log(school, "deactivated", by, [reason, `Left with ${rupees(left.amount)} of fees due: ${left.reason}`].filter(Boolean).join(". "), [s], places);
    }
    return { deactivated: moved.length, skipped: wanted.length - moved.length };
  }

  /**
   * A student leaves for another school: they become inactive (nothing is deleted) with the new school's name and the transfer certificate
   * kept on them and in their history. One student at a time (the certificate is theirs). 404 when they are not an active student of this school.
   */
  static async transferOut(tenantId: string, actor: StatusActor, id: string, input: ITransferSchool, dues?: LeftDues): Promise<StudentDetailDto> {
    const transfer: ITransferSchool = { schoolName: input.schoolName, tcNumber: input.tcNumber, tcDate: input.tcDate, remarks: input.remarks };
    const done = await StudentStatusService.deactivate(tenantId, actor, [id], `Transferred to ${input.schoolName}`, transfer, undefined, dues);
    if (done.deactivated === 0) throw STUDENT_NOT_FOUND();
    return StudentService.get(tenantId, id);
  }

  /**
   * Who has each inactive student's kept roll number now, by student id (an active student of the same place in the running year, given
   * it by hand while they are away). Two reads for the whole page.
   */
  private static async rollHolders(
    school: Types.ObjectId,
    yearId: Types.ObjectId,
    students: Pick<IStudent, "_id" | "inactive">[],
    places: Places
  ): Promise<Map<string, string>> {
    const wanted = students.flatMap((s) => {
      const place = places.get(s._id.toString());
      const roll = s.inactive?.rollNumber;
      if (!place || roll === null || roll === undefined) return [];
      return [{ id: s._id.toString(), classId: place.classId, sectionId: place.sectionId, roll }];
    });
    if (wanted.length === 0) return new Map();
    const holders = await Enrolment.find({
      tenantId: school,
      academicYearId: yearId,
      status: "active",
      $or: wanted.map((w) => ({ classId: new Types.ObjectId(w.classId), sectionId: w.sectionId ? new Types.ObjectId(w.sectionId) : null, rollNumber: w.roll })),
    })
      .select("studentId classId sectionId rollNumber")
      .lean();
    if (holders.length === 0) return new Map();
    const names = new Map((await Student.find({ tenantId: school, _id: { $in: holders.map((h) => h.studentId) } }).select("firstName lastName").lean()).map((x) => [x._id.toString(), fullName(x)]));
    const at = (classId: string, sectionId: string | null, roll: number) => `${classId}:${sectionId ?? ""}:${roll}`;
    const byPlace = new Map(holders.map((h) => [at(h.classId.toString(), h.sectionId ? h.sectionId.toString() : null, h.rollNumber as number), names.get(h.studentId.toString()) ?? "Another student"]));
    const out = new Map<string, string>();
    for (const w of wanted) {
      const who = byPlace.get(at(w.classId, w.sectionId, w.roll));
      if (who) out.set(w.id, who);
    }
    return out;
  }

  /** The last class of each of these students, by student id: their place in the latest year they have one in. */
  private static async lastPlaces(school: Types.ObjectId, studentIds: Types.ObjectId[]): Promise<Map<string, NonNullable<InactiveStudentDto["last"]>>> {
    const out = new Map<string, NonNullable<InactiveStudentDto["last"]>>();
    if (studentIds.length === 0) return out;
    const yearIds = await Enrolment.distinct("academicYearId", { tenantId: school, studentId: { $in: studentIds } });
    const years = await AcademicYear.find({ tenantId: school, _id: { $in: yearIds }, status: "closed" }).sort({ startDate: -1 }).select("name").lean();
    for (const year of years) {
      const left = studentIds.filter((id) => !out.has(id.toString()));
      if (left.length === 0) break;
      for (const [id, p] of await placesOf(school, year._id, left)) {
        out.set(id, { className: p.className, sectionName: p.sectionName, sectionCount: p.sectionCount, year: year.name });
      }
    }
    return out;
  }

  /** The inactive students, the most recently made inactive first. */
  static async list(tenantId: string, query: ListInactiveQuery): Promise<InactivePage> {
    const school = new Types.ObjectId(tenantId);
    const filter: Record<string, unknown> = { tenantId: school, status: "inactive" };
    if (query.q) {
      filter.$or = [
        { nameKey: { $regex: escapeRegex(query.q.toLowerCase().replace(/\s+/g, " ")) } },
        { admissionNumber: { $regex: escapeRegex(query.q.toUpperCase().replace(/\s+/g, "")) } },
      ];
    }
    const [total, students] = await Promise.all([
      Student.countDocuments(filter),
      Student.find(filter)
        .sort({ nameKey: 1, _id: 1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit)
        .lean(),
    ]);
    const { yearId, places } = await StudentStatusService.placesFor(school, students.map((s) => s._id));
    const takenBy = yearId ? await StudentStatusService.rollHolders(school, yearId, students, places) : new Map<string, string>();
    const last = await StudentStatusService.lastPlaces(school, students.map((s) => s._id).filter((id) => !places.has(id.toString())));
    const primaryIds = students.flatMap((s) => s.guardians.filter((g) => g.isPrimary).map((g) => g.guardianId));
    const parents = new Map((await Guardian.find({ tenantId: school, _id: { $in: primaryIds } }).select("name mobile").lean()).map((g) => [g._id.toString(), g]));
    const photos = await PhotoService.manyOf(school, students.map((s) => s._id));

    return {
      items: students.map((s) => {
        const place = places.get(s._id.toString());
        const primaryLink = s.guardians.find((g) => g.isPrimary);
        const shared = parents.get(primaryLink?.guardianId.toString() ?? "");
        const parent = shared ? { ...shared, name: primaryLink?.name || shared.name } : undefined;
        return {
          id: s._id.toString(),
          name: fullName(s),
          gender: s.gender,
          photo: photos.get(s._id.toString()) ?? null,
          admissionNumber: s.admissionNumber,
          dateOfBirth: s.dateOfBirth ? day(s.dateOfBirth) : null,
          className: place?.className ?? null,
          sectionName: place?.sectionName ?? null,
          sectionCount: place?.sectionCount ?? 0,
          last: last.get(s._id.toString()) ?? null,
          rollNumber: s.inactive?.rollNumber ?? null,
          rollNumberTakenBy: takenBy.get(s._id.toString()) ?? null,
          parentName: parent?.name ?? null,
          parentMobile: parent?.mobile ?? null,
          reason: s.inactive?.reason ?? null,
          transfer: s.inactive?.transfer ?? null,
          dues: s.inactive?.dues ? { amount: s.inactive.dues.amount, reason: s.inactive.dues.reason } : null,
          inactiveAt: (s.inactive?.at ?? s.updatedAt).toISOString(),
          inactiveBy: { name: s.inactive?.by.name ?? "Unknown", role: s.inactive?.by.role ?? "" },
        };
      }),
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
  }

  /**
   * The roll number each returning student comes back with (by student id): the answer given in `answers`, else the number they kept. A
   * kept number another student has now (given by hand while they were away), or that two returning students share, is asked: 409
   * ROLL_NUMBER_NEEDED with, for each, who has it and the next number in the pattern of their section. An answer that is taken too is
   * refused (409 ROLL_NUMBER_TAKEN). Reads only.
   */
  private static async planRollNumbers(
    school: Types.ObjectId,
    yearId: Types.ObjectId,
    students: Pick<IStudent, "_id" | "firstName" | "lastName" | "inactive">[],
    places: Places,
    answers: { studentId: string; rollNumber: number }[]
  ): Promise<Map<string, number>> {
    const answered = new Map(answers.map((a) => [a.studentId, a.rollNumber]));
    const chosen = new Map<string, number>();
    const claimed = new Map<string, string>();
    const needs: { studentId: string; name: string; rollNumber: number; place: string; takenBy: string; nextRollNumber: number | null }[] = [];
    const comingBack = students.map((s) => s._id);
    // Numbers already suggested to others of this request in the same place, so two are never offered the same one.
    const offered = new Map<string, number[]>();

    for (const s of students) {
      const id = s._id.toString();
      const place = places.get(id);
      const answer = answered.get(id);
      const want = answer ?? s.inactive?.rollNumber ?? null;
      if (!place || want === null || want === undefined) continue;
      const where = { classId: new Types.ObjectId(place.classId), sectionId: place.sectionId ? new Types.ObjectId(place.sectionId) : null };
      const title = placeTitle(place.className, place.sectionName, place.sectionCount);
      const key = `${place.classId}:${place.sectionId ?? ""}`;
      const holder = await Enrolment.findOne({ tenantId: school, academicYearId: yearId, ...where, rollNumber: want, status: "active", studentId: { $ne: s._id } })
        .select("studentId")
        .lean();
      const twin = claimed.get(`${key}:${want}`);
      if (!holder && !twin) {
        claimed.set(`${key}:${want}`, id);
        chosen.set(id, want);
        continue;
      }
      if (answer !== undefined) {
        throw ApiError.conflict(`Roll number ${want} is already used in ${title}.`, "ROLL_NUMBER_TAKEN", [
          { path: "rollNumber", studentId: id, message: `Roll number ${want} is already used in ${title}` },
        ]);
      }
      const other = holder ? await Student.findOne({ tenantId: school, _id: holder.studentId }).select("firstName lastName").lean() : null;
      const twinStudent = twin ? students.find((x) => x._id.toString() === twin) : undefined;
      const takenBy = other ? fullName(other) : twinStudent ? fullName(twinStudent) : "another student";
      const extra = [...claimed.keys()].filter((k) => k.startsWith(`${key}:`)).map((k) => Number(k.slice(key.length + 1)));
      const next = await nextRollNumberIn(school, yearId, where, comingBack, [...extra, ...(offered.get(key) ?? [])]);
      if (next !== null) offered.set(key, [...(offered.get(key) ?? []), next]);
      needs.push({ studentId: id, name: fullName(s), rollNumber: want, place: title, takenBy, nextRollNumber: next });
    }
    if (needs.length > 0) {
      const first = needs[0];
      throw ApiError.conflict(`Roll number ${first.rollNumber} of ${first.place} is now ${first.takenBy}'s: give ${first.name} a new roll number.`, "ROLL_NUMBER_NEEDED", needs);
    }
    return chosen;
  }

  /**
   * Makes inactive students active again, where they were, with their roll number. While they were away their number was free, and the
   * school may have given it to a new student by hand (2026-12-27, owner): then nobody is changed and the answer is 409 ROLL_NUMBER_NEEDED
   * naming each such student, who has their number now, and the next number in their section's pattern; `rollNumbers` gives the new ones,
   * and they come back with those. A student who has no place in the running year (they left in an earlier year) needs one: `placement`
   * (a class and section of this year) puts them there; without it they are left as they are and counted in `needsPlacement`.
   */
  static async reactivate(
    tenantId: string,
    actor: StatusActor,
    ids: string[],
    placement?: { classId: string; sectionId?: string | null },
    relations: RelationAnswer[] = [],
    rollNumbers: { studentId: string; rollNumber: number }[] = []
  ): Promise<{ reactivated: number; skipped: number; rollNumbersLost: number; needsPlacement?: number }> {
    const school = new Types.ObjectId(tenantId);
    const wanted = uniqueIds(ids);
    const found = await Student.find({ tenantId: school, _id: { $in: wanted }, status: "inactive" }).lean();
    const { yearId, places } = await StudentStatusService.placesFor(school, found.map((s) => s._id));
    const by = await actorRecord(actor);

    // Who already has a place in the running year (the usual case), and who needs a new one.
    const has = new Set(
      yearId ? (await Enrolment.find({ tenantId: school, academicYearId: yearId, studentId: { $in: found.map((s) => s._id) } }).select("studentId").lean()).map((e) => e.studentId.toString()) : []
    );
    const homeless = yearId ? found.filter((s) => !has.has(s._id.toString())) : [];
    let seat: Awaited<ReturnType<typeof resolvePlacement>> | null = null;
    if (homeless.length > 0 && placement && yearId) {
      // Checked before anyone is changed: a wrong or full section refuses the whole request.
      seat = await resolvePlacement(school, yearId, placement.classId, placement.sectionId);
      if (seat.capacity !== null) {
        const taken = await seatsTakenIn(school, yearId, seat);
        if (taken + homeless.length > seat.capacity) throw seatsFull(seat, taken);
      }
    }
    const students = seat ? found : found.filter((s) => !homeless.includes(s));
    // Nobody is changed when one of them is active in another school by now.
    for (const s of students) {
      await assertNotActiveElsewhere(school, { ...s, parentMobiles: await parentMobilesOf(school, s.guardians) }, fullName(s));
    }
    // Their roll numbers, before anyone is changed (and before the relations, so the window asks the number first).
    const rolls = yearId ? await StudentStatusService.planRollNumbers(school, yearId, students.filter((s) => has.has(s._id.toString())), places, rollNumbers) : new Map<string, number>();
    // And a parent's number two students share is shared only by relatives.
    const saveRelations = await planRelations(school, students, relations);
    const needsPlacement = seat ? 0 : homeless.length;

    const back: typeof students = [];
    let rollNumbersLost = 0;
    await Promise.all(
      students.map(async (s) => {
        const done = await Student.updateOne({ _id: s._id, tenantId: school, status: "inactive" }, { $set: { status: "active", inactive: null } });
        if (done.modifiedCount === 0) return;
        back.push(s);
        if (seat && yearId && !has.has(s._id.toString())) {
          // They left in an earlier year: this year's place is a new enrolment (the old ones stay as they were).
          await Enrolment.create({ tenantId: school, studentId: s._id, academicYearId: yearId, classId: seat.classId, sectionId: seat.sectionId, rollNumber: null, status: "active", enrolledAt: new Date() });
          return;
        }
        await Enrolment.updateMany({ tenantId: school, studentId: s._id, status: "inactive" }, { $set: { status: "active" } });
        const roll = rolls.get(s._id.toString()) ?? null;
        if (roll === null || !yearId) return;
        const own = await Enrolment.findOne({ tenantId: school, studentId: s._id, academicYearId: yearId }).select("_id").lean();
        if (!own) return;
        try {
          // The unique index on roll numbers settles it when someone has the number (or takes it at this very moment).
          await Enrolment.updateOne({ tenantId: school, _id: own._id }, { $set: { rollNumber: roll } });
        } catch {
          // Only when someone took the number in the very moment between the check and this.
          rollNumbersLost += 1;
        }
      })
    );
    await saveRelations();
    await StudentStatusService.log(school, "reactivated", by, null, back, places);
    // A final fee set when they left gives way to the class's fees again.
    await FeeLeavingService.comeBack(school, back.map((s) => s._id));
    return { reactivated: back.length, skipped: wanted.length - back.length - needsPlacement, rollNumbersLost, ...(needsPlacement > 0 ? { needsPlacement } : {}) };
  }
}
