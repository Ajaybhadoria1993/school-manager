import { Router } from "express";
import { requireAuth, requireSuperAdmin } from "../../../../middleware/auth";
import { validate } from "../../../../middleware/validate";
import { getOffers, getPricing, listPayments, listSchoolPlans, saveOffers, savePricing, schoolPlan, setFreeTill } from "../../controllers/subscription.controller";
import { freeTillSchema, idParamSchema, offersSchema, pricingSchema } from "../../schemas/subscription.schemas";

const router = Router();

// The price and each school's standing: the platform owner only.
router.use(requireAuth, requireSuperAdmin);

router.get("/", getPricing);
router.put("/", validate(pricingSchema), savePricing);
// The Basic plan, its all-features add-on and the GST (docs/subscription.md).
router.get("/offers", getOffers);
router.put("/offers", validate(offersSchema), saveOffers);
router.get("/schools", listSchoolPlans);
// Every school's payments and plan: who paid what, which plan, add-on or not, and when it renews.
router.get("/payments", listPayments);
// One school's plan today (its review page), without the money of every school.
router.get("/schools/:id/plan", validate(idParamSchema, "params"), schoolPlan);
router.put("/schools/:id/free-till", validate(idParamSchema, "params"), validate(freeTillSchema), setFreeTill);

export default router;
