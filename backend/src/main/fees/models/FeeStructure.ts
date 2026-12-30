import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { FEE_GROUPS, MAX_NAME, PLAN_TYPES, type FeeGroup, type PlanType } from "../constants";

/**
 * One fee of a class. `amount` is what a new student pays, `oldAmount` what an old one pays (read it with `oldAmountOf`): for the whole year
 * (yearly), or on its one date (separate) or at admission. 0 = that student does not pay it.
 */
export interface IFeeItem {
  _id: Types.ObjectId;
  name: string;
  group: FeeGroup;
  amount: number;
  oldAmount?: number;
  /** A separate fee's own due date; null for the others. */
  dueDate: Date | null;
  /** A separate fee only some students take (a uniform): not counted in what a student must pay. */
  optional: boolean;
  /** An admission fee given back when the child leaves (caution money). */
  refundable: boolean;
  /** The section of the page it is in (FeeLayout); null for a fee saved before there were sections: the section of its group. */
  sectionId?: string | null;
}

export interface IInstalment {
  dueDate: Date;
  amount: number;
}

/** The instalments the yearly fee is paid in. `equal`: the school left the amounts equal, so they follow the yearly fee when it changes. */
export interface IPlan {
  type: PlanType;
  equal: boolean;
  instalments: IInstalment[];
}

/** The discount for a family that pays the yearly fee at once, by the last day. No items named = on every yearly fee. */
export interface IFullPay {
  percent: number;
  lastDay: Date;
  itemIds: Types.ObjectId[];
}

/** A class's fees for one session. One record for each class and session. */
export interface IFeeStructure {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  classId: Types.ObjectId;
  items: IFeeItem[];
  plan: IPlan | null;
  fullPay: IFullPay | null;
  /** Who changed these fees last (the page says "Last updated ... by ..."). */
  updatedBy: { userId: Types.ObjectId; name: string } | null;
  /** The session these fees came along from when this one started (2026-12-30); null once somebody changed them, or when they were written here. */
  copiedFrom?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const itemSchema = new Schema<IFeeItem>({
  name: { type: String, required: true, trim: true, maxlength: MAX_NAME },
  group: { type: String, enum: FEE_GROUPS, required: true },
  amount: { type: Number, required: true, min: 0 },
  // No default: a fee saved before it existed has none (`oldAmountOf`).
  oldAmount: { type: Number, min: 0 },
  dueDate: { type: Date, default: null },
  optional: { type: Boolean, default: false },
  refundable: { type: Boolean, default: false },
  sectionId: { type: String, default: null, maxlength: 40 },
});

const instalmentSchema = new Schema<IInstalment>({ dueDate: { type: Date, required: true }, amount: { type: Number, required: true, min: 0 } }, { _id: false });

const planSchema = new Schema<IPlan>(
  {
    type: { type: String, enum: PLAN_TYPES, required: true },
    equal: { type: Boolean, required: true },
    instalments: { type: [instalmentSchema], required: true },
  },
  { _id: false }
);

const fullPaySchema = new Schema<IFullPay>(
  {
    percent: { type: Number, required: true, min: 0.01, max: 100 },
    lastDay: { type: Date, required: true },
    itemIds: { type: [Schema.Types.ObjectId], default: [] },
  },
  { _id: false }
);

const structureSchema = new Schema<IFeeStructure>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true, immutable: true },
    classId: { type: Schema.Types.ObjectId, ref: "SchoolClass", required: true, immutable: true },
    items: { type: [itemSchema], default: [] },
    plan: { type: planSchema, default: null },
    fullPay: { type: fullPaySchema, default: null },
    updatedBy: { type: new Schema({ userId: { type: Schema.Types.ObjectId, required: true }, name: { type: String, required: true } }, { _id: false }), default: null },
    copiedFrom: { type: Schema.Types.ObjectId, ref: "AcademicYear", default: null },
  },
  // Two people changing one class at once: the second save is refused and made again on the fresh record, so neither change is lost.
  { timestamps: true, optimisticConcurrency: true }
);

structureSchema.plugin(tenantScope);
structureSchema.index({ tenantId: 1, academicYearId: 1, classId: 1 }, { unique: true, name: "one_fee_structure_per_class_and_year" });

export const FeeStructure = model<IFeeStructure>("FeeStructure", structureSchema);
