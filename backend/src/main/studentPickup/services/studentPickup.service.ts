import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { indiaNow } from "../../../utils/clock";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Section } from "../../academics/models/Section";
import { pictureType } from "../../onboarding/services/onboarding.service";
import { StudentPickup } from "../models/StudentPickup";
import { Enrolment } from "../../students/models/Enrolment";
import { Student } from "../../students/models/Student";
import { StudentService } from "../../students/services/student.service";
import { User } from "../../users/models/User";
import type { ListStudentsQuery } from "../../students/schemas/students.schemas";
import type { PickupRegisterQuery, PickupStudentsQuery, ReleaseStudentInput } from "../schemas/studentPickup.schemas";
import { fileBytes, withKeptFiles } from "../../storage/storedFiles";
import { Guardian } from "../../students/models/Guardian";
import { parentNameOf } from "../../students/services/shared";
import { PhotoService } from "../../documents/services/photo.service";
import { ParentPhotoService } from "../../documents/services/parentPhoto.service";
import { Notify } from "../../notifications/services/events";
import { clock12 } from "../../timetable/time";

const missingStudent = () => ApiError.notFound("This active student is not in the current academic year.", "PICKUP_STUDENT_NOT_FOUND");
const noYear = () => ApiError.conflict("Set up the school's current academic year before recording pickups.", "NO_ACTIVE_YEAR");
const safeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `sectionCount`: how many sections the class has that year (one: the section is not named, `sectionedName`). */
function recordDto(row: any, sectionCount: number) {
  return {
    id: row._id.toString(),
    studentId: row.studentId.toString(),
    academicYearId: row.academicYearId.toString(),
    academicYearName: row.academicYearName,
    studentName: row.studentName,
    admissionNumber: row.admissionNumber,
    classId: row.classId.toString(),
    className: row.className,
    sectionId: row.sectionId?.toString() ?? null,
    sectionName: row.sectionName ?? null,
    sectionCount,
    rollNumber: row.rollNumber ?? null,
    pickupDate: row.pickupDate,
    pickedUpByName: row.pickedUpByName,
    relation: row.relation,
    /** One of the child's own parents came (2026-12-27). */
    byParent: !!row.guardianId,
    mobile: row.mobile ?? null,
    note: row.note ?? null,
    hasPhoto: !!row.photoContentType || !!row.photo,
    releasedByName: row.releasedByName,
    releasedAt: row.releasedAt.toISOString(),
  };
}

/** How many of the people who came for a child before are offered at the gate. */
const EARLIER_SHOWN = 4;

export class StudentPickupService {
  /** Minimal class/section choices for the attendant's filters. */
  static async classes(tenantId: string) {
    const school = new Types.ObjectId(tenantId);
    const academicYearId = await AcademicYearService.activeYearId(school);
    if (!academicYearId) return { academicYear: null, items: [] };
    const [classes, sections, year] = await Promise.all([
      SchoolClass.find({ tenantId: school, status: { $ne: "inactive" } }).select("name order").sort({ order: 1, name: 1 }).collation({ locale: "en", numericOrdering: true }).lean(),
      Section.find({ tenantId: school, academicYearId }).select("classId name").sort({ name: 1 }).collation({ locale: "en", numericOrdering: true }).lean(),
      AcademicYear.findOne({ _id: academicYearId, tenantId: school }).select("name").lean(),
    ]);
    const byClass = new Map<string, { id: string; name: string }[]>();
    for (const section of sections) {
      const classId = section.classId.toString();
      const values = byClass.get(classId) ?? [];
      values.push({ id: section._id.toString(), name: section.name });
      byClass.set(classId, values);
    }
    return {
      academicYear: year ? { id: year._id.toString(), name: year.name } : null,
      items: classes.map((klass) => ({ id: klass._id.toString(), name: klass.name, sections: byClass.get(klass._id.toString()) ?? [] })),
    };
  }

