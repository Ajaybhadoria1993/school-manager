import { Schema, model, models, type Model } from "mongoose";
import { DEFAULT_FREE_MONTHS } from "../constants";

export interface IPriceSlab {
  /** The most students this rate covers; null on the last slab, which has no end. */
  upTo: number | null;
  /** Rupees for each student for one month. */
  rate: number;
}

export interface IPricingPlan {
  key: "default";
  slabs: IPriceSlab[];
  yearlyDiscountPercent: number;
  /** For schools approved from now on. */
  freeMonths: number;
  /** The Basic plan: rupees for a year, whatever the students. Null: Basic is not offered. */
  basicYearly: number | null;
  /** The all-features add-on of a Basic school: rupees for each student for one month. Null: no add-on. */
  addonRate: number | null;
  /** GST added on top of every price (18). 0: none is added. */
  gstPercent: number;
}

const slabSchema = new Schema<IPriceSlab>({ upTo: { type: Number, default: null }, rate: { type: Number, required: true } }, { _id: false });

// The platform's one price list: not a school's record, so no tenantScope (PLATFORM_MODELS).
const pricingPlanSchema = new Schema<IPricingPlan>(
  {
    key: { type: String, required: true, unique: true, default: "default" },
    slabs: { type: [slabSchema], default: [] },
    yearlyDiscountPercent: { type: Number, default: 0 },
    freeMonths: { type: Number, default: DEFAULT_FREE_MONTHS },
    basicYearly: { type: Number, default: null },
    addonRate: { type: Number, default: null },
    gstPercent: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export const PricingPlan = (models.PricingPlan as Model<IPricingPlan>) ?? model<IPricingPlan>("PricingPlan", pricingPlanSchema);
