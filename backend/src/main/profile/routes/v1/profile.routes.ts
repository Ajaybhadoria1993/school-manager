import { Router } from "express";
import { requireAuth, requireAuthLoose, requireRole } from "../../../../middleware/auth";
import { photoFile } from "../../../../middleware/uploadPhoto";
import { resumeFile } from "../../../../middleware/uploadResume";
import { documentFile } from "../../../../middleware/uploadDocument";
import { numberTryLimiter } from "../../../../middleware/rateLimit";
import { validate } from "../../../../middleware/validate";
import { downloadResume, getDocument, getDocuments, myPersonRecords, saveOwnDocument, getMyPhoto, getMyProfile, getResume, myTeacherRecords, removeMyPhoto, removeResume, saveMyPhoto, saveOwnResume, updateMyProfile } from "../../controllers/profile.controller";
import { ownProfileSchema } from "../../schemas/profile.schemas";

/**
 * `/api/v1/profile` (docs/profiles.md): the signed-in person's own details and photo, for everyone who works at the school (not parents).
 */
const router = Router();

const staffOfSchool = requireRole("school_admin", "principal", "accountant", "teacher", "receptionist", "management", "staff");

// The photo can be added during onboarding too, so these do not wait for the school's approval.
router.get("/photo", requireAuthLoose, staffOfSchool, getMyPhoto);
router.put("/photo", requireAuthLoose, staffOfSchool, photoFile, saveMyPhoto);
router.delete("/photo", requireAuthLoose, staffOfSchool, removeMyPhoto);

// The details of an approved school: while it is being set up, its onboarding form is where they are written.
router.get("/", requireAuth, staffOfSchool, getMyProfile);
router.put("/", requireAuth, staffOfSchool, numberTryLimiter, validate(ownProfileSchema), updateMyProfile);

// A teacher's own resume (a staff member who also teaches too).
router.get("/resume", requireAuth, staffOfSchool, myTeacherRecords, getResume);
router.get("/resume/file", requireAuth, staffOfSchool, myTeacherRecords, downloadResume);
router.put("/resume", requireAuth, staffOfSchool, myTeacherRecords, resumeFile, saveOwnResume);
router.delete("/resume", requireAuth, staffOfSchool, myTeacherRecords, removeResume);

// A teacher's or a staff member's own joining documents (2026-12-05): they upload and replace; removing is the school's.
router.get("/documents", requireAuth, staffOfSchool, myPersonRecords, getDocuments);
router.get("/documents/:key", requireAuth, staffOfSchool, myPersonRecords, getDocument);
router.put("/documents/:key", requireAuth, staffOfSchool, myPersonRecords, documentFile, saveOwnDocument);

export default router;
