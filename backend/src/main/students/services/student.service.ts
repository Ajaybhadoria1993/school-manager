import { Types, type PipelineStage } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Section } from "../../academics/models/Section";
import { sectionCounts } from "../../academics/sectionName";
import { PhotoService } from "../../documents/services/photo.service";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { isDuplicateKey } from "../../academics/services/shared";
import { seatedIn } from "../../academics/services/viewedYear";
import { STUDENT_MARKS, type Relation, type StudentMark } from "../constants";
import { Enrolment, type IEnrolment } from "../models/Enrolment";
import { EnrolmentChange, type IPlaceSnapshot } from "../models/EnrolmentChange";
import { Guardian } from "../models/Guardian";
import { Student, type IStudent } from "../models/Student";
import { actorRecord, type Actor } from "./actor";
import { ageProblem, type ListStudentsQuery, type MoveStudentInput, type UpdateStudentInput } from "../schemas/students.schemas";
import {
  assertRollNumberFree,
  assertSeat,
  resolvePlacement,
  rollNumberTaken,
  seatsFull,
  seatsTakenIn,
} from "./placement";
import { raiseSeats } from "./seatRaise";
import { missingForStudents, missingOf } from "./missingDetails";
import { StudentSettingsService } from "./settings.service";
import { RiderService } from "../../transport/services/rider.service";
import { staffWardDto, staffWardOf } from "./staffWard";
import { assertNotActiveElsewhere, parentMobilesOf } from "./oneSchool";
import {
  aadhaarTaken,
  formNumberTaken,
  addressOf,
  customAnswersOf,
  customOf,
  day,
  escapeRegex,
  fullName,
  invalid,
  nameKeyOf,
  NO_ACTIVE_YEAR,
  placesOf,
  RECORD_FIELDS,
  recordsOf,
  STUDENT_NOT_FOUND,
  toGuardianDto,
  type EnrolmentDto,
  type StudentDetailDto,
  type StudentRowDto,
  relationBetween,
} from "./shared";

