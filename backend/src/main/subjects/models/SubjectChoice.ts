import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

/**
 * Which subjects ONE child takes in ONE academic year, where that is not simply "everything their class studies" (2026-12-22, the owner:
 * "baccho ne kya konsa subject liya h"): the one they chose of a choice (Sanskrit or French), and the ones they do not take (an optional
 * subject, an exemption). A child with no record takes every subject of their section. The rule is `services/choices.ts`.
 */
export interface ISubjectChoice {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  studentId: Types.ObjectId;
  /** The subjects chosen of a choice. */
  takes: Types.ObjectId[];
  notTaking: Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const subjectIds = { type: [{ type: Schema.Types.ObjectId, ref: "Subject" }], default: [] };

const subjectChoiceSchema = new Schema<ISubjectChoice>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true },
    studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true },
    takes: subjectIds,
    notTaking: subjectIds,
  },
  { timestamps: true }
);

subjectChoiceSchema.plugin(tenantScope);
subjectChoiceSchema.index({ tenantId: 1, academicYearId: 1, studentId: 1 }, { unique: true, name: "one_subject_choice_per_child_and_year" });

export const SubjectChoice = model<ISubjectChoice>("SubjectChoice", subjectChoiceSchema);
