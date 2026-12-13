import { Router } from "express";
import { validate } from "../../../../middleware/validate";
import { openShared } from "../../controllers/accounts.controller";
import { tokenParamsSchema } from "../../schemas/accounts.schemas";

/** `/api/v1/shared/:token`: a paper opened from a link the school sent (no sign-in: the signed link is the key, and it names one school). */
const router = Router();
router.get("/:token", validate(tokenParamsSchema, "params"), openShared);

export default router;
