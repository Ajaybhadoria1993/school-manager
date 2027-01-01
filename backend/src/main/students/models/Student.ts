import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { INDIAN_STATES } from "../../tenants/constants";
import { BLOOD_GROUPS, CATEGORIES, DISABILITIES, GENDERS, RELATIONS, RELIGIONS, STUDENT_STATUSES, type Gender, type Relation, type StudentStatus } from "../constants";

/**
 * A student's link to one guardian: who it is, how they are related to THIS child, and whether they are this child's primary
 * contact. The guardian's own details (name, mobile...) live on the Guardian, so a parent of three children is one record.
 */
export interface IGuardianLink {
  guardianId: Types.ObjectId;
  relation: Relation;
  isPrimary: boolean;
  /**
   * This child's own parent details (2026-12-22, the owner): one mobile number is one parent record, but two children on it can have different
   * parents (a brother's and one's own child). A detail kept here belongs to this child alone and wins over the shared parent's; null / absent
   * means the shared parent's is used. Only a detail that differs from the shared parent's is kept (services/shared.ts `parentOf`).
   */
  name?: string | null;
  occupation?: string | null;
  email?: string | null;
  alternateMobile?: string | null;
}

/** Each part may be empty when the school does not need it (its fields, on Students > Export). */
export interface IStudentAddress {
  line1: string | null;
  line2: string | null;
  city: string | null;
  state: (typeof INDIAN_STATES)[number] | null;
  pincode: string | null;
}

export interface IPreviousSchool {
  name: string;
  lastClass: string | null;
  tcNumber: string | null;
  tcDate: Date | null;
}

/**
 * The person: who the student is, and nothing about a school year. Their class and section in a year is an Enrolment (one per
 * year), so a new session never overwrites where they were last year. Year-free on purpose (see YEAR_FREE_MODELS).
 */
export interface IStudent {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  firstName: string;
  lastName: string;
  /** "asha verma": the full name lower-cased, for the search and the duplicate check. */
  nameKey: string;
  /** null for a student a bulk upload brought without one: filled in later (services/missingDetails.ts). */
  gender: Gender | null;
  /** Calendar days, stored as midnight UTC of that day. */
  dateOfBirth: Date | null;
  admissionDate: Date;
  /** Made by the server ("ADM-2026-0001"), unique in the school, never typed and never changed. */
  admissionNumber: string;
  address: IStudentAddress;
  bloodGroup: (typeof BLOOD_GROUPS)[number] | null;
  category: (typeof CATEGORIES)[number] | null;
  previousSchool: IPreviousSchool | null;
  /** 12 digits; unique in the school. Stored as typed (the school chose to keep the whole number). */
  aadhaarNumber: string | null;
  /** Madhya Pradesh's Samagra member or family ID. */
  samagraId: string | null;
  /** The 12-digit Automated Permanent Academic Account Registry ID. */
  apaarId: string | null;
  /** UDISE+'s 11-digit Permanent Education Number. */
  pen: string | null;
  /** The number in the school's old admission register (SR / Scholar register). */
  srNumber: string | null;
  /** The number of this student's form (file) in the school office, so the paper can be found again. Optional; one number is one student in the school. */
  formNumber: string | null;
  /** The house (a group of students, such as Blue House) the student belongs to, when the school has houses. */
  house: string | null;
  /** What this child is to the children their parent already had here when they were linked ("Sister", "Cousin brother"...); null: not said. */
  familyRelation: string | null;
  religion: (typeof RELIGIONS)[number] | null;
  nationality: string | null;
  /** A number to call in an emergency or to message on WhatsApp, when it is not a parent's own. */
  emergencyMobile: string | null;
  /** Children with special needs (UDISE+): None or the kind. */
  disability: (typeof DISABILITIES)[number] | null;
  medicalNotes: string | null;
  /** A free seat under the Right to Education Act. */
  rteSeat: boolean;
  /** The family is below the poverty line. */
  bpl: boolean;
  /** Lives in the hostel. */
  hosteler: boolean;
  /** Only comes for tuition: sits in a class and pays fees here, but is not officially admitted in this school (2027-01-01, owner). */
  tuitionOnly: boolean;
  feeConcession: string | null;
  /** The school bus (there is no transport module yet: the words as the school writes them). */
  transportRoute: string | null;
  transportStop: string | null;
  /**
   * The answers to the school's own fields, by their `c_` key: text, a number, a day ("2026-04-01"), yes / no, or one of a list. A
   * field the school deletes later leaves its answer here, unread.
   */
  custom: Record<string, string | number | boolean>;
  /** None (a bulk upload without parents) to four; exactly one is primary when there are any. */
  guardians: IGuardianLink[];
  /** A child or relative of a teacher or staff member of the school (services/staffWard.ts); null: not. */
  staffWard: { personId: Types.ObjectId; kind: "teacher" | "staff"; name: string; relation: "child" | "relative" } | null;
  status: StudentStatus;
  /**
   * Set while the student is inactive (`status: "inactive"`), null otherwise: when, by whom, why (optional) and the roll number they had
   * (it is freed while they are away, and given back when they are active again and nobody took it).
   */
  inactive: {
    at: Date;
    by: { userId: Types.ObjectId; name: string; role: string };
    reason: string | null;
    rollNumber: number | null;
    /** Set when the student left for another school: the transfer certificate details. */
    transfer: { schoolName: string; tcNumber: string | null; tcDate: string | null; remarks: string | null } | null;
    /** Set when the school admin let the student leave with fees due: how much it was then, and why. */
    dues?: { amount: number; reason: string } | null;
  } | null;
  createdAt: Date;
  updatedAt: Date;
}

