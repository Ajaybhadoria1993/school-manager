import { Schema, model, type Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

/**
 * `StudentFeedback` (2026-12-18, the owner): a note a teacher of a class writes about one child, as many as they like, each with its day and
 * time. Only the child's class teacher and the school read it, never the parent and never the class's other teachers; the writer reads back
 * their own. Never changed or taken away once written. docs/feedback.md.
 */
export const MAX_FEEDBACK = 1000;

export interface IStudentFeedback {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  studentId: Types.ObjectId;
  /** The class (and section) the child was in when it was written. */
  classId: Types.ObjectId;
  sectionId: Types.ObjectId | null;
  text: string;
  author: { userId: Types.ObjectId; teacherId: Types.ObjectId; name: string };
  createdAt: Date;
  updatedAt: Date;
}

const studentFeedbackSchema = new Schema<IStudentFeedback>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true },
    studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true },
    classId: { type: Schema.Types.ObjectId, ref: "SchoolClass", required: true },
    sectionId: { type: Schema.Types.ObjectId, ref: "Section", default: null },
    text: { type: String, required: true, trim: true, maxlength: MAX_FEEDBACK },
    author: {
      type: new Schema(
        {
          userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
          teacherId: { type: Schema.Types.ObjectId, ref: "Teacher", required: true },
          name: { type: String, required: true },
        },
        { _id: false }
      ),
      required: true,
    },
  },
  { timestamps: true }
);
studentFeedbackSchema.plugin(tenantScope);
studentFeedbackSchema.index({ tenantId: 1, studentId: 1, createdAt: -1 });

export const StudentFeedback = model<IStudentFeedback>("StudentFeedback", studentFeedbackSchema);
