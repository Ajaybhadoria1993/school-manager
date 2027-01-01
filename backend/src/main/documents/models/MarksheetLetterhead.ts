import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { DEFAULT_LETTERHEAD, MARKSHEET_FIELD_KEYS, MARKSHEET_FIELD_SIZES, MARKSHEET_FIELD_STYLES, MARKSHEET_LAYOUTS, MARKSHEET_SUMMARY_KEYS, MARKSHEET_TEXT_SIZES } from "../marksheet.constants";

/** What a marksheet says between the header and the footer besides the marks table, which comes from the exam timetable (services/marksheetTable.ts). */
export interface IMarksheetDesign {
  studentFields: { key: (typeof MARKSHEET_FIELD_KEYS)[number]; label: string; size: (typeof MARKSHEET_FIELD_SIZES)[number] }[];
  /** The lines under the marks, in order. "custom" is a line of the school's own, left to be written. */
  summary: { key: (typeof MARKSHEET_SUMMARY_KEYS)[number]; label: string }[];
  /** A line over the marks table ("Statement Of Marks"). This and the three below: null when the sheet does not have it. */
  tableTitle: string | null;
  /** The column at the right of each line that adds its exams up ("Grand Total"). */
  totalColumn: string | null;
  /** The rows under the subjects that add each exam up, and say its per cent. */
  totalRow: string | null;
  percentageRow: string | null;
  /** The bottom lines two to a row. */
  summaryPairs: boolean;
}

/** The header and footer every marksheet of a school shares, and its design. A box left null shows the school's own (its profile). One per school. */
export interface IMarksheetLetterhead {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  layout: (typeof MARKSHEET_LAYOUTS)[number];
  color: string;
  textSize: (typeof MARKSHEET_TEXT_SIZES)[number];
  /** The heading of the sheet ("STUDENT PROGRESS REPORT CARD"). */
  title: string;
  /** null: the heading is in the sheet's own colour. */
  titleColor: string | null;
  /** "Session - 2026-2027" from the running year, above the heading. */
  showSession: boolean;
  fieldStyle: (typeof MARKSHEET_FIELD_STYLES)[number];
  /** The signatures as rows of the marks table, with a box under each exam, instead of at the foot. */
  signaturesInTable: boolean;
  /** A faint school logo behind the sheet, and the school's name repeated across it. */
  watermarkLogo: boolean;
  watermarkName: boolean;
  name: string | null;
  topLine: string | null;
  address: string | null;
  email: string | null;
  phone: string | null;
  showLogo: boolean;
  signatures: string[];
  footerNote: string | null;
  /** null: never saved (MarksheetService.design says what it is then). */
  design: IMarksheetDesign | null;
  createdAt: Date;
  updatedAt: Date;
}

const text = (max: number) => ({ type: String, default: null, trim: true, maxlength: max });

const once = { _id: false };
const studentField = new Schema({ key: { type: String, enum: MARKSHEET_FIELD_KEYS, required: true }, label: { type: String, required: true, trim: true, maxlength: 40 }, size: { type: String, enum: MARKSHEET_FIELD_SIZES, default: "half" } }, once);
const summaryLine = new Schema({ key: { type: String, enum: MARKSHEET_SUMMARY_KEYS, required: true }, label: { type: String, required: true, trim: true, maxlength: 40 } }, once);
const designSchema = new Schema<IMarksheetDesign>(
  {
    studentFields: { type: [studentField], default: [] },
    summary: { type: [summaryLine], default: [] },
    tableTitle: text(40),
    totalColumn: text(40),
    totalRow: text(40),
    percentageRow: text(40),
    summaryPairs: { type: Boolean, default: false },
  },
  once
);

const marksheetLetterheadSchema = new Schema<IMarksheetLetterhead>(
  {
    layout: { type: String, enum: MARKSHEET_LAYOUTS, default: DEFAULT_LETTERHEAD.layout },
    color: { type: String, default: DEFAULT_LETTERHEAD.color },
    textSize: { type: String, enum: MARKSHEET_TEXT_SIZES, default: DEFAULT_LETTERHEAD.textSize },
    title: { type: String, default: DEFAULT_LETTERHEAD.title, trim: true, maxlength: 80 },
    titleColor: { type: String, default: null },
    showSession: { type: Boolean, default: false },
    fieldStyle: { type: String, enum: MARKSHEET_FIELD_STYLES, default: DEFAULT_LETTERHEAD.fieldStyle },
    signaturesInTable: { type: Boolean, default: false },
    watermarkLogo: { type: Boolean, default: false },
    watermarkName: { type: Boolean, default: false },
    name: text(150),
    topLine: text(200),
    address: text(250),
    email: text(120),
    phone: text(120),
    showLogo: { type: Boolean, default: true },
    signatures: { type: [String], default: [] },
    footerNote: text(200),
    design: { type: designSchema, default: null },
  },
  { timestamps: true }
);

marksheetLetterheadSchema.plugin(tenantScope);
marksheetLetterheadSchema.index({ tenantId: 1 }, { unique: true, name: "one_marksheet_letterhead_per_school" });

export const MarksheetLetterhead = model<IMarksheetLetterhead>("MarksheetLetterhead", marksheetLetterheadSchema);