  /** The year's active students with only the details needed to identify them at dismissal. */
  static async students(tenantId: string, query: PickupStudentsQuery) {
    const listQuery: ListStudentsQuery = {
      q: query.q,
      classId: query.classId,
      sectionId: query.sectionId,
      page: query.page,
      limit: query.limit,
      sort: "name",
      dir: "asc",
    };
    // Dismissal always uses the running year, even if an admin is browsing a closed year elsewhere.
    const page = await StudentService.list(tenantId, listQuery, true, false);
    if (!page.academicYear) return { ...page, items: [] };
    const day = indiaNow().date;
    const ids = page.items.map((student) => new Types.ObjectId(student.id));
    const pickups = ids.length
      ? await StudentPickup.find({ tenantId: new Types.ObjectId(tenantId), academicYearId: new Types.ObjectId(page.academicYear.id), pickupDate: day, studentId: { $in: ids } })
          .select("studentId pickedUpByName relation guardianId mobile note releasedAt releasedByName photoContentType")
          .lean()
      : [];
    const byStudent = new Map(pickups.map((pickup) => [pickup.studentId.toString(), pickup]));
    const fathers = await StudentPickupService.fathersOf(tenantId, ids);
    return {
      academicYear: page.academicYear,
      page: page.page,
      limit: page.limit,
      total: page.total,
      totalPages: page.totalPages,
      items: page.items.map((student) => {
        const pickup = byStudent.get(student.id);
        return {
          id: student.id,
          name: student.name,
          admissionNumber: student.admissionNumber,
          // Two children of one name are told apart by the class and the father (2026-12-27).
          fatherName: fathers.get(student.id) ?? null,
          place: student.place ? {
            classId: student.place.classId,
            className: student.place.className,
            sectionId: student.place.sectionId,
            sectionName: student.place.sectionName,
            sectionCount: student.place.sectionCount,
            rollNumber: student.place.rollNumber,
          } : null,
          // Today's pickup with what the list's Preview shows (2026-12-27): who came, how related, the note, who handed over, and whether a photo was taken.
          pickup: pickup
            ? {
                pickedUp: true,
                id: pickup._id.toString(),
                pickedUpByName: pickup.pickedUpByName,
                relation: pickup.relation,
                byParent: !!pickup.guardianId,
                mobile: pickup.mobile ?? null,
                note: pickup.note ?? null,
                hasPhoto: !!pickup.photoContentType,
                releasedByName: pickup.releasedByName,
                releasedAt: pickup.releasedAt.toISOString(),
              }
            : { pickedUp: false, pickedUpByName: null, releasedAt: null },
        };
      }),
    };
  }

