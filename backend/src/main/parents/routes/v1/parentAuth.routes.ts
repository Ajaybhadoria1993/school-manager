import { Router } from "express";
import { requireAuth, requireRole } from "../../../../middleware/auth";
import { parentCodeCheckLimiter, parentCodeLimiter } from "../../../../middleware/rateLimit";
import { validate } from "../../../../middleware/validate";
import { resendOtp, selectSchool, sendOtp, switchSchool, verifyOtp } from "../../controllers/parentAuth.controller";
import { selectSchoolSchema, sendOtpSchema, switchSchoolSchema, verifyOtpSchema } from "../../schemas/parentAuth.schemas";

/**
 * `/api/v1/parent-auth`: the parent app's sign-in by mobile number and WhatsApp code (docs/parent-app-login.md). Public. Refresh, sign out
 * and "who am I" are the usual `/auth/refresh`, `/auth/logout` and `/auth/me`. POSTs only, so a number is never in an address.
 * `switch-school` is the one call here that needs a signed-in parent.
 */
const router = Router();

router.post("/send-otp", parentCodeLimiter, validate(sendOtpSchema), sendOtp);
router.post("/resend-otp", parentCodeLimiter, validate(sendOtpSchema), resendOtp);
router.post("/verify-otp", parentCodeCheckLimiter, validate(verifyOtpSchema), verifyOtp);
router.post("/select-school", parentCodeCheckLimiter, validate(selectSchoolSchema), selectSchool);

router.post("/switch-school", requireAuth, requireRole("parent"), validate(switchSchoolSchema), switchSchool);

export default router;
