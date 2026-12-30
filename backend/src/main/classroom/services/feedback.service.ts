import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { Notify } from "../../notifications/services/events";
import { ClassTeacher } from "../../staff/models/ClassTeacher";
import { Teacher } from "../../staff/models/Teacher";
import { Enrolment } from "../../students/models/Enrolment";
import { Student } from "../../students/models/Student";
import { fullName, STUDENT_NOT_FOUND } from "../../students/services/shared";
import { loadWorld, unitKey } from "../../timetable/services/world";
import { personOf } from "../../users/services/personOf";
import { MAX_FEEDBACK_REPLIES, StudentFeedback, type IFeedbackAuthor, type IStudentFeedback } from "../models/StudentFeedback";
import { RUNNER_ROLES, sameUnit } from "./access";
import { myClassesOf } from "./myClass.service";

/** How many notes one read gives (newest first): a child gets a few a term, this is far beyond it. */
const READ_LIMIT = 200;
const NOTE_NOT_FOUND = () => ApiError.notFound("Feedback not found", "FEEDBACK_NOT_FOUND");
const TOO_MANY = () => ApiError.badRequest(`A note keeps up to ${MAX_FEEDBACK_REPLIES} replies.`, "TOO_MANY_REPLIES");

/** The school's writers as a note names them ("Katil (School admin)"). */
export const SCHOOL_WRITER: Record<string, string> = { school_admin: "School admin", principal: "Principal" };
export const writerOf = (author: { name: string; role?: string | null }) => ({ name: author.name, role: author.role ? (SCHOOL_WRITER[author.role] ?? null) : null });

export interface FeedbackReplyDto {
  id: string;
  text: string;
  createdAt: string;
  author: { name: string; role: string | null };
  mine: boolean;
}

export interface FeedbackDto {
  id: string;
  text: string;
  createdAt: string;
  /** `role`: "School admin" or "Principal" when the school wrote it; null for a teacher. */
  author: { name: string; role: string | null };
  /** Written by the caller themselves. */
  mine: boolean;
  /** The subject teachers the school's note also went to (2026-12-30). */
  sharedWith: string[];
  /** The answers under it, oldest first (2026-12-30). */
  replies: FeedbackReplyDto[];
}

/** One teacher of a child's class, for the school to choose whom its note also goes to. */
export interface FeedbackTeacherDto {
  id: string;
  name: string;
  subjects: string[];
}

type NoteFields = Pick<IStudentFeedback, "_id" | "text" | "createdAt" | "author"> & Partial<Pick<IStudentFeedback, "sharedWith" | "replies">>;

export const toDto = (f: NoteFields, userId: string): FeedbackDto => ({
  id: f._id.toString(),
  text: f.text,
  createdAt: f.createdAt.toISOString(),
  author: writerOf(f.author),
  mine: f.author.userId.toString() === userId,
  sharedWith: (f.sharedWith ?? []).map((t) => t.name),
  replies: (f.replies ?? []).map((r) => ({ id: r._id.toString(), text: r.text, createdAt: r.createdAt.toISOString(), author: writerOf(r.author), mine: r.author.userId.toString() === userId })),
});

/**
 * Feedback about a child (docs/feedback.md). A teacher writes about the children of the classes they hold a post in or teach (the same
 * classes as My class); the school (admin, principal) about any child with a class this year. Read: the school every note, the child's class
 * teacher (or Mother teacher) every note about the children of their class, any other teacher the notes they wrote and the school's notes that
 * were sent to them. Everyone who reads a note may answer it. A parent has no way in.
 */
export class FeedbackService {
  /** The seat of a child in one of this teacher's classes this year (with the post they hold there), or null: it is not their child. */
  private static async seatOf(tenantId: string, userId: string, studentId: string | Types.ObjectId) {
    const mine = await myClassesOf(tenantId, userId);
    if (!mine) return null;
    const seat = await Enrolment.findOne({ tenantId: new Types.ObjectId(tenantId), studentId: new Types.ObjectId(studentId.toString()), academicYearId: mine.yearId, status: "active" })
      .select("classId sectionId")
      .lean();
    if (!seat) return null;
    const unit = { classId: seat.classId, sectionId: seat.sectionId ?? null };
    const here = mine.classes.find((c) => sameUnit(c, unit));
    return here ? { mine, unit, head: here.post === "class_teacher" || here.post === "mother_teacher" } : null;
  }

