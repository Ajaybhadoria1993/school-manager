import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { MAX_LINE_NAME, PERSON_TYPES, type PersonType } from "../constants";

/** What a person is paid every month: the basic pay, the allowances on top, and the fixed deductions (services/payrollCalc.ts). */
export interface ISalaryStructure {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  personType: PersonType;
  personId: Types.ObjectId;
  basic: number;
  allowances: { name: string; amount: number }[];
  deductions: { name: string; kind: "amount" | "percent"; value: number }[];
  /** Leave days a month that are still paid. */
  paidLeaves: number;
  updatedBy: { userId: Types.ObjectId; name: string };
  createdAt: Date;
  updatedAt: Date;
}

const personSchema = new Schema({ userId: { type: Schema.Types.ObjectId, required: true }, name: { type: String, required: true } }, { _id: false });

const structureSchema = new Schema<ISalaryStructure>(
  {
    personType: { type: String, enum: PERSON_TYPES, required: true },
    personId: { type: Schema.Types.ObjectId, required: true },
    basic: { type: Number, required: true, min: 0 },
    allowances: { type: [new Schema({ name: { type: String, required: true, trim: true, maxlength: MAX_LINE_NAME }, amount: { type: Number, required: true, min: 0 } }, { _id: false })], default: [] },
    deductions: {
      type: [new Schema({ name: { type: String, required: true, trim: true, maxlength: MAX_LINE_NAME }, kind: { type: String, enum: ["amount", "percent"], required: true }, value: { type: Number, required: true, min: 0 } }, { _id: false })],
      default: [],
    },
    paidLeaves: { type: Number, required: true, min: 0, max: 31, default: 1 },
    updatedBy: { type: personSchema, required: true },
  },
  { timestamps: true }
);
structureSchema.plugin(tenantScope);
structureSchema.index({ tenantId: 1, personType: 1, personId: 1 }, { unique: true });

export const SalaryStructure = model<ISalaryStructure>("SalaryStructure", structureSchema);
