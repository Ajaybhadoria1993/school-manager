import { Types } from "mongoose";
import { indiaNow } from "../../../utils/clock";
import { reportError } from "../../../utils/logger";
import { Tenant } from "../../tenants/models/Tenant";
import { BASIC_OFF_FEATURES } from "../constants";
import { SubscriptionPayment } from "../models/SubscriptionPayment";
import { ExtraStudents } from "./extraStudents.service";
import { PricingService } from "./pricing.service";

/**
 * What the school's plan leaves off (docs/subscription.md): the Basic plan without the all-features add-on has uploads, WhatsApp and bus
 * tracking off. It goes by the paid period that covers today. Free time switches nothing off, and neither does a lapsed Pro plan (nothing is
 * switched off for not paying). A Basic plan that has ended without the add-on keeps those four off: the school never paid for them. Kept on the school's record as `planDisabledFeatures`, next to the super admin's own switches (features/catalog.ts), so
 * no request has to look at payments.
 */
export class PlanFeatures {
  /** The features off today for this school (its own record, not a medium's). */
  static async offToday(root: string | Types.ObjectId): Promise<string[]> {
    const today = indiaNow().date;
    const covering = await SubscriptionPayment.find({ tenantId: root, status: "paid", from: { $lte: today }, to: { $gte: today } })
      .select("tier addon kind from")
      .sort({ from: -1 })
      .lean();
    const plan = covering.find((p) => (p.kind ?? "plan") === "plan");
    // The add-on taken later for the rest of the plan switches the features on, as one taken with the plan does.
    const addonOn = !!plan && (plan.addon || covering.some((p) => p.kind === "addon"));
    if (plan) return plan.tier === "basic" && !addonOn ? [...BASIC_OFF_FEATURES] : [];

    // No paid period covers today. A school whose last plan was Basic without the add-on is still on Basic (it only has not renewed yet).
    const last = await SubscriptionPayment.findOne({ tenantId: root, status: "paid", kind: { $nin: ["addon", "students"] }, to: { $lt: today } })
      .select("tier addon from to")
      .sort({ to: -1 })
      .lean();
    if (!last || last.tier !== "basic" || last.addon) return [];
    // An add-on paid month by month counts only when it ran to the plan's last day.
    const addonBought = await SubscriptionPayment.exists({ tenantId: root, status: "paid", kind: "addon", to: { $gte: last.to ?? today } });
    return addonBought ? [] : [...BASIC_OFF_FEATURES];
  }

  /** Brings the school's record in line with its plan. Writes only when something changed. */
  static async sync(root: string | Types.ObjectId): Promise<void> {
    const off = await PlanFeatures.offToday(root);
    const stored = (await Tenant.findById(root).select("planDisabledFeatures").lean())?.planDisabledFeatures ?? [];
    if (off.length === stored.length && off.every((key) => stored.includes(key))) return;
    await Tenant.updateOne({ _id: root }, off.length > 0 ? { $set: { planDisabledFeatures: off } } : { $unset: { planDisabledFeatures: "" } });
  }

  /**
   * Every running school, for a plan that starts or ends today, and the first day it had more students than its yearly plan is paid for (the 15
   * days to pay for them run from it). One school's failure does not stop the others.
   */
  static async syncAll(): Promise<void> {
    const schools = await Tenant.find({ approvalStatus: "approved", parentTenantId: null }).select("_id").lean();
    const pricing = await PricingService.get();
    for (const school of schools) {
      try {
        await PlanFeatures.sync(school._id);
        await ExtraStudents.refresh(school._id, pricing);
      } catch (err) {
        reportError(err, { source: "planFeatures", tenantId: school._id.toString() });
      }
    }
  }
}

/** A plan begins or ends at midnight, so looking every half hour is early enough. Returns how to stop. */
export function startPlanFeatures(everyMs = 30 * 60_000): () => void {
  let running = false;
  const tick = () => {
    if (running) return;
    running = true;
    PlanFeatures.syncAll()
      .catch((err) => reportError(err, { source: "planFeatures" }))
      .finally(() => (running = false));
  };
  const timer = setInterval(tick, everyMs);
  timer.unref();
  tick();
  return () => clearInterval(timer);
}
