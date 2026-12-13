import { ApiError } from "../../../utils/ApiError";
import { DEFAULT_FREE_MONTHS, type BillingCycle } from "../constants";
import { PricingPlan, type IPriceSlab } from "../models/PricingPlan";

export interface Pricing {
  slabs: IPriceSlab[];
  yearlyDiscountPercent: number;
  freeMonths: number;
}

export interface Price {
  rate: number;
  monthly: number;
  yearly: number;
}

const paise = (value: number) => Math.round(value * 100) / 100;

export class PricingService {
  static async get(): Promise<Pricing> {
    const plan = await PricingPlan.findOne({ key: "default" }).lean();
    return {
      slabs: (plan?.slabs ?? []).map((s) => ({ upTo: s.upTo ?? null, rate: s.rate })),
      yearlyDiscountPercent: plan?.yearlyDiscountPercent ?? 0,
      freeMonths: plan?.freeMonths ?? DEFAULT_FREE_MONTHS,
    };
  }

  static async save(input: Pricing): Promise<Pricing> {
    if (input.slabs.length === 0 && (await PricingService.get()).slabs.length > 0) {
      throw ApiError.badRequest("Add the price", "VALIDATION_ERROR", [{ path: "slabs", message: "Add the price" }]);
    }
    await PricingPlan.updateOne({ key: "default" }, { $set: input }, { upsert: true });
    return PricingService.get();
  }

  /**
   * What a school with this many students pays. EVERY student is at the rate of the slab the count falls in (600 students in "up to 500: ₹15,
   * above: ₹12" pay 600 x ₹12). The yearly amount is 12 months less the discount, in whole rupees. Null while no price is set.
   */
  static priceFor(pricing: Pricing, students: number): Price | null {
    if (pricing.slabs.length === 0) return null;
    const slab = pricing.slabs.find((s) => s.upTo === null || students <= s.upTo) ?? pricing.slabs[pricing.slabs.length - 1];
    const monthly = paise(students * slab.rate);
    return { rate: slab.rate, monthly, yearly: Math.round((monthly * 12 * (100 - pricing.yearlyDiscountPercent)) / 100) };
  }

  static amountFor(price: Price, cycle: BillingCycle): number {
    return cycle === "yearly" ? price.yearly : price.monthly;
  }
}
