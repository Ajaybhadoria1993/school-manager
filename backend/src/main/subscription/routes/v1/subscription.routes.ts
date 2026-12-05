import { Router } from "express";
import { requireAuth, requireRole } from "../../../../middleware/auth";
import { validate } from "../../../../middleware/validate";
import { confirmOrder, getSubscription, makeOrder } from "../../controllers/subscription.controller";
import { idParamSchema, orderSchema } from "../../schemas/subscription.schemas";

const router = Router();

// The school's money: its administrator only (not a permission that can be given away).
router.use(requireAuth, requireRole("school_admin"));

router.get("/", getSubscription);
router.post("/orders", validate(orderSchema), makeOrder);
router.post("/orders/:id/confirm", validate(idParamSchema, "params"), confirmOrder);

export default router;