/** One page of the student list, for the current academic year. */
export interface StudentPage {
  /** The year the list is about; null for a school that has none (nobody can be admitted until it has one). */
  academicYear: { id: string; name: string } | null;
  items: StudentRowDto[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** The running year: what a change is made in. */
const activeYear = (school: Types.ObjectId) =>
  AcademicYear.findOne({ tenantId: school, status: "active" }).select("_id name startDate").lean();
/** The year a read is about: the running one, or a past one being looked at (academics/services/viewedYear.ts). */
const shownYear = (school: Types.ObjectId) => AcademicYearService.shownYear(school);

/** What every row and the detail share. */
const summaryOf = (s: IStudent) => ({
  id: s._id.toString(),
  firstName: s.firstName,
  lastName: s.lastName,
  name: fullName(s),
  gender: s.gender,
  admissionNumber: s.admissionNumber,
  dateOfBirth: s.dateOfBirth ? day(s.dateOfBirth) : null,
  admissionDate: day(s.admissionDate),
  status: s.status,
});

/** A written-down place as it leaves the API (ids as strings). */
const snapshotOf = (p: IPlaceSnapshot, sectionCount: number) => ({
  classId: p.classId.toString(),
  className: p.className,
  sectionId: p.sectionId ? p.sectionId.toString() : null,
  sectionName: p.sectionName ?? null,
  sectionCount,
  rollNumber: p.rollNumber ?? null,
});

/** The row as the list's aggregation leaves it. */
interface ListRow {
  _id: Types.ObjectId;
  rollNumber: number | null;
  classId: Types.ObjectId;
  sectionId: Types.ObjectId | null;
  student: IStudent;
  klass?: { name: string };
  section?: { name: string };
  primary?: { _id: Types.ObjectId; name: string; mobile: string | null };
}

export class StudentService {
  /** A student with everything their page shows: details, guardians, every year's class, and the other children of their guardians. */
  static async get(tenantId: string, id: string | Types.ObjectId): Promise<StudentDetailDto> {
    const school = new Types.ObjectId(tenantId);
    // An inactive student is read like any other (their details are wanted when they leave and when they come back).
    const student = await Student.findOne({ _id: id, tenantId: school }).lean();
    if (!student) throw STUDENT_NOT_FOUND();

    const guardianIds = student.guardians.map((g) => g.guardianId);
    const [year, guardians, enrolments, siblings, changes, bus] = await Promise.all([
      shownYear(school),
      Guardian.find({ tenantId: school, _id: { $in: guardianIds } }).lean(),
      Enrolment.find({ tenantId: school, studentId: student._id }).lean(),
      Student.find({ tenantId: school, status: "active", _id: { $ne: student._id }, "guardians.guardianId": { $in: guardianIds } })
        .select("firstName lastName admissionNumber gender familyRelation createdAt")
        .sort({ nameKey: 1, _id: 1 })
        .lean(),
      EnrolmentChange.find({ tenantId: school, studentId: student._id }).sort({ createdAt: -1, _id: -1 }).limit(100).lean(),
      RiderService.busOf(school, student._id),
    ]);
    const [years, classes, sections, siblingPlaces] = await Promise.all([
      AcademicYear.find({ tenantId: school, _id: { $in: enrolments.map((e) => e.academicYearId) } }).select("name status startDate").lean(),
      SchoolClass.find({ tenantId: school, _id: { $in: enrolments.map((e) => e.classId) } }).select("name").lean(),
      // Every section of these classes in those years: the names, and how many each class had (one section is not named).
      Section.find({
        tenantId: school,
        classId: { $in: [...enrolments.map((e) => e.classId), ...changes.flatMap((c) => [c.from?.classId, c.to?.classId].filter((id) => !!id))] },
        academicYearId: { $in: [...enrolments.map((e) => e.academicYearId), ...changes.map((c) => c.academicYearId)] },
      })
        .select("name classId academicYearId")
        .lean(),
      placesOf(school, year?._id ?? null, siblings.map((s) => s._id)),
    ]);

    const yearById = new Map(years.map((y) => [y._id.toString(), y]));
    const className = new Map(classes.map((c) => [c._id.toString(), c.name]));
    const sectionName = new Map(sections.map((s) => [s._id.toString(), s.name]));
    const sectionsIn = (classId: Types.ObjectId, yearId: Types.ObjectId) => sections.filter((s) => s.classId.equals(classId) && s.academicYearId?.equals(yearId)).length;
    const guardianById = new Map(guardians.map((g) => [g._id.toString(), g]));
    const history: (EnrolmentDto & { startsOn: number })[] = enrolments.map((e) => {
      const y = yearById.get(e.academicYearId.toString());
      return {
        id: e._id.toString(),
        academicYear: y ? { id: y._id.toString(), name: y.name, status: y.status } : null,
        classId: e.classId.toString(),
        className: className.get(e.classId.toString()) ?? "Deleted class",
        sectionId: e.sectionId ? e.sectionId.toString() : null,
        sectionName: e.sectionId ? (sectionName.get(e.sectionId.toString()) ?? null) : null,
        sectionCount: sectionsIn(e.classId, e.academicYearId),
        rollNumber: e.rollNumber ?? null,
        status: e.status,
        enrolledAt: e.enrolledAt.toISOString(),
        current: !!year && e.academicYearId.equals(year._id),
        startsOn: y?.startDate.getTime() ?? 0,
      };
    });
    history.sort((a, b) => b.startsOn - a.startsOn);
    const current = history.find((e) => e.current);

    return {
      ...summaryOf(student),
      missing: missingOf(student, guardians, current?.className ?? null, await StudentSettingsService.needs(tenantId), current ? current.rollNumber : undefined),
      place: current
        ? {
            enrolmentId: current.id,
            classId: current.classId,
            className: current.className,
            sectionId: current.sectionId,
            sectionName: current.sectionName,
            sectionCount: current.sectionCount,
            rollNumber: current.rollNumber,
          }
        : null,
      address: addressOf(student.address),
      bloodGroup: student.bloodGroup ?? null,
      category: student.category ?? null,
      ...recordsOf(student),
      custom: customOf(student.custom),
      staffWard: staffWardDto(student.staffWard),
      bus,
      previousSchool: student.previousSchool
        ? {
            name: student.previousSchool.name,
            lastClass: student.previousSchool.lastClass ?? null,
            tcNumber: student.previousSchool.tcNumber ?? null,
            tcDate: student.previousSchool.tcDate ? day(student.previousSchool.tcDate) : null,
          }
        : null,
      // In the order they were linked, the primary one first.
      guardians: [...student.guardians]
        .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
        .flatMap((link) => {
          const g = guardianById.get(link.guardianId.toString());
          return g ? [toGuardianDto(g, link)] : [];
        }),
      enrolments: history.map(({ startsOn: _startsOn, ...e }) => e),
      siblings: siblings.map((s) => {
        const place = siblingPlaces.get(s._id.toString());
        return {
          id: s._id.toString(),
          name: fullName(s),
          admissionNumber: s.admissionNumber,
          className: place?.className ?? null,
          sectionName: place?.sectionName ?? null,
          sectionCount: place?.sectionCount ?? 0,
          familyRelation: relationBetween(student, s),
        };
      }),
      inactive: student.inactive
        ? {
            at: student.inactive.at.toISOString(),
            by: { name: student.inactive.by.name, role: student.inactive.by.role },
            reason: student.inactive.reason ?? null,
            transfer: student.inactive.transfer ?? null,
          }
        : null,
      moves: changes.map((c) => ({
        id: c._id.toString(),
        kind: c.kind,
        at: c.createdAt.toISOString(),
        reason: c.reason ?? null,
        academicYear: yearById.get(c.academicYearId.toString()) ? { id: c.academicYearId.toString(), name: yearById.get(c.academicYearId.toString())!.name } : null,
        from: c.from ? snapshotOf(c.from, sectionsIn(c.from.classId, c.academicYearId)) : null,
        to: c.to ? snapshotOf(c.to, sectionsIn(c.to.classId, c.academicYearId)) : null,
        school: c.school ?? null,
        by: { name: c.by.name, role: c.by.role },
      })),
      createdAt: student.createdAt.toISOString(),
    };
  }

  /** Who has an RTE seat, is of a BPL family, lives in the hostel or only comes for tuition (ids only, active and inactive): the tag beside a name, wherever a student is shown. */
  static async tags(tenantId: string): Promise<Record<StudentMark, string[]>> {
    const marked = await Student.find({ tenantId: new Types.ObjectId(tenantId), $or: Object.values(STUDENT_MARKS).map((field) => ({ [field]: true })) })
      .select(Object.values(STUDENT_MARKS).join(" "))
      .lean();
    const idsOf = (mark: StudentMark) => marked.filter((s) => s[STUDENT_MARKS[mark]]).map((s) => s._id.toString());
    return { rte: idsOf("rte"), bpl: idsOf("bpl"), hosteler: idsOf("hosteler"), tuition: idsOf("tuition") };
  }

  /**
   * The students of the current academic year (or of a past one being looked at: then everyone who sat in it, even those who left
   * later), searched (part of the name or of the admission number), filtered by class and section, sorted and cut into pages by the
   * database: one aggregation over the year's enrolments, so a screen never downloads every student to filter them. Each row carries
   * the class and section names and the primary guardian.
   */
  static async list(tenantId: string, query: ListStudentsQuery, currentYearOnly = false, withPhotos = true): Promise<StudentPage> {
    const school = new Types.ObjectId(tenantId);
    const year = currentYearOnly ? await activeYear(school) : await shownYear(school);
    if (!year) return { academicYear: null, items: [], page: query.page, limit: query.limit, total: 0, totalPages: 1 };

    const match: Record<string, unknown> = { tenantId: school, academicYearId: year._id, ...seatedIn(year._id) };
    if (query.departmentId) {
      // The classes of the department (or of none): a class asked for must be one of them, else nobody is listed.
      const inDepartment = await SchoolClass.find({ tenantId: school, departmentId: query.departmentId === "none" ? null : new Types.ObjectId(query.departmentId) })
        .select("_id")
        .lean();
      const ids = inDepartment.map((c) => c._id);
      match.classId = query.classId ? { $in: ids.filter((id) => id.toString() === query.classId) } : { $in: ids };
    } else if (query.classId) match.classId = new Types.ObjectId(query.classId);
    if (query.sectionId) match.sectionId = query.sectionId === "none" ? null : new Types.ObjectId(query.sectionId);

    const search = query.q
      ? [
          {
            $match: {
              $or: [
                { "student.nameKey": { $regex: escapeRegex(query.q.toLowerCase().replace(/\s+/g, " ")) } },
                { "student.admissionNumber": { $regex: escapeRegex(query.q.toUpperCase().replace(/\s+/g, "")) } },
                { "student.formNumber": { $regex: escapeRegex(query.q), $options: "i" } },
              ],
            },
          } as PipelineStage,
        ]
      : [];

    const direction = query.dir === "desc" ? -1 : 1;
    const sort: Record<string, 1 | -1> =
      query.sort === "name"
        ? { "student.nameKey": direction, _id: 1 }
        : query.sort === "admissionNumber"
          ? { "student.admissionNumber": direction, _id: 1 }
          : query.sort === "admissionDate"
            ? { "student.admissionDate": direction, "student.admissionNumber": direction, _id: 1 }
            : { "klass.order": direction, "section.name": direction, "student.nameKey": 1, _id: 1 };

    // Usable inside $facet too (a facet takes only some kinds of stages).
    const lookupOne = (from: string, localField: string, as: string, project: Record<string, 1>): PipelineStage.FacetPipelineStage[] => [
      {
        $lookup: {
          from,
          let: { id: `$${localField}` },
          pipeline: [{ $match: { tenantId: school, $expr: { $eq: ["$_id", "$$id"] } } }, { $project: project }],
          as,
        },
      },
      { $unwind: { path: `$${as}`, preserveNullAndEmptyArrays: true } },
    ];

    const pipeline: PipelineStage[] = [
      { $match: match },
      ...lookupOne(Student.collection.name, "studentId", "student", {
        firstName: 1,
        lastName: 1,
        nameKey: 1,
        gender: 1,
        admissionNumber: 1,
        formNumber: 1,
        dateOfBirth: 1,
        admissionDate: 1,
        status: 1,
        guardians: 1,
        rteSeat: 1,
        bpl: 1,
        hosteler: 1,
        tuitionOnly: 1,
      }),
      { $match: { student: { $exists: true } } },
      ...(currentYearOnly ? [{ $match: { "student.status": "active" } } as PipelineStage] : []),
      ...(query.gender ? [{ $match: { "student.gender": query.gender } } as PipelineStage] : []),
      ...(query.mark ? [{ $match: { [`student.${STUDENT_MARKS[query.mark]}`]: true } } as PipelineStage] : []),
      // New admissions: admitted on a day of this year (a student brought in from another school's sheet keeps the admission date it had).
      ...(query.admitted === "year" ? [{ $match: { "student.admissionDate": { $gte: year.startDate, $lte: year.endDate } } } as PipelineStage] : []),
      ...search,
      ...lookupOne(SchoolClass.collection.name, "classId", "klass", { name: 1, order: 1 }),
      ...lookupOne(Section.collection.name, "sectionId", "section", { name: 1 }),
      { $sort: sort },
      {
        $facet: {
          items: [
            { $skip: (query.page - 1) * query.limit },
            { $limit: query.limit },
            // Only the rows of this page need their primary guardian.
            {
              $addFields: {
                primaryLink: { $arrayElemAt: [{ $filter: { input: "$student.guardians", cond: { $eq: ["$$this.isPrimary", true] } } }, 0] },
              },
            },
            ...lookupOne(Guardian.collection.name, "primaryLink.guardianId", "primary", { name: 1, mobile: 1 }),
            { $project: { rollNumber: 1, classId: 1, sectionId: 1, student: 1, klass: 1, section: 1, primary: 1, primaryLink: 1 } },
          ],
          total: [{ $count: "n" }],
        },
      },
    ];

    // Natural order for names: "Class 2" before "Class 10", "ADM-2026-0009" before "ADM-2026-0010".
    // How many sections each class has this year: a class with one is shown without its section's name.
    const sectionsOfClass = sectionCounts(await Section.find({ tenantId: school, academicYearId: year._id }).select("classId").lean());
    const [result] = await Enrolment.aggregate<{ items: (ListRow & { primaryLink?: { relation: string; name?: string | null } })[]; total: { n: number }[] }>(
      pipeline
    ).collation({ locale: "en", numericOrdering: true });
    const total = result?.total[0]?.n ?? 0;
    // What each student of this page still lacks (a count: the student's page lists it).
    const pageRows = result?.items ?? [];
    const lacking = await missingForStudents(
      school,
      pageRows.map((row) => row.student._id),
      new Map(pageRows.map((row) => [row.student._id.toString(), row.klass?.name ?? null])),
      await StudentSettingsService.needs(tenantId),
      new Map(pageRows.map((row) => [row.student._id.toString(), row.rollNumber ?? null]))
    );
    const photos = await PhotoService.manyOf(school, withPhotos ? pageRows.map((row) => row.student._id) : []);
    // Each child's father by name (2026-12-30, the owner: "father name bhi dikhao"): many children share a name, the class and the father tell
    // them apart. One read for the page; the child's own name for the link wins over the shared parent's.
    const fatherLinks = new Map(pageRows.flatMap((row) => {
      const link = (row.student.guardians ?? []).find((g) => g.relation === "Father");
      return link ? [[row.student._id.toString(), link] as const] : [];
    }));
    const fathers = fatherLinks.size
      ? new Map((await Guardian.find({ tenantId: school, _id: { $in: [...fatherLinks.values()].map((l) => l.guardianId) } }).select("name").lean()).map((g) => [g._id.toString(), g.name]))
      : new Map<string, string>();
    const fatherOf = (studentId: string) => {
      const link = fatherLinks.get(studentId);
      return link ? link.name || fathers.get(link.guardianId.toString()) || null : null;
    };

    return {
      academicYear: { id: year._id.toString(), name: year.name },
      items: pageRows.map((row) => ({
        ...summaryOf(row.student),
        formNumber: row.student.formNumber ?? null,
        missingCount: lacking.get(row.student._id.toString())?.length ?? 0,
        photo: photos.get(row.student._id.toString()) ?? null,
        fatherName: fatherOf(row.student._id.toString()),
        place: {
          enrolmentId: row._id.toString(),
          classId: row.classId.toString(),
          className: row.klass?.name ?? "Deleted class",
          sectionId: row.sectionId ? row.sectionId.toString() : null,
          sectionName: row.section?.name ?? null,
          sectionCount: sectionsOfClass.get(row.classId.toString()) ?? 0,
          rollNumber: row.rollNumber ?? null,
        },
        primaryGuardian: row.primary
          ? {
              id: row.primary._id.toString(),
              name: row.primaryLink?.name || row.primary.name,
              relation: (row.primaryLink?.relation ?? "Guardian") as Relation,
              mobile: row.primary.mobile ?? null,
            }
          : null,
      })),
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
  }

  /** The student who has this form number (not `exceptId`, the one being edited), or null when it is free (or blank). */
  static async formNumberHolder(
    tenantId: string,
    number: string,
    exceptId?: string
  ): Promise<{ name: string; admissionNumber: string; inactive: boolean } | null> {
    if (!number) return null;
    const holder = await Student.findOne({
      tenantId: new Types.ObjectId(tenantId),
      formNumber: number,
      ...(exceptId ? { _id: { $ne: new Types.ObjectId(exceptId) } } : {}),
    })
      .select("firstName lastName admissionNumber status")
      .lean();
    return holder ? { name: fullName(holder), admissionNumber: holder.admissionNumber, inactive: holder.status === "inactive" } : null;
  }

  static async update(tenantId: string, id: string, input: UpdateStudentInput): Promise<StudentDetailDto> {
    const school = new Types.ObjectId(tenantId);
    const current = await Student.findOne({ _id: id, tenantId: school, status: "active" }).lean();
    if (!current) throw STUDENT_NOT_FOUND();

    const born = input.dateOfBirth ?? current.dateOfBirth;
    if (born && (input.dateOfBirth || input.admissionDate)) {
      const problem = ageProblem(born, input.admissionDate ?? current.admissionDate);
      if (problem) throw invalid(input.dateOfBirth ? "dateOfBirth" : "admissionDate", problem);
    }

    const set: Record<string, unknown> = {};
    if (input.firstName !== undefined || input.lastName !== undefined) {
      const firstName = input.firstName ?? current.firstName;
      const lastName = input.lastName ?? current.lastName;
      Object.assign(set, { firstName, lastName, nameKey: nameKeyOf(firstName, lastName) });
    }
    if (input.gender !== undefined) set.gender = input.gender;
    if (input.dateOfBirth !== undefined) set.dateOfBirth = input.dateOfBirth;
    if (input.admissionDate !== undefined) set.admissionDate = input.admissionDate;
    if (input.address !== undefined) set.address = addressOf(input.address);
    if (input.bloodGroup !== undefined) set.bloodGroup = input.bloodGroup;
    if (input.category !== undefined) set.category = input.category;
    if (input.previousSchool !== undefined) set.previousSchool = input.previousSchool;
    if (input.staffWard !== undefined) set.staffWard = await staffWardOf(school, input.staffWard);
    for (const key of RECORD_FIELDS) if (input[key] !== undefined) set[key] = input[key];
    // The school bus: checked now (nothing is written on a refusal), put on after the rest is saved. null takes the child off it.
    const boarding = input.busRouteId ? await RiderService.boarding(school, input.busRouteId, input.busStop) : null;
    if (boarding) Object.assign(set, { transportRoute: boarding.route.name, transportStop: boarding.stop?.name ?? null });
    else if (input.busRouteId === null) Object.assign(set, { transportRoute: null, transportStop: null });
    if (input.rteSeat !== undefined) set.rteSeat = input.rteSeat;
    if (input.bpl !== undefined) set.bpl = input.bpl;
    if (input.hosteler !== undefined) set.hosteler = input.hosteler;
    if (input.tuitionOnly !== undefined) set.tuitionOnly = input.tuitionOnly;
    // The school's own fields: each answer sent is set, each cleared one taken away; the others stay as they are.
    const custom = customAnswersOf(input.custom);
    for (const [key, value] of Object.entries(custom.set)) set[`custom.${key}`] = value;
    const unset = Object.fromEntries(custom.cleared.map((key) => [`custom.${key}`, ""]));

    if (input.aadhaarNumber) {
      const holder = await Student.findOne({ tenantId: school, aadhaarNumber: input.aadhaarNumber, _id: { $ne: current._id } })
        .select("firstName lastName admissionNumber status")
        .lean();
      if (holder) throw aadhaarTaken(input.aadhaarNumber, holder);
    }
    if (input.formNumber) {
      const holder = await Student.findOne({ tenantId: school, formNumber: input.formNumber, _id: { $ne: current._id } })
        .select("firstName lastName admissionNumber")
        .lean();
      if (holder) throw formNumberTaken(input.formNumber, holder);
    }
    // Only an edit that changes who the child is can make them one who is active elsewhere.
    const identity = ["nameKey", "dateOfBirth", "aadhaarNumber", "apaarId", "pen", "samagraId"] as const;
    if (identity.some((key) => set[key] !== undefined && String(set[key]) !== String(current[key]))) {
      const after = { ...current, ...set };
      await assertNotActiveElsewhere(school, { ...after, parentMobiles: await parentMobilesOf(school, current.guardians) });
    }
    try {
      await Student.updateOne(
        { _id: current._id, tenantId: school },
        { $set: set, ...(Object.keys(unset).length > 0 ? { $unset: unset } : {}) },
        { runValidators: true }
      );
    } catch (err) {
      // Two changes gave the same number at the same moment: the unique index decided.
      if (isDuplicateKey(err) && input.aadhaarNumber) throw aadhaarTaken(input.aadhaarNumber);
      if (isDuplicateKey(err) && input.formNumber) throw formNumberTaken(input.formNumber);
      throw err;
    }
    if (boarding) await RiderService.place(school, current._id, boarding.route._id, boarding.stop?.name ?? "");
    else if (input.busRouteId === null) await RiderService.unplace(school, current._id);
    return StudentService.get(tenantId, current._id);
  }

  /**
   * Moves the student to another class or section of the CURRENT academic year (or only changes the roll number). The same rules
   * as an admission: the section must be of that class and year, a class with sections needs one, a full section needs the
   * person's "yes" (`allowOverCapacity`), and a roll number is used once in a section. A roll number is per section, so when the
   * class or section changes and no new one is sent, the old one is dropped. Last year's enrolment is never touched.
   */
  static async move(tenantId: string, id: string, input: MoveStudentInput, actor?: Actor): Promise<StudentDetailDto> {
    return StudentService.get(tenantId, await StudentService.moveTo(tenantId, id, input, actor));
  }

  /** `move` without reading the student's whole page after it: for a promotion, which moves a class of them. */
  static async moveTo(tenantId: string, id: string, input: MoveStudentInput, actor?: Actor): Promise<Types.ObjectId> {
    const school = new Types.ObjectId(tenantId);
    const student = await Student.findOne({ _id: id, tenantId: school, status: "active" }).select("_id").lean();
    if (!student) throw STUDENT_NOT_FOUND();
    const year = await activeYear(school);
    if (!year) throw NO_ACTIVE_YEAR();
    const enrolment = await Enrolment.findOne({ tenantId: school, studentId: student._id, academicYearId: year._id }).lean();
    if (!enrolment) {
      throw ApiError.notFound("This student has no class in the current academic year.", "ENROLMENT_NOT_FOUND");
    }

    // A new class brings its own section (none sent: the class must have no sections); otherwise the section may change alone.
    const classId = input.classId ?? enrolment.classId;
    const sectionId = input.classId !== undefined ? input.sectionId : input.sectionId !== undefined ? input.sectionId : enrolment.sectionId;
    // A student who already sits in Class 11 as a whole (from before streams) may still change their section or roll number.
    const placement = await resolvePlacement(school, year._id, classId, sectionId, { allowNoStream: classId.toString() === enrolment.classId.toString() });
    const moved = !placement.classId.equals(enrolment.classId) || String(placement.sectionId) !== String(enrolment.sectionId);
    const rollNumber = input.rollNumber !== undefined ? input.rollNumber : moved ? null : (enrolment.rollNumber ?? null);

    const mustRaise = moved && (await assertSeat(school, year._id, placement, input.allowOverCapacity, student._id, input.raiseSeatsTo));
    await assertRollNumberFree(school, year._id, placement, rollNumber, student._id);
    // "Raise the seats and move": they grow first (and are put back if the move fails below), so the student has one.
    const seats = mustRaise && input.raiseSeatsTo !== undefined ? await raiseSeats(school, year._id, placement, input.raiseSeatsTo) : null;
    if (seats?.changed) placement.capacity = seats.changed.to;

    const was = (await placesOf(school, year._id, [student._id])).get(student._id.toString());
    const before: Pick<IEnrolment, "classId" | "sectionId" | "rollNumber"> = {
      classId: enrolment.classId,
      sectionId: enrolment.sectionId ?? null,
      rollNumber: enrolment.rollNumber ?? null,
    };
    try {
      await Enrolment.updateOne(
        { _id: enrolment._id, tenantId: school },
        { $set: { classId: placement.classId, sectionId: placement.sectionId, rollNumber } }
      );
    } catch (err) {
      await seats?.undo();
      if (isDuplicateKey(err) && rollNumber !== null) throw rollNumberTaken(placement, rollNumber);
      throw err;
    }

    // Two moves into the last seat at the same moment: the section (or class) must not end up over its limit unless someone said so.
    if (moved && !input.allowOverCapacity && placement.capacity !== null) {
      const taken = await seatsTakenIn(school, year._id, placement);
      if (taken > placement.capacity) {
        await Enrolment.updateOne({ _id: enrolment._id, tenantId: school }, { $set: before });
        await seats?.undo();
        throw seatsFull(placement, taken - 1);
      }
    }
    // Where the student was, who moved them, when and why: the year's enrolment is changed in place, so this is what keeps the history.
    const changed = moved || (enrolment.rollNumber ?? null) !== rollNumber;
    if (changed && actor && was) {
      await EnrolmentChange.create({
        tenantId: school,
        academicYearId: year._id,
        studentId: student._id,
        enrolmentId: enrolment._id,
        kind: "moved",
        from: { classId: new Types.ObjectId(was.classId), className: was.className, sectionId: was.sectionId ? new Types.ObjectId(was.sectionId) : null, sectionName: was.sectionName, rollNumber: was.rollNumber },
        to: { classId: placement.classId, className: placement.className, sectionId: placement.sectionId, sectionName: placement.sectionName, rollNumber },
        reason: input.reason ?? null,
        by: await actorRecord(actor),
      });
    }
    return student._id;
  }
}
