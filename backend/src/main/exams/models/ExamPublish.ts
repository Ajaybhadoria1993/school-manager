import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

/**
 * An exam's results published for one class (section) (2026-12-17, the owner: "class teacher publish karega tab parent ko marks dikhenge"). Until a
 * class is published a parent sees no mark of their child in that exam, no report card and no marks bell. The class teacher (or the school) publishes
 * once every child has a result in every paper. Never deleted: taking it back sets `withdrawnAt`, and publishing again clears it, so the record keeps who
 * published and when. A missing record is the same as a withdrawn one: not published.
 */
export interface IExamPublish {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  examId: Types.ObjectId;
  classId: Types.ObjectId;
  /** null for a class that has no sections: the class is the unit. */
  sectionId: Types.ObjectId | null;
  publishedAt: Date;
  publishedBy: { userId: Types.ObjectId; name: string; role: string };
  /** When it was taken back; null while it is published. */
  withdrawnAt: Date | null;
  /**
   * True from 2026-12-22 (the owner: the school sends each child's result to the parents, seeing the fees): the parents of a child see it only while the child has an
   * ExamRelease. A record without it (published before) shows the class to every parent, as it always did.
   */
  byChild?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const person = new Schema({ userId: { type: Schema.Types.ObjectId, ref: "User", required: true }, name: { type: String, required: true }, role: { type: String, required: true } }, { _id: false });

const examPublishSchema = new Schema<IExamPublish>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true },
    examId: { type: Schema.Types.ObjectId, ref: "Exam", required: true },
    classId: { type: Schema.Types.ObjectId, ref: "SchoolClass", required: true },
    sectionId: { type: Schema.Types.ObjectId, ref: "Section", default: null },
    publishedAt: { type: Date, required: true },
    publishedBy: { type: person, required: true },
    withdrawnAt: { type: Date, default: null },
    byChild: { type: Boolean, default: false },
  },
  { timestamps: true }
);

examPublishSchema.plugin(tenantScope);
examPublishSchema.index({ tenantId: 1, examId: 1, classId: 1, sectionId: 1 }, { unique: true, name: "one_publish_record_per_exam_and_class" });

export const ExamPublish = model<IExamPublish>("ExamPublish", examPublishSchema);
