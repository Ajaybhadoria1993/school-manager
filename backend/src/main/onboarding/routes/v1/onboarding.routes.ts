import { Router } from "express";
import { requireAuthLoose, requireRole } from "../../../../middleware/auth";
import { numberTryLimiter } from "../../../../middleware/rateLimit";
import { validate } from "../../../../middleware/validate";
import { logoFile } from "../../../../middleware/uploadLogo";
import { addBranch, getOnboarding, removeLogo, saveLogo, saveStep, submitOnboarding, updateBranch, updateSchoolProfile } from "../../controllers/onboarding.controller";
import { addBranchSchema, branchKeyParamSchema, branchPlaceSchema, profileSchema, stepParamSchema } from "../../schemas/onboarding.schemas";

const router = Router();

// Loose: these are exactly the routes a school needs BEFORE it is approved.
router.use(requireAuthLoose, requireRole("school_admin"));

router.get("/", getOnboarding);
router.put("/steps/:step", numberTryLimiter, validate(stepParamSchema, "params"), saveStep);
// An approved school's admin can update its public details without reopening onboarding or changing approval progress.
router.put("/profile", numberTryLimiter, validate(profileSchema), updateSchoolProfile);
// An approved school's other branches: change one's address and contact, or add one (with its boards, classes and timing).
router.put("/branches/:key", numberTryLimiter, validate(branchKeyParamSchema, "params"), validate(branchPlaceSchema), updateBranch);
router.post("/branches", numberTryLimiter, validate(addBranchSchema), addBranch);
router.put("/logo", logoFile, saveLogo);
router.delete("/logo", removeLogo);
router.post("/submit", submitOnboarding);

export default router;