const guardianLinkSchema = new Schema<IGuardianLink>(
  {
    guardianId: { type: Schema.Types.ObjectId, ref: "Guardian", required: true },
    relation: { type: String, enum: RELATIONS, required: true },
    isPrimary: { type: Boolean, required: true, default: false },
    name: { type: String, default: null, trim: true, maxlength: 80 },
    occupation: { type: String, default: null, trim: true, maxlength: 60 },
    email: { type: String, default: null, lowercase: true, trim: true, maxlength: 254 },
    alternateMobile: { type: String, default: null, match: /^[6-9]\d{9}$/ },
  },
  { _id: false }
);

/** The children a parent signs in for: those whose primary contact they are (the owner, 2026-12-20). */
export const primaryChildOf = (guardianId: Types.ObjectId) => ({ guardians: { $elemMatch: { guardianId, isPrimary: true } } });

const studentSchema = new Schema<IStudent>(
  {
    firstName: { type: String, required: true, trim: true, maxlength: 50 },
    // Empty for a child known by one name.
    lastName: { type: String, default: "", trim: true, maxlength: 50 },
    nameKey: { type: String, required: true },
    gender: { type: String, enum: [...GENDERS, null], default: null },
    dateOfBirth: { type: Date, default: null },
    admissionDate: { type: Date, required: true },
    admissionNumber: { type: String, required: true, immutable: true },
    address: {
      line1: { type: String, default: null, trim: true, maxlength: 200 },
      line2: { type: String, default: null, trim: true, maxlength: 200 },
      city: { type: String, default: null, trim: true, maxlength: 80 },
      state: { type: String, enum: [...INDIAN_STATES, null], default: null },
      pincode: { type: String, default: null, match: /^\d{6}$/ },
    },
    bloodGroup: { type: String, enum: [...BLOOD_GROUPS, null], default: null },
    category: { type: String, enum: [...CATEGORIES, null], default: null },
    previousSchool: {
      type: new Schema<IPreviousSchool>(
        {
          name: { type: String, required: true, trim: true, maxlength: 150 },
          lastClass: { type: String, default: null, trim: true, maxlength: 40 },
          tcNumber: { type: String, default: null, trim: true, maxlength: 40 },
          tcDate: { type: Date, default: null },
        },
        { _id: false }
      ),
      default: null,
    },
    staffWard: {
      type: new Schema(
        {
          personId: { type: Schema.Types.ObjectId, required: true },
          kind: { type: String, enum: ["teacher", "staff"], required: true },
          name: { type: String, required: true, trim: true, maxlength: 120 },
          relation: { type: String, enum: ["child", "relative"], required: true },
        },
        { _id: false }
      ),
      default: null,
    },
    aadhaarNumber: { type: String, default: null, match: /^\d{12}$/ },
    samagraId: { type: String, default: null, match: /^\d{8,9}$/ },
    apaarId: { type: String, default: null, match: /^\d{12}$/ },
    pen: { type: String, default: null, match: /^\d{11}$/ },
    srNumber: { type: String, default: null, trim: true, maxlength: 30 },
    formNumber: { type: String, default: null, trim: true, maxlength: 20 },
    house: { type: String, default: null, trim: true, maxlength: 40 },
    familyRelation: { type: String, default: null, trim: true, maxlength: 40 },
    religion: { type: String, enum: [...RELIGIONS, null], default: null },
    nationality: { type: String, default: null, trim: true, maxlength: 40 },
    emergencyMobile: { type: String, default: null, match: /^[6-9]\d{9}$/ },
    disability: { type: String, enum: [...DISABILITIES, null], default: null },
    medicalNotes: { type: String, default: null, trim: true, maxlength: 300 },
    rteSeat: { type: Boolean, default: false },
    bpl: { type: Boolean, default: false },
    hosteler: { type: Boolean, default: false },
    tuitionOnly: { type: Boolean, default: false },
    feeConcession: { type: String, default: null, trim: true, maxlength: 80 },
    transportRoute: { type: String, default: null, trim: true, maxlength: 60 },
    transportStop: { type: String, default: null, trim: true, maxlength: 60 },
    // Checked against the school's own fields before it is written (schemas: customIssues); kept as it came.
    custom: { type: Schema.Types.Mixed, default: () => ({}) },
    guardians: { type: [guardianLinkSchema], default: [] },
    status: { type: String, enum: STUDENT_STATUSES, required: true, default: "active" },
    inactive: {
      type: new Schema(
        {
          at: { type: Date, required: true },
          by: {
            userId: { type: Schema.Types.ObjectId, required: true },
            name: { type: String, required: true },
            role: { type: String, required: true },
          },
          reason: { type: String, default: null, maxlength: 200 },
          rollNumber: { type: Number, default: null },
          dues: {
            type: new Schema({ amount: { type: Number, required: true }, reason: { type: String, required: true, maxlength: 200 } }, { _id: false }),
            default: null,
          },
          transfer: {
            type: new Schema(
              {
                schoolName: { type: String, required: true },
                tcNumber: { type: String, default: null },
                tcDate: { type: String, default: null },
                remarks: { type: String, default: null },
              },
              { _id: false }
            ),
            default: null,
          },
        },
        { _id: false }
      ),
      default: null,
    },
  },
  { timestamps: true }
);

