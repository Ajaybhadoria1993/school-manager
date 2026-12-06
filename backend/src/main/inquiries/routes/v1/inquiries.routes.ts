import { Router, type NextFunction, type Request, type Response } from "express";
import { requireAuth } from "../../../../middleware/auth";
import { requireSchoolPermission } from "../../../../middleware/permission";
import { ApiError } from "../../../../utils/ApiError";
import { FULL_ACCESS_ROLES } from "../../../permissions/constants";
import { validate } from "../../../../middleware/validate";
import { yearView } from "../../../../middleware/yearView";
import { addFollowUp, createInquiry, getInquiry, inquiryExists, listInquiries, markAdmitted, updateInquiry } from "../../controllers/inquiries.controller";
import { admittedSchema, createInquirySchema, followUpSchema, idParamSchema, listQuerySchema, updateInquirySchema } from "../../schemas/inquiries.schemas";

/**
 * `/api/v1/inquiries` (docs/inquiries.md): the admission inquiries. Seeing them is `inquiries.view` (the school admin and the principal always: they only READ);
 * writing and changing them is `inquiries.manage`, which the school admin and the principal never use (2026-12-06, the owner: "admin kabhi nahi banayega"). An inquiry is not of one year: while a past year is open nothing is changed, but all of them are there to read.
 */
const router = Router();
router.use(requireAuth, yearView);

const see = requireSchoolPermission("inquiries.view");
const mayWrite = requireSchoolPermission("inquiries.manage");
/** The school admin and the principal only read: the desk (the receptionist, or whoever the school ticks) writes. */
const manage = [
  (req: Request, _res: Response, next: NextFunction) => (req.user && FULL_ACCESS_ROLES.includes(req.user.role) ? next(ApiError.forbidden("Inquiries are written by the reception; you can read them", "INQUIRIES_READ_ONLY")) : next()),
  mayWrite,
];

router.get("/", see, validate(listQuerySchema, "query"), listInquiries);
router.post("/", manage, validate(createInquirySchema), createInquiry);
router.get("/:id", see, validate(idParamSchema, "params"), getInquiry);
router.put("/:id", manage, validate(idParamSchema, "params"), inquiryExists, validate(updateInquirySchema), updateInquiry);
router.post("/:id/follow-ups", manage, validate(idParamSchema, "params"), inquiryExists, validate(followUpSchema), addFollowUp);
router.post("/:id/admitted", manage, validate(idParamSchema, "params"), inquiryExists, validate(admittedSchema), markAdmitted);

export default router;
