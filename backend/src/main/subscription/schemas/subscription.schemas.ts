import { z } from "zod";
import { isRealDay } from "../../../utils/calendarDay";
import { BILLING_CYCLES, MAX_SLABS } from "../constants";

export const idParamSchema = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, "Invalid id") });

const slab = z.object({
  upTo: z.number().int("Whole students only").min(1, "At least 1 student").max(1_000_000, "That is too many students").nullable(),
  rate: z.number().positive("Enter the price for a student").max(10_000, "That price is too high"),
});

export const pricingSchema = z
  .object({
    // Empty only before the first price (the free months can be set first); the service refuses to take a saved price away.
    slabs: z.array(slab).max(MAX_SLABS, `Up to ${MAX_SLABS} slabs`),
    yearlyDiscountPercent: z.number().int("A whole number").min(0).max(90, "Up to 90%"),
    freeMonths: z.number().int("Whole months").min(0).max(24, "Up to 24 months"),
  })
  .superRefine(({ slabs }, ctx) => {
    let from = 1;
    slabs.forEach((s, i) => {
      const issue = (message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["slabs", i, "upTo"], message });
      if (i === slabs.length - 1) {
        if (s.upTo !== null) issue("The last slab has no end");
      } else if (s.upTo === null) issue("Say how many students this slab goes up to");
      else if (s.upTo < from) issue(`Must be ${from} or more`);
      else from = s.upTo + 1;
    });
  });

export const freeTillSchema = z.object({ freeTill: z.string().refine(isRealDay, "Enter a real date") });
export const orderSchema = z.object({ cycle: z.enum(BILLING_CYCLES) });
