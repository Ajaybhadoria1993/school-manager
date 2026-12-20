import { Router, type NextFunction, type Request, type Response } from "express";
import { requireAuth } from "../../../../middleware/auth";
import { requireSchoolPermission } from "../../../../middleware/permission";
import { ApiError } from "../../../../utils/ApiError";
import { FULL_ACCESS_ROLES } from "../../../permissions/constants";
import { validate } from "../../../../middleware/validate";
import { yearView } from "../../../../middleware/yearView";
import { resumeFile } from "../../../../middleware/uploadResume";
import {
  addFollowUp,
  createInquiry,
  createPerson,
  downloadPersonResume,
  getInquiry,
  inquiryExists,
  listInquiries,
  listPeople,
  markAdmitted,
  personExists,
  removePersonResume,
  savePersonResume,
  sharePersonResume,
  updateInquiry,
  updatePerson,
} from "../../controllers/inquiries.controller";
import {
  admittedSchema,
  createInquirySchema,
  createPersonSchema,
  followUpSchema,
  idParamSchema,
  listQuerySchema,
  personListSchema,
  updateInquirySchema,
  updatePersonSchema,
} from "../../schemas/inquiries.schemas";

/**
 * `/api/v1/inquiries` (docs/inquiries.md): the admission inquiries. Seeing them is `inquiries.view` (the school admin and the principal always: they only READ);
 * writing and changing them is `inquiries.manage`, which the school admin and the principal never use (2026-12-06, the owner: "admin kabhi nahi banayega"). An inquiry is not of one year: while a past year is open nothing is changed, but all of them are there to read.
 */
const router = Router();
router.use(requireAuth, yearView);

const see = requireSchoolPermission("inquiries.view");
const mayWrite = requireSchoolPermission("inquiries.manage");
/** The school admin and the principal only read: the desk (the receptionist, or whoever the school ticks) writes. */
const notTheHeads = (req: Request, _res: Response, next: NextFunction) => (req.user && FULL_ACCESS_ROLES.includes(req.user.role) ? next(ApiError.forbidden("Inquiries are written by the reception; you can read them", "INQUIRIES_READ_ONLY")) : next());
const manage = [notTheHeads, mayWrite];

// Teachers, staff and anyone else who came: before "/:id", which would take "people" for an id.
const person = [validate(idParamSchema, "params"), personExists];
router.get("/people", see, validate(personListSchema, "query"), listPeople);
router.post("/people", manage, validate(createPersonSchema), createPerson);
router.put("/people/:id", manage, ...person, validate(updatePersonSchema), updatePerson);
router.get("/people/:id/resume/file", see, ...person, downloadPersonResume);
router.post("/people/:id/resume/share", see, ...person, sharePersonResume);
router.put("/people/:id/resume", manage, ...person, resumeFile, savePersonResume);
router.delete("/people/:id/resume", manage, ...person, removePersonResume);

router.get("/", see, validate(listQuerySchema, "query"), listInquiries);
router.post("/", manage, validate(createInquirySchema), createInquiry);
router.get("/:id", see, validate(idParamSchema, "params"), getInquiry);
router.put("/:id", manage, validate(idParamSchema, "params"), inquiryExists, validate(updateInquirySchema), updateInquiry);
router.post("/:id/follow-ups", manage, validate(idParamSchema, "params"), inquiryExists, validate(followUpSchema), addFollowUp);
router.post("/:id/admitted", manage, validate(idParamSchema, "params"), inquiryExists, validate(admittedSchema), markAdmitted);

export default router;
