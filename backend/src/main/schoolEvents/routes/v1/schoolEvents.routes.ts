import { Router } from "express";
import { requireAuth } from "../../../../middleware/auth";
import { requireSchoolPermission } from "../../../../middleware/permission";
import { validate } from "../../../../middleware/validate";
import { yearView } from "../../../../middleware/yearView";
import { EVENT_COLLECT, EVENT_MANAGE, EVENT_SEE } from "../../constants";
import {
  cancelReceipt,
  chooseForStudent,
  createEvent,
  eventExists,
  getEvent,
  listEvents,
  listReceipts,
  listStudents,
  payForStudent,
  removeEvent,
  updateEvent,
} from "../../controllers/schoolEvents.controller";
import { cancelSchema, choiceSchema, eventSchema, idParamSchema, paySchema, receiptParamSchema, studentParamSchema, studentsQuerySchema } from "../../schemas/schoolEvents.schemas";

/**
 * `/api/v1/school-events` (docs/events.md): the school's events and functions and the money each asks, kept apart from Fees. Seeing them is
 * `events.view`, taking the money and saying who joins `events.collect`, making events and cancelling a receipt `events.manage` (the school
 * admin and the principal always). yearView: a past session is only looked at.
 */
const router = Router();
router.use(requireAuth, yearView);

const see = requireSchoolPermission(...EVENT_SEE);
const collect = requireSchoolPermission(...EVENT_COLLECT, ...EVENT_MANAGE);
const manage = requireSchoolPermission(...EVENT_MANAGE);

router.get("/", see, listEvents);
router.post("/", manage, validate(eventSchema), createEvent);
router.get("/:id", see, validate(idParamSchema, "params"), getEvent);
router.put("/:id", manage, validate(idParamSchema, "params"), eventExists, validate(eventSchema), updateEvent);
router.delete("/:id", manage, validate(idParamSchema, "params"), eventExists, removeEvent);
router.get("/:id/students", see, validate(idParamSchema, "params"), validate(studentsQuerySchema, "query"), listStudents);
router.post("/:id/students/:studentId/payments", collect, validate(studentParamSchema, "params"), eventExists, validate(paySchema), payForStudent);
router.post("/:id/students/:studentId/choice", collect, validate(studentParamSchema, "params"), eventExists, validate(choiceSchema), chooseForStudent);
router.get("/:id/receipts", see, validate(idParamSchema, "params"), listReceipts);
router.post("/:id/receipts/:receiptId/cancel", manage, validate(receiptParamSchema, "params"), eventExists, validate(cancelSchema), cancelReceipt);

export default router;