  /** The father's name of each child (the child's own name for that parent, see parentNameOf), for the search list. */
  private static async fathersOf(tenantId: string, ids: Types.ObjectId[]): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const school = new Types.ObjectId(tenantId);
    const students = await Student.find({ _id: { $in: ids }, tenantId: school }).select("guardians").lean();
    const links = new Map(students.map((s) => [s._id.toString(), s.guardians.find((g) => g.relation === "Father")]));
    const guardianIds = [...links.values()].filter((l) => !!l).map((l) => l!.guardianId);
    const guardians = new Map((await Guardian.find({ _id: { $in: guardianIds }, tenantId: school }).select("name").lean()).map((g) => [g._id.toString(), g]));
    const out = new Map<string, string>();
    for (const [id, link] of links) {
      const guardian = link ? guardians.get(link.guardianId.toString()) : undefined;
      if (link && guardian) out.set(id, parentNameOf(link, guardian));
    }
    return out;
  }

  /**
   * The child chosen at the gate, to see who may take them (2026-12-27, the owner: "bachche ke papa mummy jo bhi guardian ki image uploaded ho
   * wo dikhe"): the child's photo and class, each of their parents and guardians with the photo the school saved (the page draws a man or a
   * woman when there is none), and today's pickup if it is done. No mobile number, address or other private detail.
   */
  static async family(tenantId: string, studentId: string) {
    const school = new Types.ObjectId(tenantId);
    const academicYearId = await AcademicYearService.activeYearId(school);
    if (!academicYearId) throw noYear();
    const student = await StudentService.get(tenantId, studentId);
    const [{ photo }, { photos }, today, earlier] = await Promise.all([
      PhotoService.get(tenantId, studentId),
      ParentPhotoService.list(tenantId, studentId),
      StudentPickup.findOne({ tenantId: school, academicYearId, studentId: new Types.ObjectId(studentId), pickupDate: indiaNow().date }).select("-photo").lean(),
      StudentPickupService.earlierOf(school, studentId),
    ]);
    return {
      student: {
        id: student.id,
        name: student.name,
        admissionNumber: student.admissionNumber,
        gender: student.gender,
        photo,
        place: student.place
          ? { className: student.place.className, sectionName: student.place.sectionName, sectionCount: student.place.sectionCount, rollNumber: student.place.rollNumber }
          : null,
      },
      guardians: student.guardians.map((g) => ({ id: g.id, name: g.name, relation: g.relation, isPrimary: g.isPrimary, photo: photos[g.id] ?? null })),
      pickup: today ? { pickedUpByName: today.pickedUpByName, relation: today.relation, releasedAt: today.releasedAt.toISOString() } : null,
      // Who came before, not a parent (2026-12-28): chosen again with one tap.
      earlier,
    };
  }

  /**
   * The people who came for this child before and were not one of their parents (2026-12-28, the owner: next time their details are there, not
   * typed again): each person once (by name and relation), the latest first, with the photo taken that time. Any year: a grandmother who
   * came last session is the same grandmother.
   */
  private static async earlierOf(school: Types.ObjectId, studentId: string) {
    const rows = await StudentPickup.find({ tenantId: school, studentId: new Types.ObjectId(studentId), guardianId: null })
      .select("pickedUpByName relation mobile photoContentType releasedAt")
      .sort({ releasedAt: -1 })
      .limit(60)
      .lean();
    const seen = new Set<string>();
    const people = rows.filter((r) => {
      const key = `${r.pickedUpByName.trim().toLowerCase()}|${r.relation.trim().toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, EARLIER_SHOWN);
    const withPhoto = people.filter((p) => p.photoContentType).map((p) => p._id);
    const photos = new Map(
      await Promise.all(
        (withPhoto.length ? await StudentPickup.find({ _id: { $in: withPhoto }, tenantId: school }).select("+photo photoKey photoContentType").lean() : []).map(
          async (p) => [p._id.toString(), `data:${p.photoContentType};base64,${(await fileBytes(p.photoKey, p.photo)).toString("base64")}`] as const
        )
      )
    );
    return people.map((p) => ({ id: p._id.toString(), name: p.pickedUpByName, relation: p.relation, mobile: p.mobile ?? null, photo: photos.get(p._id.toString()) ?? null, lastAt: p.releasedAt.toISOString() }));
  }

  static async studentExists(tenantId: string, studentId: string): Promise<boolean> {
    const school = new Types.ObjectId(tenantId);
    const academicYearId = await AcademicYearService.activeYearId(school);
    if (!academicYearId) return false;
    const student = await Student.findOne({ _id: studentId, tenantId: school, status: "active" }).select("_id").lean();
    if (!student) return false;
    return !!(await Enrolment.exists({ tenantId: school, studentId: student._id, academicYearId, status: "active" }));
  }

  /** Release and save the day's immutable register entry; the unique index settles duplicate taps. */
  static async release(tenantId: string, userId: string, studentId: string, input: ReleaseStudentInput, photo?: Express.Multer.File) {
    const school = new Types.ObjectId(tenantId);
    const academicYearId = await AcademicYearService.activeYearId(school);
    if (!academicYearId) throw noYear();
    const year = await AcademicYear.findOne({ _id: academicYearId, tenantId: school }).select("name").lean();
    if (!year) throw noYear();
    const student = await Student.findOne({ _id: studentId, tenantId: school, status: "active" }).select("firstName lastName admissionNumber guardians").lean();
    if (!student) throw missingStudent();
    // One of the child's own parents came: their saved name and relation are what is kept (2026-12-27).
    let collector = { name: input.pickedUpByName, relation: input.relation, guardianId: null as Types.ObjectId | null };
    let mobile = input.mobile ?? null;
    // Someone who came for this child before (2026-12-28): their saved name and relation, their number when none is typed, their photo when none is taken.
    let earlierPhoto: { data: Buffer; contentType: string } | null = null;
    if (input.earlierId && !input.guardianId) {
      const before = await StudentPickup.findOne({ _id: new Types.ObjectId(input.earlierId), tenantId: school, studentId: student._id, guardianId: null })
        .select("+photo photoKey photoContentType pickedUpByName relation mobile")
        .lean();
      if (!before) throw ApiError.badRequest("This person has not come for this child before.", "PICKUP_EARLIER_NOT_FOUND", [{ path: "earlierId", message: "Choose one of the people who came before." }]);
      collector = { name: before.pickedUpByName, relation: before.relation, guardianId: null };
      mobile = mobile ?? before.mobile ?? null;
      if (!photo && before.photoContentType && (before.photo || before.photoKey)) earlierPhoto = { data: await fileBytes(before.photoKey, before.photo), contentType: before.photoContentType };
    }
    if (input.guardianId) {
      const link = student.guardians.find((g) => g.guardianId.equals(input.guardianId!));
      const guardian = link ? await Guardian.findOne({ _id: link.guardianId, tenantId: school }).select("name").lean() : null;
      if (!link || !guardian) throw ApiError.badRequest("This person is not one of the child's parents.", "PICKUP_GUARDIAN_NOT_FOUND", [{ path: "guardianId", message: "Choose one of the child's parents." }]);
      collector = { name: parentNameOf(link, guardian), relation: link.relation, guardianId: link.guardianId };
    }
    const enrolment = await Enrolment.findOne({ tenantId: school, studentId: student._id, academicYearId, status: "active" }).lean();
    if (!enrolment) throw missingStudent();
    const [klass, section, actor] = await Promise.all([
      SchoolClass.findOne({ _id: enrolment.classId, tenantId: school }).select("name").lean(),
      enrolment.sectionId ? Section.findOne({ _id: enrolment.sectionId, tenantId: school, academicYearId }).select("name").lean() : Promise.resolve(null),
      User.findOne({ _id: userId, tenantId: school }).select("name").lean(),
    ]);
    if (!klass || !actor) throw missingStudent();

    const pictures: { data: Buffer; contentType: string }[] = [];
    if (photo) {
      const detected = pictureType(photo.buffer);
      if (!detected || !["image/jpeg", "image/png", "image/webp"].includes(detected)) {
        throw ApiError.badRequest("The pickup photo must be a JPG, PNG or WebP image.", "PICKUP_PHOTO_TYPE", [{ path: "photo", message: "Choose a JPG, PNG or WebP image." }]);
      }
      pictures.push({ data: photo.buffer, contentType: detected });
    } else if (earlierPhoto) {
      // A copy of its own: the register entry keeps its photo whatever happens to the earlier one.
      pictures.push(earlierPhoto);
    }
    const now = indiaNow();
    try {
      const row = await withKeptFiles("pickup-photo", school, pictures, ([picture]) => StudentPickup.create({
        tenantId: school,
        academicYearId,
        academicYearName: year.name,
        studentId: student._id,
        enrolmentId: enrolment._id,
        studentName: `${student.firstName} ${student.lastName}`.trim(),
        admissionNumber: student.admissionNumber,
        classId: enrolment.classId,
        className: klass.name,
        sectionId: enrolment.sectionId ?? null,
        sectionName: section?.name ?? null,
        rollNumber: enrolment.rollNumber ?? null,
        pickupDate: now.date,
        pickedUpByName: collector.name,
        relation: collector.relation,
        guardianId: collector.guardianId,
        mobile,
        note: input.note ?? null,
        photo: picture?.data ?? null,
        photoKey: picture?.storageKey ?? null,
        photoContentType: picture?.contentType ?? null,
        releasedAt: now.at,
        releasedBy: new Types.ObjectId(userId),
        releasedByName: actor.name,
      }));
      // The child's parent hears it at once, on the phone (2026-12-27, the owner: "parent ko pata chale bachcha pick ho gaya").
      Notify.pickupDone(tenantId, userId, { student: { id: student._id.toString(), name: row.studentName }, by: `${row.pickedUpByName} (${row.relation})`, at: clock12(now.minutes) });
      return recordDto(row, row.sectionId ? await Section.countDocuments({ tenantId: school, classId: row.classId, academicYearId: row.academicYearId }) : 0);
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        throw ApiError.conflict("This student is already marked as picked up today.", "PICKUP_ALREADY_RECORDED");
      }
      throw error;
    }
  }

  /** A page of one day's pickup register, searchable by student or collecting person. */
  static async register(tenantId: string, query: PickupRegisterQuery) {
    const school = new Types.ObjectId(tenantId);
    const date = query.date ?? indiaNow().date;
    const filter: Record<string, unknown> = { tenantId: school, pickupDate: date };
    if (query.classId) filter.classId = new Types.ObjectId(query.classId);
    if (query.sectionId) filter.sectionId = new Types.ObjectId(query.sectionId);
    if (query.q) {
      const term = safeRegex(query.q);
      filter.$or = [
        { studentName: { $regex: term, $options: "i" } },
        { admissionNumber: { $regex: term, $options: "i" } },
        { pickedUpByName: { $regex: term, $options: "i" } },
      ];
    }
    const [rows, total] = await Promise.all([
      StudentPickup.find(filter).select("-photo").sort({ releasedAt: -1, _id: -1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
      StudentPickup.countDocuments(filter),
    ]);
    // How many sections each class had in the rows' years: a class with one is shown without its section's name.
    const sections = await Section.find({ tenantId: school, classId: { $in: rows.map((r) => r.classId) }, academicYearId: { $in: rows.map((r) => r.academicYearId) } })
      .select("classId academicYearId")
      .lean();
    const countOf = (row: (typeof rows)[number]) => sections.filter((x) => x.classId.equals(row.classId) && x.academicYearId?.equals(row.academicYearId)).length;
    return {
      date,
      items: rows.map((row) => recordDto(row, countOf(row))),
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
  }

  /** A child's pickups as their parent sees them (the parent app's Pickup page): newest first, 20 a page, every year. */
  static async ofChild(tenantId: string, studentId: string, page: number) {
    const filter = { tenantId: new Types.ObjectId(tenantId), studentId: new Types.ObjectId(studentId) };
    const limit = 20;
    const [rows, total] = await Promise.all([
      StudentPickup.find(filter).select("-photo").sort({ releasedAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      StudentPickup.countDocuments(filter),
    ]);
    return {
      items: rows.map((row) => ({
        id: row._id.toString(),
        pickupDate: row.pickupDate,
        releasedAt: row.releasedAt.toISOString(),
        pickedUpByName: row.pickedUpByName,
        relation: row.relation,
        byParent: !!row.guardianId,
        note: row.note ?? null,
        hasPhoto: !!row.photoContentType,
        releasedByName: row.releasedByName,
      })),
      page,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  /** The photo of one of the child's own pickups (the parent app); another child's is not found. */
  static async childPhoto(tenantId: string, studentId: string, id: string) {
    const row = await StudentPickup.findOne({ _id: id, tenantId: new Types.ObjectId(tenantId), studentId: new Types.ObjectId(studentId) }).select("_id").lean();
    if (!row) throw ApiError.notFound("There is no pickup photo for this register entry.", "PICKUP_PHOTO_NOT_FOUND");
    return StudentPickupService.photo(tenantId, id);
  }

  static async photo(tenantId: string, id: string) {
    const row = await StudentPickup.findOne({ _id: id, tenantId: new Types.ObjectId(tenantId) }).select("+photo photoKey photoContentType studentName").lean();
    if (!row?.photoContentType || (!row.photo && !row.photoKey)) throw ApiError.notFound("There is no pickup photo for this register entry.", "PICKUP_PHOTO_NOT_FOUND");
    return { buffer: await fileBytes(row.photoKey, row.photo), contentType: row.photoContentType, name: row.studentName };
  }
}