// Adds `tenantId` and refuses any query that does not filter by it (see tenantScope.ts).
studentSchema.plugin(tenantScope);
studentSchema.index({ tenantId: 1, admissionNumber: 1 }, { unique: true, name: "one_admission_number_per_school" });
// The duplicate check (same name, same birthday) and the name search.
studentSchema.index({ tenantId: 1, nameKey: 1, dateOfBirth: 1 });
// "Is this child active in another school?" (services/oneSchool.ts) looks across schools.
studentSchema.index({ nameKey: 1, dateOfBirth: 1 });
studentSchema.index({ aadhaarNumber: 1 }, { partialFilterExpression: { aadhaarNumber: { $type: "string" } }, name: "students_by_aadhaar_number" });
// One Aadhaar number is one child: a second student with the same number is refused (the screen says whose it is).
studentSchema.index(
  { tenantId: 1, aadhaarNumber: 1 },
  { unique: true, partialFilterExpression: { aadhaarNumber: { $type: "string" } }, name: "one_student_per_aadhaar_number" }
);
// One form number is one student's file in the office: a second student with the same number is refused (the screen says whose it is).
studentSchema.index(
  { tenantId: 1, formNumber: 1 },
  { unique: true, partialFilterExpression: { formNumber: { $type: "string" } }, name: "one_student_per_form_number" }
);
// "The children of this guardian" (siblings, the guardian lookup).
studentSchema.index({ tenantId: 1, "guardians.guardianId": 1 });

export const Student = model<IStudent>("Student", studentSchema);
