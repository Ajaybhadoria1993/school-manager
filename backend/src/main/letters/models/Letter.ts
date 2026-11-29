import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { LETTER_KINDS, MAX_LETTER_BODY, type LetterKind } from "../constants";

export const LETTER_PERSON_TYPES = ["teacher", "staff"] as const;
export type LetterPersonType = (typeof LETTER_PERSON_TYPES)[number];

/** What a letter says about the person, kept as it was written. */
export interface ILetterFacts {
  post: string;
  employeeCode: string | null;
  joiningDate: string;
  /** An experience letter only. */
  lastDay: string | null;
  /** A joining letter only, and only what the school wrote. */
  salary: string | null;
  probation: string | null;
  timing: string | null;
}

/**
 * A joining or experience letter the school made (docs/letters.md). It is numbered in order per kind and session and kept: it is never edited or
 * deleted, and a wrong one is cancelled with a reason. A person has one valid letter of a kind at a time (the index below).
 *
 * The person is a Teacher or a StaffMember (a staff member who also teaches counts as staff). Who may read it as their own is worked out when they
 * ask, from those records' logins, so a login given later finds the letters made before.
 */
export interface ILetter {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  /** The session it was made in (its number belongs to it). */
  academicYearId: Types.ObjectId;
  kind: LetterKind;
  seq: number;
  number: string;
  personType: LetterPersonType;
  /** The Teacher's id or the StaffMember's, by `personType`. */
  personId: Types.ObjectId;
  personName: string;
  issuedOn: Date;
  /** The letter's wording, as it was sent. */
  body: string;
  facts: ILetterFacts;
  issuedBy: { userId: Types.ObjectId; name: string };
  status: "valid" | "cancelled";
  cancelReason: string | null;
  cancelledBy: { userId: Types.ObjectId; name: string } | null;
  createdAt: Date;
  updatedAt: Date;
}

const personSchema = new Schema({ userId: { type: Schema.Types.ObjectId, required: true }, name: { type: String, required: true } }, { _id: false });

const letterSchema = new Schema<ILetter>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true, immutable: true },
    kind: { type: String, enum: LETTER_KINDS, required: true, immutable: true },
    seq: { type: Number, required: true, min: 1, immutable: true },
    number: { type: String, required: true, immutable: true },
    personType: { type: String, enum: LETTER_PERSON_TYPES, required: true, immutable: true },
    personId: { type: Schema.Types.ObjectId, required: true, immutable: true },
    personName: { type: String, required: true, immutable: true },
    issuedOn: { type: Date, required: true, immutable: true },
    body: { type: String, required: true, maxlength: MAX_LETTER_BODY, immutable: true },
    facts: { type: Schema.Types.Mixed, required: true, immutable: true },
    issuedBy: { type: personSchema, required: true, immutable: true },
    status: { type: String, enum: ["valid", "cancelled"], default: "valid" },
    cancelReason: { type: String, default: null, trim: true, maxlength: 200 },
    cancelledBy: { type: personSchema, default: null },
  },
  { timestamps: true }
);

letterSchema.plugin(tenantScope);
// The next number is "the highest so far + 1": two made at once cannot both have it.
letterSchema.index({ tenantId: 1, academicYearId: 1, kind: 1, seq: 1 }, { unique: true, name: "one_letter_per_number" });
// A person has one valid letter of a kind (so a double click makes one).
letterSchema.index({ tenantId: 1, personId: 1, kind: 1 }, { unique: true, partialFilterExpression: { status: "valid" }, name: "one_valid_letter_per_person" });

export const Letter = model<ILetter>("Letter", letterSchema);
