import { Types } from "mongoose";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { seatedIn } from "../../academics/services/viewedYear";
import { classPostsOf, type ClassPost } from "../../permissions/services/classPosts";
import { ClassTeacher } from "../../staff/models/ClassTeacher";
import { Teacher } from "../../staff/models/Teacher";
import { describeUnits } from "../../staff/services/classTeacher.service";
import { Enrolment } from "../../students/models/Enrolment";
import { Guardian, type IGuardian } from "../../students/models/Guardian";
import { Student, type IStudent } from "../../students/models/Student";
import { PhotoService } from "../../documents/services/photo.service";
import { addressOf, day, fullName, parentOf, placesOf, STUDENT_NOT_FOUND, type PlaceDto, type StudentRowDto } from "../../students/services/shared";
import { taughtIn, taughtUnits } from "../../timetable/services/myWeek.service";
import { loadWorld, unitKey } from "../../timetable/services/world";
import { coveredToday, NO_ACCESS, sameUnit, teacherOfUser, unitsAllowing } from "./access";
import { childrenOf } from "./children";

/** How many students one search says. */
const FOUND_LIMIT = 8;

/** One of my classes: the post I hold there (null: I only teach there) and the subjects I teach there. */
export interface MyClassRef {
  classId: string;
  sectionId: string | null;
  label: string;
  post: ClassPost | null;
  subjects: string[];
}

/** A student as a row of the school's Students page, from their record, their place and their guardians. */
function rowOf(s: IStudent, place: PlaceDto | null, guardians: Map<string, IGuardian>): StudentRowDto {
  const link = s.guardians.find((g) => g.isPrimary);
  const primary = link ? guardians.get(link.guardianId.toString()) : undefined;
  return {
    id: s._id.toString(),
    firstName: s.firstName,
    lastName: s.lastName,
    name: fullName(s),
    gender: s.gender,
    admissionNumber: s.admissionNumber,
    dateOfBirth: s.dateOfBirth ? day(s.dateOfBirth) : null,
    admissionDate: day(s.admissionDate),
    status: s.status,
    place,
    primaryGuardian: primary && link ? { id: primary._id.toString(), name: primary.name, relation: link.relation, mobile: primary.mobile ?? null } : null,
  };
}

/** The row a teacher who only teaches there reads: nobody's phone. */
const withoutPhone = (row: StudentRowDto): StudentRowDto => (row.primaryGuardian ? { ...row, primaryGuardian: { ...row.primaryGuardian, mobile: null } } : row);

async function guardiansOf(school: Types.ObjectId, students: IStudent[]) {
  const found = await Guardian.find({ tenantId: school, _id: { $in: students.flatMap((s) => s.guardians.map((g) => g.guardianId)) } }).lean<IGuardian[]>();
  return new Map(found.map((g) => [g._id.toString(), g]));
}

/**
 * Every class this login holds a post in or teaches a subject in, this year, in the school's class order. Nothing for a login that is not a
 * working teacher's, or before the school has a running year.
 */
export async function myClassesOf(tenantId: string, userId: string) {
  const teacher = await teacherOfUser(tenantId, userId);
  const yearId = teacher ? await AcademicYearService.activeYearId(tenantId) : null;
  if (!teacher || !yearId) return null;
  const me = teacher._id.toString();
  const [posts, world] = await Promise.all([classPostsOf(tenantId, teacher._id), loadWorld(tenantId, yearId)]);
  const found = new Map<string, { classId: Types.ObjectId; sectionId: Types.ObjectId | null; academicYearId: Types.ObjectId; post: ClassPost | null; subjects: string[] }>();
  for (const unit of taughtUnits(world)) {
    const { subjects } = taughtIn(world, unit.key, me);
    if (subjects.length > 0) found.set(unit.key, { classId: new Types.ObjectId(unit.classId), sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null, academicYearId: yearId, post: null, subjects });
  }
  for (const p of posts) {
    const key = unitKey(p.classId.toString(), p.sectionId?.toString() ?? null);
    found.set(key, { classId: p.classId, sectionId: p.sectionId, academicYearId: yearId, post: p.post, subjects: found.get(key)?.subjects ?? [] });
  }
  const described = await describeUnits(tenantId, [...found.values()]);
  const classes: MyClassRef[] = described.map((d) => ({ classId: d.ref.classId, sectionId: d.ref.sectionId, label: d.ref.label, post: d.post, subjects: d.subjects }));
  return { teacher, yearId, world, classes };
}

