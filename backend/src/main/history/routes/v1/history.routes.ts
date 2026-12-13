import { Router } from "express";
import { requireAuth } from "../../../../middleware/auth";
import { requireSchoolPermission } from "../../../../middleware/permission";
import { validate } from "../../../../middleware/validate";
import { listHistory } from "../../controllers/history.controller";
import { historyQuerySchema } from "../../schemas/history.schemas";

/**
 * `/api/v1/history` (docs/history.md): who changed what and when, for the History panel of every page. The school admin and the principal
 * always; anyone else when the school ticks `history.view` for their kind on the Permissions page. Only reads: the log is written by the
 * recordHistory middleware and never changed.
 */
const router = Router();
router.use(requireAuth);

router.get("/", requireSchoolPermission("history.view"), validate(historyQuerySchema, "query"), listHistory);

export default router;
