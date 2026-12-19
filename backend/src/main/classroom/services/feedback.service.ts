import { Types } from "mongoose";
import { Notify } from "../../notifications/services/events";
import { Enrolment } from "../../students/models/Enrolment";
import { Student } from "../../students/models/Student";
import { fullName, STUDENT_NOT_FOUND } from "../../students/services/shared";
import { StudentFeedback, type IStudentFeedback } from "../models/StudentFeedback";
import { RUNNER_ROLES, sameUnit } from "./access";
import { myClassesOf } from "./myClass.service";

/** How many notes one read gives (newest first): a child gets a few a term, this is far beyond it. */
const READ_LIMIT = 200;

export interface FeedbackDto {
  id: string;
  text: string;
  createdAt: string;
  author: { name: string };
  /** Written by the caller themselves. */
  mine: boolean;
}

const toDto = (f: Pick<IStudentFeedback, "_id" | "text" | "createdAt" | "author">, userId: string): FeedbackDto => ({
  id: f._id.toString(),
  text: f.text,
  createdAt: f.createdAt.toISOString(),
  author: { name: f.author.name },
  mine: f.author.userId.toString() === userId,
});

/**
 * Feedback about a child (docs/feedback.md). A teacher writes about the children of the classes they hold a post in or teach (the same
 * classes as My class). Read: the school every note, the child's class teacher (or Mother teacher) every teacher's note about the children
 * of their class, any other teacher only their own. A parent has no way in.
 */
export class FeedbackService {
  /** The seat of a child in one of this teacher's classes this year (with the post they hold there), or null: it is not their child. */
  private static async seatOf(tenantId: string, userId: string, studentId: string) {
    const mine = await myClassesOf(tenantId, userId);
    if (!mine) return null;
    const seat = await Enrolment.findOne({ tenantId: new Types.ObjectId(tenantId), studentId: new Types.ObjectId(studentId), academicYearId: mine.yearId, status: "active" })
      .select("classId sectionId")
      .lean();
    if (!seat) return null;
    const unit = { classId: seat.classId, sectionId: seat.sectionId ?? null };
    const here = mine.classes.find((c) => sameUnit(c, unit));
    return here ? { mine, unit, head: here.post === "class_teacher" || here.post === "mother_teacher" } : null;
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

  /** The notes about a child that this caller may read, newest first. */
  static async list(tenantId: string, caller: { userId: string; role: string }, studentId: string): Promise<{ canSeeAll: boolean; items: FeedbackDto[] }> {
    const school = new Types.ObjectId(tenantId);
    let all: boolean;
    if (RUNNER_ROLES.includes(caller.role)) {
      if (!(await Student.exists({ tenantId: school, _id: studentId }))) throw STUDENT_NOT_FOUND();
      all = true;
    } else {
      const seat = await FeedbackService.seatOf(tenantId, caller.userId, studentId);
      if (!seat) throw STUDENT_NOT_FOUND();
      all = seat.head;
    }
    const rows = await StudentFeedback.find({ tenantId: school, studentId: new Types.ObjectId(studentId), ...(all ? {} : { "author.userId": new Types.ObjectId(caller.userId) }) })
      .sort({ createdAt: -1, _id: -1 })
      .limit(READ_LIMIT)
      .lean();
    return { canSeeAll: all, items: rows.map((r) => toDto(r, caller.userId)) };
  }
}