/** The one of my classes a request names (`sectionId` "none": the class itself), or undefined when it is not mine. */
export const pickClass = (classes: MyClassRef[], asked: { classId: string; sectionId: string }) =>
  classes.find((c) => c.classId === asked.classId && (c.sectionId ?? "none") === asked.sectionId);

/** One of my classes with who teaches it and its students (by roll number, then name). */
async function rosterOf(tenantId: string, teacherId: Types.ObjectId, yearId: Types.ObjectId, mine: MyClassRef) {
  const school = new Types.ObjectId(tenantId);
  const unit = { classId: new Types.ObjectId(mine.classId), sectionId: mine.sectionId ? new Types.ObjectId(mine.sectionId) : null };
  const [children, row, marks] = await Promise.all([
    childrenOf(tenantId, { classId: mine.classId, sectionId: mine.sectionId, yearId }),
    ClassTeacher.findOne({ tenantId: school, academicYearId: yearId, ...unit }).select("teacherId helperTeacherId").lean(),
    mine.post ? unitsAllowing(tenantId, teacherId, "attendance.mark") : [],
  ]);
  const ids = children.map((c) => new Types.ObjectId(c.id));
  const [students, places, teachers, headPosts, photos] = await Promise.all([
    Student.find({ tenantId: school, _id: { $in: ids } }).lean<IStudent[]>(),
    placesOf(school, yearId, ids),
    Teacher.find({ tenantId: school, isActive: true, _id: { $in: [row?.teacherId, row?.helperTeacherId].filter((id): id is Types.ObjectId => !!id) } }).select("name").lean(),
    // The class teacher's post here: "mother_teacher" says the class's week is kept that way (a helper is told so too).
    row?.teacherId ? classPostsOf(tenantId, row.teacherId) : [],
    // Each child's photo beside the name (2026-12-27, the owner: "My class mein bhi bachchon ki photo"); it opens large when tapped.
    PhotoService.manyOf(school, ids),
  ]);
  const guardians = await guardiansOf(school, students);
  const byId = new Map(students.map((s) => [s._id.toString(), s]));
  const named = (id: Types.ObjectId | null | undefined) => {
    const found = teachers.find((t) => id && t._id.equals(id));
    return found ? { id: found._id.toString(), name: found.name } : null;
  };
  return {
    ...mine,
    ...(marks.some((u) => sameUnit(u, unit)) ? { takesAttendance: true as const } : {}),
    classTeacher: named(row?.teacherId),
    helper: named(row?.helperTeacherId),
    motherWay: headPosts.some((p) => p.post === "mother_teacher" && sameUnit(p, unit)),
    students: children.flatMap((c) => {
      const s = byId.get(c.id);
      if (!s) return [];
      const full = { ...rowOf(s, places.get(c.id) ?? null, guardians), photo: photos.get(c.id) ?? null };
      return [mine.post ? full : withoutPhone(full)];
    }),
  };
}

/**
 * My class (2026-12-03): every class a teacher holds a post in or teaches. It is the post or the subject that gives it, not a permission.
 * The students are rows as on the school's Students page. A post holder (class teacher, Mother teacher, helper) reads one student's address,
 * health notes and parents with their phones; a teacher who only teaches there reads the parents' names and nothing more. The school's own
 * records (Aadhaar, category, religion, fees, documents) are not part of it for anyone here.
 */
