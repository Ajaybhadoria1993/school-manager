import { ApiError } from "../../../utils/ApiError";
import { DEFAULT_FREE_MONTHS, type BillingCycle, type Tier } from "../constants";
import { PricingPlan, type IPriceSlab } from "../models/PricingPlan";

export interface Pricing {
  slabs: IPriceSlab[];
  yearlyDiscountPercent: number;
  freeMonths: number;
  basicYearly: number | null;
  addonRate: number | null;
  gstPercent: number;
}

/** The Basic plan, its add-on and the GST: the super admin's second list (`/plans/offers`), apart from the slabs. */
export type Offers = Pick<Pricing, "basicYearly" | "addonRate" | "gstPercent">;

/** What one payment asks: the price, the GST on top of it, and the total that is charged. All in whole paise (rupees with two places). */
export interface Quote {
  /** For a student for a month: the Pro slab's, or the add-on's for a Basic school; 0 for Basic without the add-on. */
  rate: number;
  base: number;
  gst: number;
  total: number;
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
      basicYearly: plan?.basicYearly ?? null,
      addonRate: plan?.addonRate ?? null,
      gstPercent: plan?.gstPercent ?? 0,
    };
  }

  static async offers(): Promise<Offers> {
    const { basicYearly, addonRate, gstPercent } = await PricingService.get();
    return { basicYearly, addonRate, gstPercent };
  }

  static async saveOffers(input: Offers): Promise<Offers> {
    await PricingPlan.updateOne({ key: "default" }, { $set: input }, { upsert: true });
    return PricingService.offers();
  }

  /** What is left out of `input` stays as it was: an older screen that knows only the slabs does not wipe the Basic plan or the GST. */
  static async save(input: Partial<Pricing> & Pick<Pricing, "slabs" | "yearlyDiscountPercent" | "freeMonths">): Promise<Pricing> {
    if (input.slabs.length === 0 && (await PricingService.get()).slabs.length > 0) {
      throw ApiError.badRequest("Add the price", "VALIDATION_ERROR", [{ path: "slabs", message: "Add the price" }]);
    }
    const set = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
    await PricingPlan.updateOne({ key: "default" }, { $set: set }, { upsert: true });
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

  /** GST on top of a price, and the total. Whole paise, so what Razorpay is asked for is exactly what the receipt says. */
  static withGst(pricing: Pricing, base: number): Pick<Quote, "base" | "gst" | "total"> {
    const gst = paise((base * pricing.gstPercent) / 100);
    return { base: paise(base), gst, total: paise(base + gst) };
  }

  /**
   * What a payment asks. Pro: the slab price of the students, monthly or yearly. Basic: the flat yearly price (only a year), and with the
   * all-features add-on also the add-on's rate for every student for 12 months. Null where that tier is not priced (or not offered).
   */
  static quote(pricing: Pricing, students: number, options: { tier: Tier; addon: boolean; cycle: BillingCycle }): Quote | null {
    // (the add-on alone, for the rest of a running Basic plan, is addonQuote below)
    if (options.tier === "pro") {
      const price = PricingService.priceFor(pricing, students);
      return price && { rate: price.rate, ...PricingService.withGst(pricing, PricingService.amountFor(price, options.cycle)) };
    }
    if (pricing.basicYearly === null || options.cycle !== "yearly") return null;
    if (!options.addon) return { rate: 0, ...PricingService.withGst(pricing, pricing.basicYearly) };
    if (pricing.addonRate === null) return null;
    return { rate: pricing.addonRate, ...PricingService.withGst(pricing, pricing.basicYearly + paise(students * pricing.addonRate * 12)) };
  }

  /** The add-on alone for the months left of a Basic plan that is running: every active student, at the add-on's rate, for each month. */
  static addonQuote(pricing: Pricing, students: number, months: number): Quote | null {
    if (pricing.addonRate === null) return null;
    return { rate: pricing.addonRate, ...PricingService.withGst(pricing, paise(students * pricing.addonRate * months)) };
  }
}
