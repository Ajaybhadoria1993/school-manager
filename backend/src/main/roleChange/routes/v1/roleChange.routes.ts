import { Router } from "express";
import { requireAuth, requireRole } from "../../../../middleware/auth";
import { validate } from "../../../../middleware/validate";
import { askRoleChange, cancelRoleChange, myRoleChange } from "../../controllers/roleChange.controller";
import { createRoleChangeSchema } from "../../schemas/roleChange.schemas";

/** `/api/v1/role-change`: the main admin asks the platform team to change their own post. Their answers are under `/tenants/role-changes`. */
const router = Router();
router.use(requireAuth, requireRole("school_admin"));

router.get("/", myRoleChange);
router.post("/", validate(createRoleChangeSchema), askRoleChange);
router.delete("/", cancelRoleChange);

export default router;
