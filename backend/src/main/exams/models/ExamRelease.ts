import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

/**
 * A child's result of an exam sent to their parents (2026-12-22, the owner: "jab tak school publish nahi chahta, parent apne child ka marksheet nahi dekh sakta;
 * school fees dekh kar bheje, ya kisi bhi condition mein bheje"). A class that is published by this rule (`ExamPublish.byChild`) shows a child's marks, report
 * card and marksheet to their parents only while the child has a record here that is not taken back. The school decides child by child; `withDues` keeps what
 * the child still owed on the day it was sent anyway (0: sent with no due), so the school can say why afterwards. Never deleted: taking it back sets `withdrawnAt`.
 */
export interface IExamRelease {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  examId: Types.ObjectId;
  classId: Types.ObjectId;
  sectionId: Types.ObjectId | null;
  studentId: Types.ObjectId;
  releasedAt: Date;
  releasedBy: { userId: Types.ObjectId; name: string; role: string };
  /** What the child owed (fees due by that day) when the school sent it. */
  withDues: number;
  withdrawnAt: Date | null;
  /** When the parents were told. Set once, so sending again after a take back rings nobody a second time; emptied when a teacher changes a mark (the result is new to them). */
  notifiedAt?: Date | null;
  /** A teacher changed a mark after the child was sent, which took the result back from the parents (2027-01-01): the school is asked to check and send again. */
  marksChangedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const person = new Schema({ userId: { type: Schema.Types.ObjectId, ref: "User", required: true }, name: { type: String, required: true }, role: { type: String, required: true } }, { _id: false });

const examReleaseSchema = new Schema<IExamRelease>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true },
    examId: { type: Schema.Types.ObjectId, ref: "Exam", required: true },
    classId: { type: Schema.Types.ObjectId, ref: "SchoolClass", required: true },
    sectionId: { type: Schema.Types.ObjectId, ref: "Section", default: null },
    studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true },
    releasedAt: { type: Date, required: true },
    releasedBy: { type: person, required: true },
    withDues: { type: Number, default: 0, min: 0 },
    withdrawnAt: { type: Date, default: null },
    notifiedAt: { type: Date, default: null },
    marksChangedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

examReleaseSchema.plugin(tenantScope);
examReleaseSchema.index({ tenantId: 1, examId: 1, studentId: 1 }, { unique: true, name: "one_release_record_per_exam_and_child" });
examReleaseSchema.index({ tenantId: 1, examId: 1, classId: 1, sectionId: 1 });

export const ExamRelease = model<IExamRelease>("ExamRelease", examReleaseSchema);