  /** An active child's class this year, for the school: refused when they have none (or left). */
  private static async placeOf(tenantId: string, studentId: string) {
    const school = new Types.ObjectId(tenantId);
    const [student, yearId] = await Promise.all([
      Student.findOne({ tenantId: school, _id: studentId, status: "active" }).select("firstName lastName").lean(),
      AcademicYearService.activeYearId(tenantId),
    ]);
    const seat = student && yearId ? await Enrolment.findOne({ tenantId: school, studentId: student._id, academicYearId: yearId, status: "active" }).select("classId sectionId").lean() : null;
    if (!student || !yearId || !seat) throw STUDENT_NOT_FOUND();
    return { student, yearId, unit: { classId: seat.classId, sectionId: seat.sectionId ?? null } };
  }

  /** The class teacher of a class this year, by name; null when it has none. */
  private static async classTeacherOf(tenantId: string, yearId: Types.ObjectId, unit: { classId: Types.ObjectId; sectionId: Types.ObjectId | null }) {
    const school = new Types.ObjectId(tenantId);
    const row = await ClassTeacher.findOne({ tenantId: school, academicYearId: yearId, classId: unit.classId, sectionId: unit.sectionId }).select("teacherId").lean();
    const teacher = row ? await Teacher.findOne({ tenantId: school, _id: row.teacherId }).select("name").lean() : null;
    return teacher ? { id: teacher._id.toString(), name: teacher.name } : null;
  }

