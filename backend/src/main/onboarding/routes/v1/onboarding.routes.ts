import { Router } from "express";
import { requireAuthLoose, requireRole } from "../../../../middleware/auth";
import { numberTryLimiter } from "../../../../middleware/rateLimit";
import { requireSchoolPermission } from "../../../../middleware/permission";
import { validate } from "../../../../middleware/validate";
import { logoFile } from "../../../../middleware/uploadLogo";
import { addBranch, getOnboarding, removeLogo, saveLogo, saveStep, submitOnboarding, updateBranch, updateSchoolProfile } from "../../controllers/onboarding.controller";
import { addBranchSchema, branchKeyParamSchema, branchPlaceSchema, profileSchema, stepParamSchema } from "../../schemas/onboarding.schemas";

const router = Router();

// Loose: these are exactly the routes a school needs BEFORE it is approved.
router.use(requireAuthLoose);

/** Setting the school up and adding a branch: the school admin's alone. Its details and logo: also whoever was given *school.settings*. */
const adminOnly = requireRole("school_admin");
const details = requireSchoolPermission("school.settings");

router.get("/", details, getOnboarding);
router.put("/steps/:step", adminOnly, numberTryLimiter, validate(stepParamSchema, "params"), saveStep);
// An approved school's admin can update its public details without reopening onboarding or changing approval progress.
router.put("/profile", details, numberTryLimiter, validate(profileSchema), updateSchoolProfile);
// An approved school's other branches: change one's address and contact, or add one (with its boards, classes and timing).
router.put("/branches/:key", details, numberTryLimiter, validate(branchKeyParamSchema, "params"), validate(branchPlaceSchema), updateBranch);
router.post("/branches", adminOnly, numberTryLimiter, validate(addBranchSchema), addBranch);
router.put("/logo", details, logoFile, saveLogo);
router.delete("/logo", details, removeLogo);
router.post("/submit", adminOnly, submitOnboarding);

export default router;
