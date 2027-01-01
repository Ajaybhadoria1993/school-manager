import { Schema, model, Types } from "mongoose";
import { MAX_EXAM_NAME } from "../../exams/constants";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { MARKSHEET_FIELD_KEYS, MARKSHEET_FIELD_SIZES, MARKSHEET_SUMMARY_KEYS } from "../marksheet.constants";

/**
 * **Not written any more (2027-01-01).** The marks table comes from the exam timetable and the design is on the school's letterhead; what is kept here is only
 * read for a school that made its design before that and has not saved it since (MarksheetService.design). Nothing of it is deleted.
 *
 * One marksheet format of a school ("Nursery to UKG", "Class 1 to 5"): what is between the school's header and footer, for the classes chosen. A class
 * is on one template at most (MarksheetService). A format, not a record of a session: the same every year until the school changes it.
 */
export interface IMarksheetTemplate {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  name: string;
  nameKey: string;
  classIds: Types.ObjectId[];
  studentFields: { key: (typeof MARKSHEET_FIELD_KEYS)[number]; label: string; size: (typeof MARKSHEET_FIELD_SIZES)[number] }[];
  /** A line over the marks table ("Statement Of Marks"). This and the three below: null when the sheet does not have it. */
  tableTitle: string | null;
  /** The column at the right of each line that adds its exams up ("Grand Total"). */
  totalColumn: string | null;
  /** The rows under the subjects that add each exam up, and say its per cent. */
  totalRow: string | null;
  percentageRow: string | null;
  /** The bottom lines two to a row. */
  summaryPairs: boolean;
  /**
   * An exam's column: `counts` per cent of what it holds goes into the final total. `exam` is the name of the school's exam whose marks go in it
   * (by name, so it is that exam every year); null: the exam named as the column is.
   */
  columns: { label: string; counts: number; exam?: string | null }[];
  /**
   * A subject is one line or several ("Written", "Oral"; a single line may have no name). `cells` has a box for every column: the
   * marks that line is out of in that exam, "grade", or null when the exam does not have it.
   */
  subjects: { name: string; parts: { name: string; cells: (number | "grade" | null)[] }[] }[];
  /** The lines under the marks, in order. "custom" is a line of the school's own, left to be written. */
  summary: { key: (typeof MARKSHEET_SUMMARY_KEYS)[number]; label: string }[];
  createdAt: Date;
  updatedAt: Date;
}

const once = { _id: false };
const studentField = new Schema({ key: { type: String, enum: MARKSHEET_FIELD_KEYS, required: true }, label: { type: String, required: true, trim: true, maxlength: 40 }, size: { type: String, enum: MARKSHEET_FIELD_SIZES, default: "half" } }, once);
/** A part of the sheet the school can leave out: null is left out. */
const optional = { type: String, default: null, trim: true, maxlength: 40 };
const column = new Schema({ label: { type: String, required: true, trim: true, maxlength: 30 }, counts: { type: Number, default: 100 }, exam: { type: String, default: null, trim: true, maxlength: MAX_EXAM_NAME } }, once);
const part = new Schema({ name: { type: String, default: "", trim: true, maxlength: 20 }, cells: { type: [Schema.Types.Mixed], default: [] } }, once);
const subject = new Schema({ name: { type: String, required: true, trim: true, maxlength: 60 }, parts: { type: [part], default: [] } }, once);
const summaryLine = new Schema({ key: { type: String, enum: MARKSHEET_SUMMARY_KEYS, required: true }, label: { type: String, required: true, trim: true, maxlength: 40 } }, once);

const marksheetTemplateSchema = new Schema<IMarksheetTemplate>(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    nameKey: { type: String, required: true },
    classIds: { type: [{ type: Schema.Types.ObjectId, ref: "SchoolClass" }], default: [] },
    studentFields: { type: [studentField], default: [] },
    columns: { type: [column], default: [] },
    subjects: { type: [subject], default: [] },
    summary: { type: [summaryLine], default: [] },
    tableTitle: optional,
    totalColumn: optional,
    totalRow: optional,
    percentageRow: optional,
    summaryPairs: { type: Boolean, default: false },
  },
  { timestamps: true }
);

marksheetTemplateSchema.plugin(tenantScope);
marksheetTemplateSchema.index({ tenantId: 1, nameKey: 1 }, { unique: true, name: "one_marksheet_template_per_name" });

export const MarksheetTemplate = model<IMarksheetTemplate>("MarksheetTemplate", marksheetTemplateSchema);
