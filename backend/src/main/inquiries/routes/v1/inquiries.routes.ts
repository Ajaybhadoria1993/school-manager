import { Router } from "express";
import { requireAuth } from "../../../../middleware/auth";
import { requireSchoolPermission } from "../../../../middleware/permission";
import { validate } from "../../../../middleware/validate";
import { yearView } from "../../../../middleware/yearView";
import { resumeFile } from "../../../../middleware/uploadResume";
import {
  addFollowUp,
  createInquiry,
  createPerson,
  downloadPersonResume,
  familyOfNumber,
  getInquiry,
  inquiryExists,
  listInquiries,
  listPeople,
  markAdmitted,
  personExists,
  removePersonResume,
  savePersonResume,
  sharePersonResume,
  thankInquiry,
  thankPerson,
  updateInquiry,
  updatePerson,
} from "../../controllers/inquiries.controller";
import {
  admittedSchema,
  createInquirySchema,
  createPersonSchema,
  familySchema,
  followUpSchema,
  idParamSchema,
  listQuerySchema,
  personListSchema,
  updateInquirySchema,
  updatePersonSchema,
} from "../../schemas/inquiries.schemas";

/**
 * `/api/v1/inquiries` (docs/inquiries.md): the admission inquiries. Seeing them is `inquiries.view`, writing and changing them is
 * `inquiries.manage`; the school admin and the principal have both (2026-12-26, ending the read-only rule of 2026-12-06). An inquiry is not of one year: while a past year is open nothing is changed, but all of them are there to read.
 */
const router = Router();
router.use(requireAuth, yearView);

const see = requireSchoolPermission("inquiries.view");
/** Writing: the desk, and since 2026-12-26 the school admin and the principal too (the owner: "admin side bhi Add inquiry rakho"). */
const manage = requireSchoolPermission("inquiries.manage");

// Teachers, staff and anyone else who came: before "/:id", which would take "people" for an id.
const person = [validate(idParamSchema, "params"), personExists];
router.get("/people", see, validate(personListSchema, "query"), listPeople);
router.post("/people", manage, validate(createPersonSchema), createPerson);
router.put("/people/:id", manage, ...person, validate(updatePersonSchema), updatePerson);
router.post("/people/:id/whatsapp", manage, ...person, thankPerson);
router.get("/people/:id/resume/file", see, ...person, downloadPersonResume);
router.post("/people/:id/resume/share", see, ...person, sharePersonResume);
router.put("/people/:id/resume", manage, ...person, resumeFile, savePersonResume);
router.delete("/people/:id/resume", manage, ...person, removePersonResume);

// Which children of this number already study here, as the desk types it (a POST: the number stays out of the address).
router.post("/family", manage, validate(familySchema), familyOfNumber);
router.get("/", see, validate(listQuerySchema, "query"), listInquiries);
router.post("/", manage, validate(createInquirySchema), createInquiry);
router.get("/:id", see, validate(idParamSchema, "params"), getInquiry);
router.put("/:id", manage, validate(idParamSchema, "params"), inquiryExists, validate(updateInquirySchema), updateInquiry);
router.post("/:id/follow-ups", manage, validate(idParamSchema, "params"), inquiryExists, validate(followUpSchema), addFollowUp);
router.post("/:id/whatsapp", manage, validate(idParamSchema, "params"), inquiryExists, thankInquiry);
router.post("/:id/admitted", manage, validate(idParamSchema, "params"), inquiryExists, validate(admittedSchema), markAdmitted);

export default router;
