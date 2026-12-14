import { Router } from "express";
import {
  forgotPasswordLimiter,
  inviteLinkLimiter,
  loginIpLimiter,
  loginLimiter,
  refreshLimiter,
  resetPasswordLimiter,
  signupLimiter,
} from "../../../../middleware/rateLimit";
import { requireAuthLoose } from "../../../../middleware/auth";
import { validate } from "../../../../middleware/validate";
import { requireCaptcha } from "../../../../middleware/captcha";
import {
  acceptInvite,
  acceptLoginInvite,
  forgotPassword,
  getInvite,
  getLoginInvite,
  googleLogin,
  googleSignup,
  login,
  logout,
  me,
  refresh,
  resetPassword,
  signup,
} from "../../controllers/auth.controller";
import {
  acceptInviteSchema,
  acceptLoginInviteSchema,
  forgotPasswordSchema,
  googleLoginSchema,
  googleSignupSchema,
  inviteTokenSchema,
  loginSchema,
  refreshSchema,
  resetPasswordSchema,
  signupSchema,
} from "../../schemas/auth.schemas";

const router = Router();

// Public
// The mobile app signs in and asks for a reset too, and has no captcha widget (middleware/captcha.ts).
router.post("/login", loginIpLimiter, loginLimiter, requireCaptcha({ allowApp: true }), validate(loginSchema), login);
router.post("/google", loginIpLimiter, validate(googleLoginSchema), googleLogin);
router.post("/google/signup", signupLimiter, validate(googleSignupSchema), googleSignup);
router.post("/refresh", refreshLimiter, validate(refreshSchema), refresh);
router.post("/logout", validate(refreshSchema), logout);
router.post("/signup", signupLimiter, requireCaptcha(), validate(signupSchema), signup);
// A POST with the token in the body, not a GET with it in the path: URLs end up in access logs.
router.post("/invite/check", inviteLinkLimiter, validate(inviteTokenSchema), getInvite);
router.post("/accept-invite", inviteLinkLimiter, validate(acceptInviteSchema), acceptInvite);
// A teacher's or a staff member's login: the emailed link, then the password they choose with it.
router.post("/login-invite/check", inviteLinkLimiter, validate(inviteTokenSchema), getLoginInvite);
router.post("/login-invite/accept", inviteLinkLimiter, validate(acceptLoginInviteSchema), acceptLoginInvite);
router.post("/forgot-password", forgotPasswordLimiter, requireCaptcha({ allowApp: true }), validate(forgotPasswordSchema), forgotPassword);
router.post("/reset-password", resetPasswordLimiter, validate(resetPasswordSchema), resetPassword);

// Logged in. Loose: a school that is still being set up or approved must still be able to ask "who am I?".
router.get("/me", requireAuthLoose, me);

export default router;