export class MyClassService {
  /**
   * Students of any of my classes whose name or admission number holds the word, or whose roll number it is: who and where they sit, nothing
   * else. An exact roll or admission number comes first, then names that start with the word.
   */
  static async search(tenantId: string, userId: string, word: string) {
    const mine = await myClassesOf(tenantId, userId);
    if (!mine || mine.classes.length === 0) return { items: [], more: false };
    const school = new Types.ObjectId(tenantId);
    const classOf = new Map(mine.classes.map((c, order) => [unitKey(c.classId, c.sectionId), { ...c, order }]));
    const seats = await Enrolment.find({ tenantId: school, academicYearId: mine.yearId, classId: { $in: mine.classes.map((c) => new Types.ObjectId(c.classId)) }, ...seatedIn(mine.yearId) })
      .select("studentId classId sectionId rollNumber")
      .lean();
    const seatOf = new Map(
      seats.flatMap((e) => {
        const at = classOf.get(unitKey(e.classId.toString(), e.sectionId?.toString() ?? null));
        return at ? [[e.studentId.toString(), { at, rollNumber: e.rollNumber ?? null }] as const] : [];
      })
    );
    const students = await Student.find({ tenantId: school, _id: { $in: [...seatOf.keys()].map((id) => new Types.ObjectId(id)) }, ...seatedIn(mine.yearId) })
      .select("firstName lastName admissionNumber")
      .lean();

    const wanted = word.toLowerCase();
    const found = students
      .flatMap((s) => {
        const { at, rollNumber } = seatOf.get(s._id.toString())!;
        const name = fullName(s);
        const admission = s.admissionNumber.toLowerCase();
        const lower = name.toLowerCase();
        const rank = String(rollNumber) === wanted || admission === wanted ? 0 : lower.startsWith(wanted) ? 1 : lower.includes(wanted) || admission.includes(wanted) ? 2 : null;
        if (rank === null) return [];
        return [{ rank, order: at.order, item: { id: s._id.toString(), name, admissionNumber: s.admissionNumber, rollNumber, classId: at.classId, sectionId: at.sectionId, classLabel: at.label } }];
      })
      .sort((a, b) => a.rank - b.rank || a.order - b.order || a.item.name.localeCompare(b.item.name));
    return { items: found.slice(0, FOUND_LIMIT).map((f) => f.item), more: found.length > FOUND_LIMIT };
  }

  /**
   * My classes, and the students of the one asked for (their own class first when none is asked). `given`: the classes whose attendance this
   * teacher was handed for today, held or not (the app opens their day sheet).
   */
  static async get(tenantId: string, userId: string, query: { classId?: string; sectionId: string }) {
    const mine = await myClassesOf(tenantId, userId);
    const covered = mine ? await coveredToday(tenantId, mine.teacher._id) : [];
    const given = covered.length > 0 ? await describeUnits(tenantId, covered.map((u) => ({ ...u, academicYearId: mine!.yearId }))) : [];
    const classes = mine?.classes ?? [];
    const asked = query.classId ? pickClass(classes, { classId: query.classId, sectionId: query.sectionId }) : (classes.find((c) => c.post) ?? classes[0]);
    if (query.classId && !asked) throw NO_ACCESS();
    return {
      classes,
      open: mine && asked ? await rosterOf(tenantId, mine.teacher._id, mine.yearId, asked) : null,
      ...(given.length > 0 ? { given: given.map((d) => ({ classId: d.ref.classId, sectionId: d.ref.sectionId, label: d.ref.label })) } : {}),
    };
  }

  /** One student of one of my classes; 404 for any other child. */
  static async student(tenantId: string, userId: string, studentId: string) {
    const mine = await myClassesOf(tenantId, userId);
    const school = new Types.ObjectId(tenantId);
    const seat = mine ? await Enrolment.findOne({ tenantId: school, studentId, academicYearId: mine.yearId, status: "active" }).select("classId sectionId").lean() : null;
    const here = seat ? mine?.classes.find((c) => sameUnit(c, { classId: seat.classId, sectionId: seat.sectionId ?? null })) : undefined;
    if (!mine || !here) throw STUDENT_NOT_FOUND();
    const s = await Student.findOne({ tenantId: school, _id: studentId, status: "active" }).lean<IStudent>();
    if (!s) throw STUDENT_NOT_FOUND();
    const [places, guardians] = await Promise.all([placesOf(school, mine.yearId, [s._id]), guardiansOf(school, [s])]);
    const row = rowOf(s, places.get(studentId) ?? null, guardians);
    // The primary parent first.
    const parents = [...s.guardians]
      .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
      .flatMap((link) => {
        const g = guardians.get(link.guardianId.toString());
        return g ? [{ g: parentOf(link, g), link }] : [];
      });
    if (!here.post) return { ...withoutPhone(row), guardians: parents.map(({ g, link }) => ({ name: g.name, relation: link.relation, isPrimary: link.isPrimary })) };
    return {
      ...row,
      bloodGroup: s.bloodGroup ?? null,
      address: addressOf(s.address),
      emergencyMobile: s.emergencyMobile ?? null,
      medicalNotes: s.medicalNotes ?? null,
      guardians: parents.map(({ g, link }) => ({ name: g.name, relation: link.relation, isPrimary: link.isPrimary, mobile: g.mobile ?? null, alternateMobile: g.alternateMobile ?? null, occupation: g.occupation ?? null })),
    };
  }
}
