import { Router } from "express";
import { requireAuth, requireSuperAdmin } from "../../../../middleware/auth";
import { validate } from "../../../../middleware/validate";
import { countLogs, deleteLog, deleteLogs, getHealth, listLogs, recentLogs } from "../../controllers/monitoring.controller";
import { logFilterSchema, logIdSchema, logListSchema } from "../../schemas/monitoring.schemas";

const router = Router();

// Every school's health and failures: the platform owner only (docs/school-health.md).
router.use(requireAuth, requireSuperAdmin);

router.get("/schools", getHealth);
router.get("/logs", validate(logListSchema, "query"), listLogs);
router.get("/logs/count", validate(logFilterSchema, "query"), countLogs);
// The number on the menu: logs of the last day.
router.get("/logs/recent", recentLogs);
// Deleting is for good. A body says which (a filter), so it is a POST.
router.post("/logs/delete", validate(logFilterSchema), deleteLogs);
router.delete("/logs/:id", validate(logIdSchema, "params"), deleteLog);

export default router;
