import { Router } from "express";
import { requireAuth, requireSuperAdmin } from "../../../../middleware/auth";
import { validate } from "../../../../middleware/validate";
import { getPricing, listSchoolPlans, savePricing, setFreeTill } from "../../controllers/subscription.controller";
import { freeTillSchema, idParamSchema, pricingSchema } from "../../schemas/subscription.schemas";

const router = Router();

// The price and each school's standing: the platform owner only.
router.use(requireAuth, requireSuperAdmin);

router.get("/", getPricing);
router.put("/", validate(pricingSchema), savePricing);
router.get("/schools", listSchoolPlans);
router.put("/schools/:id/free-till", validate(idParamSchema, "params"), validate(freeTillSchema), setFreeTill);

export default router;
