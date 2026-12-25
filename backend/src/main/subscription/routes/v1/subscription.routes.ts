import { Router } from "express";
import { requireAuth } from "../../../../middleware/auth";
import { requireSubscriber } from "../../../../middleware/permission";
import { validate } from "../../../../middleware/validate";
import { confirmOrder, getSubscription, makeOrder, razorpayWebhook } from "../../controllers/subscription.controller";
import { confirmSchema, idParamSchema, orderSchema } from "../../schemas/subscription.schemas";

const router = Router();

// Razorpay calls this itself, with no sign-in: its signature is the proof (controller).
router.post("/webhook/razorpay", razorpayWebhook);

// The school's money: its administrator, and whoever of the people who run the school was given it while being added (2026-12-14).
router.use(requireAuth, requireSubscriber);

router.get("/", getSubscription);
router.post("/orders", validate(orderSchema), makeOrder);
router.post("/orders/:id/confirm", validate(idParamSchema, "params"), validate(confirmSchema), confirmOrder);

export default router;