  /**
   * The teachers of a child's class, for the school to choose whom its note also goes to (2026-12-30): its class teacher, and each teacher who
   * teaches it a subject (from the subject list and the timetable), with those subjects. The class teacher always reads the note.
   */
  static async teachersOf(tenantId: string, studentId: string): Promise<{ classTeacher: { id: string; name: string } | null; teachers: FeedbackTeacherDto[] }> {
    const { yearId, unit } = await FeedbackService.placeOf(tenantId, studentId);
    const [classTeacher, world] = await Promise.all([FeedbackService.classTeacherOf(tenantId, yearId, unit), loadWorld(tenantId, yearId)]);
    const key = unitKey(unit.classId.toString(), unit.sectionId ? unit.sectionId.toString() : null);
    const subjectsOf = new Map<string, Set<string>>();
    const add = (teacherId: string | null | undefined, subject: string) => {
      if (!teacherId) return;
      subjectsOf.set(teacherId, (subjectsOf.get(teacherId) ?? new Set<string>()).add(subject));
    };
    const allotted = world.allotments.get(key);
    for (const a of allotted?.values() ?? []) add(a.teacherId, a.subjectName);
    const timetable = world.timetables.get(key);
    if (timetable?.status === "published") {
      for (const cell of timetable.cells) {
        for (const lesson of cell.lessons) add(lesson.teacherId ?? allotted?.get(lesson.subjectId)?.teacherId ?? null, world.subjects.get(lesson.subjectId)?.name ?? "A subject");
      }
    }
    const ids = [...subjectsOf.keys()].filter((id) => id !== classTeacher?.id && Types.ObjectId.isValid(id));
    const people = ids.length ? await Teacher.find({ tenantId: new Types.ObjectId(tenantId), isActive: true, _id: { $in: ids.map((id) => new Types.ObjectId(id)) } }).select("name").lean() : [];
    const teachers = people
      .map((t) => ({ id: t._id.toString(), name: t.name, subjects: [...(subjectsOf.get(t._id.toString()) ?? [])].sort((a, b) => a.localeCompare(b)) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return { classTeacher, teachers };
  }

  /** A teacher writes a note about a child of their class. */
  static async add(tenantId: string, userId: string, input: { studentId: string; text: string }): Promise<FeedbackDto> {
    const seat = await FeedbackService.seatOf(tenantId, userId, input.studentId);
    const student = seat ? await Student.findOne({ tenantId: new Types.ObjectId(tenantId), _id: input.studentId, status: "active" }).select("firstName lastName").lean() : null;
    if (!seat || !student) throw STUDENT_NOT_FOUND();
    const { teacher, yearId } = seat.mine;
    const made = await StudentFeedback.create({
      tenantId: new Types.ObjectId(tenantId),
      academicYearId: yearId,
      studentId: student._id,
      classId: seat.unit.classId,
      sectionId: seat.unit.sectionId,
      text: input.text,
      author: { userId: new Types.ObjectId(userId), teacherId: teacher._id, name: teacher.name },
    });
    Notify.studentFeedback(tenantId, userId, {
      studentId: student._id.toString(),
      studentName: fullName(student),
      writer: teacher.name,
      text: made.text,
      unit: { classId: seat.unit.classId.toString(), sectionId: seat.unit.sectionId ? seat.unit.sectionId.toString() : null },
    });
    return toDto(made, userId);
  }

  /**
   * The school writes a note about a child (2026-12-30, the owner: "admin bhi feedback de paye ... uss class k teacher ko uss bacche ka feedback
   * mille"): any active child with a class this year. The child's class teacher reads it and hears it on the bell, with the school; so do the
   * subject teachers the school chose (`alsoTeachers`, teachers of that class only). The answer names whom it went to: `classTeachers` (none: only
   * the school reads it until the class has one) and `sharedWith`.
   */
  static async addAsSchool(
    tenantId: string,
    caller: { userId: string; role: string },
    input: { studentId: string; text: string; alsoTeachers?: string[] }
  ): Promise<FeedbackDto & { classTeachers: string[] }> {
    const school = new Types.ObjectId(tenantId);
    const { student, yearId, unit } = await FeedbackService.placeOf(tenantId, input.studentId);
    const wanted = [...new Set(input.alsoTeachers ?? [])];
    const { classTeacher, teachers } = wanted.length > 0 ? await FeedbackService.teachersOf(tenantId, input.studentId) : { classTeacher: await FeedbackService.classTeacherOf(tenantId, yearId, unit), teachers: [] };
    // The class teacher reads it anyway; any other id must be a teacher of this child's class.
    const chosen = wanted.filter((id) => id !== classTeacher?.id).map((id) => teachers.find((t) => t.id === id));
    if (chosen.some((t) => !t)) throw ApiError.badRequest("Choose teachers of this child's class", "FEEDBACK_TEACHER_NOT_IN_CLASS");
    const sharedWith = (chosen as FeedbackTeacherDto[]).map((t) => ({ teacherId: new Types.ObjectId(t.id), name: t.name }));
    const by = await personOf(caller.userId);
    const made = await StudentFeedback.create({
      tenantId: school,
      academicYearId: yearId,
      studentId: student._id,
      ...unit,
      text: input.text,
      author: { userId: by.userId, teacherId: null, name: by.name, role: caller.role },
      sharedWith,
    });
    Notify.studentFeedback(tenantId, caller.userId, {
      studentId: student._id.toString(),
      studentName: fullName(student),
      writer: by.name,
      text: made.text,
      unit: { classId: unit.classId.toString(), sectionId: unit.sectionId ? unit.sectionId.toString() : null },
      alsoTeacherIds: sharedWith.map((t) => t.teacherId.toString()),
    });
    return { ...toDto(made, caller.userId), classTeachers: classTeacher ? [classTeacher.name] : [] };
  }

  /** May this caller read (and so answer) this note: the school always; a teacher of the child's class who heads it, wrote it, or was sent it. */
  private static async mayRead(tenantId: string, caller: { userId: string; role: string }, note: Pick<IStudentFeedback, "studentId" | "author" | "sharedWith">) {
    if (RUNNER_ROLES.includes(caller.role)) return true;
    if (caller.role !== "teacher") return false;
    const seat = await FeedbackService.seatOf(tenantId, caller.userId, note.studentId);
    if (!seat) return false;
    const me = seat.mine.teacher._id;
    return seat.head || note.author.userId.toString() === caller.userId || (note.sharedWith ?? []).some((t) => t.teacherId.equals(me));
  }

  /** "Is there such a note of this school": asked before the body is read (404 before 400). */
  static async exists(tenantId: string, id: string): Promise<void> {
    if (!(await StudentFeedback.exists({ tenantId: new Types.ObjectId(tenantId), _id: id }))) throw NOTE_NOT_FOUND();
  }

  /**
   * An answer under a note (2026-12-30, the owner: the class teacher answers what the school wrote, and the school hears it). Whoever may read the
   * note answers it; the others on it hear it on the bell: the school, the child's class teacher, the note's writer and the teachers it was sent to.
   */
  static async reply(tenantId: string, caller: { userId: string; role: string }, id: string, text: string): Promise<FeedbackDto> {
    const school = new Types.ObjectId(tenantId);
    const note = await StudentFeedback.findOne({ tenantId: school, _id: id }).lean();
    if (!note || !(await FeedbackService.mayRead(tenantId, caller, note))) throw NOTE_NOT_FOUND();
    if (note.replies.length >= MAX_FEEDBACK_REPLIES) throw TOO_MANY();
    let author: IFeedbackAuthor;
    if (RUNNER_ROLES.includes(caller.role)) {
      const by = await personOf(caller.userId);
      author = { userId: by.userId, teacherId: null, name: by.name, role: caller.role };
    } else {
      const seat = (await FeedbackService.seatOf(tenantId, caller.userId, note.studentId))!;
      author = { userId: new Types.ObjectId(caller.userId), teacherId: seat.mine.teacher._id, name: seat.mine.teacher.name, role: null };
    }
    const reply = { _id: new Types.ObjectId(), text, author, createdAt: new Date() };
    // Room is checked again as it is added: two answers at the same moment cannot pass the limit.
    const changed = await StudentFeedback.findOneAndUpdate(
      { tenantId: school, _id: note._id, [`replies.${MAX_FEEDBACK_REPLIES - 1}`]: { $exists: false } },
      { $push: { replies: reply } },
      { new: true }
    ).lean();
    if (!changed) throw TOO_MANY();
    const student = await Student.findOne({ tenantId: school, _id: note.studentId }).select("firstName lastName").lean();
    Notify.feedbackReply(tenantId, caller.userId, {
      studentId: note.studentId.toString(),
      studentName: student ? fullName(student) : "a child",
      writer: author.name,
      text,
      unit: { classId: note.classId.toString(), sectionId: note.sectionId ? note.sectionId.toString() : null },
      teacherIds: [note.author.teacherId, ...note.sharedWith.map((t) => t.teacherId)].filter((t): t is Types.ObjectId => !!t).map((t) => t.toString()),
    });
    return toDto(changed, caller.userId);
  }

  /** The notes about a child that this caller may read, newest first. */
  static async list(tenantId: string, caller: { userId: string; role: string }, studentId: string): Promise<{ canSeeAll: boolean; items: FeedbackDto[] }> {
    const school = new Types.ObjectId(tenantId);
    let all: boolean;
    let teacherId: Types.ObjectId | null = null;
    if (RUNNER_ROLES.includes(caller.role)) {
      if (!(await Student.exists({ tenantId: school, _id: studentId }))) throw STUDENT_NOT_FOUND();
      all = true;
    } else {
      const seat = await FeedbackService.seatOf(tenantId, caller.userId, studentId);
      if (!seat) throw STUDENT_NOT_FOUND();
      all = seat.head;
      teacherId = seat.mine.teacher._id;
    }
    // A teacher who does not head the class: the notes they wrote, and the school's notes sent to them.
    const theirs = all ? {} : { $or: [{ "author.userId": new Types.ObjectId(caller.userId) }, { "sharedWith.teacherId": teacherId }] };
    const rows = await StudentFeedback.find({ tenantId: school, studentId: new Types.ObjectId(studentId), ...theirs })
      .sort({ createdAt: -1, _id: -1 })
      .limit(READ_LIMIT)
      .lean();
    return { canSeeAll: all, items: rows.map((r) => toDto(r, caller.userId)) };
  }
}
