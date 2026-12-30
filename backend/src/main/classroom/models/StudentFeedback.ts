import { Schema, model, type Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

/**
 * `StudentFeedback` (2026-12-18, the owner): a note a teacher of a class writes about one child, as many as they like, each with its day and
 * time. Only the child's class teacher and the school read it, never the parent and never the class's other teachers; the writer reads back
 * their own. Never changed or taken away once written. docs/feedback.md.
 */
export const MAX_FEEDBACK = 1000;
/** A note keeps this many replies (2026-12-30): a talk about one child, not a chat. */
export const MAX_FEEDBACK_REPLIES = 50;

/** Who wrote a note or a reply: a teacher (`teacherId`), or the school (`teacherId` null, `role` school_admin / principal). */
export interface IFeedbackAuthor {
  userId: Types.ObjectId;
  teacherId: Types.ObjectId | null;
  name: string;
  role?: string | null;
}

/** An answer under a note (2026-12-30, the owner: the class teacher answers the school's note, the school hears it). Never changed once written. */
export interface IFeedbackReply {
  _id: Types.ObjectId;
  text: string;
  author: IFeedbackAuthor;
  createdAt: Date;
}

export interface IStudentFeedback {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  studentId: Types.ObjectId;
  /** The class (and section) the child was in when it was written. */
  classId: Types.ObjectId;
  sectionId: Types.ObjectId | null;
  text: string;
  /**
   * Who wrote it: a teacher (`teacherId`), or since 2026-12-30 the school itself (the owner: "admin bhi feedback de paye"), then `teacherId` is
   * null and `role` is the writer's (school_admin, principal). The child's class teacher reads either.
   */
  author: IFeedbackAuthor;
  /** The school's note may also go to some of the child's subject teachers (2026-12-30), named as they were then; they read it and its replies. */
  sharedWith: { teacherId: Types.ObjectId; name: string }[];
  replies: IFeedbackReply[];
  createdAt: Date;
  updatedAt: Date;
}

const authorSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    teacherId: { type: Schema.Types.ObjectId, ref: "Teacher", default: null },
    name: { type: String, required: true },
    role: { type: String, default: null },
  },
  { _id: false }
);
const replySchema = new Schema<IFeedbackReply>({
  text: { type: String, required: true, trim: true, maxlength: MAX_FEEDBACK },
  author: { type: authorSchema, required: true },
  createdAt: { type: Date, required: true },
});

const studentFeedbackSchema = new Schema<IStudentFeedback>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true },
    studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true },
    classId: { type: Schema.Types.ObjectId, ref: "SchoolClass", required: true },
    sectionId: { type: Schema.Types.ObjectId, ref: "Section", default: null },
    text: { type: String, required: true, trim: true, maxlength: MAX_FEEDBACK },
    author: { type: authorSchema, required: true },
    sharedWith: {
      type: [new Schema({ teacherId: { type: Schema.Types.ObjectId, ref: "Teacher", required: true }, name: { type: String, required: true } }, { _id: false })],
      default: [],
    },
    replies: { type: [replySchema], default: [] },
  },
  { timestamps: true }
);
studentFeedbackSchema.plugin(tenantScope);
studentFeedbackSchema.index({ tenantId: 1, studentId: 1, createdAt: -1 });
// The Inbox by class (2026-12-30), newest first.
studentFeedbackSchema.index({ tenantId: 1, classId: 1, createdAt: -1 });

export const StudentFeedback = model<IStudentFeedback>("StudentFeedback", studentFeedbackSchema);
