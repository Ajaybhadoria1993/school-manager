import { Router } from "express";
import { requireAuth, requireRole } from "../../../../middleware/auth";
import { validate } from "../../../../middleware/validate";
import { yearView } from "../../../../middleware/yearView";
import { createRequest, decideRequest, deciders, getSettings, listRequests, myRequests, saveSettings } from "../../controllers/requests.controller";
import { createRequestSchema, decideSchema, idParamSchema, listRequestsSchema, settingsSchema } from "../../schemas/requests.schemas";

/**
 * `/api/v1/requests` (docs/requests.md): asking the school admin to change what is locked once given (a document, CW/HW, a child's
 * marks, an exam's syllabus), and the admin's answers. Who answers: the school admin, and the principal when the admin allows it (`/settings`).
 */
const router = Router();
router.use(requireAuth, yearView);

/** The people of the school who give files or marks; a parent or a student asks nothing here. */
const askers = requireRole("school_admin", "principal", "accountant", "teacher", "receptionist", "management", "staff");

router.get("/settings", getSettings);
router.put("/settings", requireRole("school_admin"), validate(settingsSchema), saveSettings);
router.get("/mine", askers, myRequests);
router.post("/", askers, validate(createRequestSchema), createRequest);
router.get("/", deciders, validate(listRequestsSchema, "query"), listRequests);
router.post("/:id/decide", deciders, validate(idParamSchema, "params"), validate(decideSchema), decideRequest);

export default router;
