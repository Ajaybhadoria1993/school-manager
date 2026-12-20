import { Router } from "express";
import { requireAuth } from "../../../../middleware/auth";
import { requireSchoolPermission } from "../../../../middleware/permission";
import { validate } from "../../../../middleware/validate";
import { listLoginActivity, personLoginActivity, pingLoginActivity } from "../../controllers/loginActivity.controller";
import { pingSchema, rangeQuerySchema } from "../../schemas/loginActivity.schemas";

/**
 * `/api/v1/login-activity` (docs/login-activity.md). Every signed-in screen says once a minute that it is being used (kept for teachers
 * and staff only); the school admin, the principal and whoever they gave
 * *loginactivity.view* read who signed in and for how long. A "quiet" module: nothing of it goes into
 * History, the bell or the live screens (realtime/dataChanges.ts).
 */
const router = Router();
router.use(requireAuth);

const heads = requireSchoolPermission("loginactivity.view");

router.post("/ping", validate(pingSchema), pingLoginActivity);
router.get("/", heads, validate(rangeQuerySchema, "query"), listLoginActivity);
router.get("/:userId", heads, validate(rangeQuerySchema, "query"), personLoginActivity);

export default router;
