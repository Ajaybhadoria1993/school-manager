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
    mobile: row.mobile ?? null,
    note: row.note ?? null,
    hasPhoto: !!row.photoContentType || !!row.photo,
    releasedByName: row.releasedByName,
    releasedAt: row.releasedAt.toISOString(),
  };
}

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
          .select("studentId pickedUpByName releasedAt photoContentType")
          .lean()
      : [];
    const byStudent = new Map(pickups.map((pickup) => [pickup.studentId.toString(), pickup]));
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
          place: student.place ? {
            classId: student.place.classId,
            className: student.place.className,
            sectionId: student.place.sectionId,
            sectionName: student.place.sectionName,
            sectionCount: student.place.sectionCount,
            rollNumber: student.place.rollNumber,
          } : null,
          pickup: pickup ? { pickedUp: true, pickedUpByName: pickup.pickedUpByName, releasedAt: pickup.releasedAt.toISOString() } : { pickedUp: false, pickedUpByName: null, releasedAt: null },
        };
      }),
    };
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
    const student = await Student.findOne({ _id: studentId, tenantId: school, status: "active" }).select("firstName lastName admissionNumber").lean();
    if (!student) throw missingStudent();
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
        pickedUpByName: input.pickedUpByName,
        relation: input.relation,
        mobile: input.mobile ?? null,
        note: input.note ?? null,
        photo: picture?.data ?? null,
        photoKey: picture?.storageKey ?? null,
        photoContentType: picture?.contentType ?? null,
        releasedAt: now.at,
        releasedBy: new Types.ObjectId(userId),
        releasedByName: actor.name,
      }));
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

  static async photo(tenantId: string, id: string) {
    const row = await StudentPickup.findOne({ _id: id, tenantId: new Types.ObjectId(tenantId) }).select("+photo photoKey photoContentType studentName").lean();
    if (!row?.photoContentType || (!row.photo && !row.photoKey)) throw ApiError.notFound("There is no pickup photo for this register entry.", "PICKUP_PHOTO_NOT_FOUND");
    return { buffer: await fileBytes(row.photoKey, row.photo), contentType: row.photoContentType, name: row.studentName };
  }
}
