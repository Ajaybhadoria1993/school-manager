import { Router } from "express";
import { requireAuth, requireRole } from "../../../../middleware/auth";
import { requireFeeConfirmer, requireSchoolPermission } from "../../../../middleware/permission";
import { validate } from "../../../../middleware/validate";
import { yearView } from "../../../../middleware/yearView";
import { addItem, classExists, copyFees, getStructure, removeFullPay, removeItem, saveLateFine, saveReminder, saveSections, setFullPay, setPlan, updateItem } from "../../controllers/fees.controller";
import {
  bouncePayment,
  cancelPayment,
  cancelRefund,
  clearPayment,
  confirmFees,
  enterUpload,
  getAccount,
  giveRefund,
  listConfirmPeople,
  listStudentFees,
  listToConfirm,
  readUpload,
  remindParent,
  removeDiscount,
  resetLines,
  saveConfirmPeople,
  waiveFine,
  setBus,
  setDiscount,
  setOptional,
  setOwnLines,
  setStudentPlan,
  setStudentType,
  settleAccount,
  studentExists,
  takePayment,
  uploadTemplate,
} from "../../controllers/studentFees.controller";
import { importFile } from "../../../../middleware/uploadSheet";
import {
  accountQuerySchema,
  bounceSchema,
  cancelSchema,
  classParamsSchema,
  confirmPeopleSchema,
  confirmSchema,
  copySchema,
  discountSchema,
  feeItemSchema,
  fullPaySchema,
  itemParamsSchema,
  lateFineSchema,
  lineParamsSchema,
  optionalSchema,
  ownLinesSchema,
  paymentParamsSchema,
  paymentSchema,
  planSchema,
  busSchema,
  refundParamsSchema,
  refundSchema,
  reminderSchema,
  waiveSchema,
  sectionsSchema,
  settleSchema,
  studentListSchema,
  studentParamsSchema,
  templateQuerySchema,
  typeSchema,
  uploadSchema,
} from "../../schemas/fees.schemas";

/**
 * `/api/v1/fees`: each class's fees for a session (the yearly fee and its instalments, separate fees, admission fees, the discount for paying
 * at once), the school's fee reminder, and every student's fee account with its receipts. Who may look and who may change follows the school's
 * Permissions (fees.view: the class fees; fees.collect: student fees, take payments; fees.manage: change fees); a teacher or a parent never
 * reaches these pages (a parent reads their child's fees under /parent). yearView: a school admin may look at a past year (X-Academic-Year);
 * changes are refused there; an earlier year's dues are paid from the running view, naming the year.
 */
const router = Router();

router.use(requireAuth, yearView);

const see = requireSchoolPermission("fees.view");
const change = requireSchoolPermission("fees.manage");
const klass = validate(classParamsSchema, "params");
const item = validate(itemParamsSchema, "params");

router.get("/structure", see, getStructure);
router.post("/structure/:classId/items", change, klass, classExists, validate(feeItemSchema), addItem);
router.put("/structure/:classId/items/:itemId", change, item, classExists, validate(feeItemSchema), updateItem);
router.delete("/structure/:classId/items/:itemId", change, item, removeItem);
router.put("/structure/:classId/plan", change, klass, classExists, validate(planSchema), setPlan);
router.put("/structure/:classId/full-pay", change, klass, classExists, validate(fullPaySchema), setFullPay);
router.delete("/structure/:classId/full-pay", change, klass, removeFullPay);
router.post("/structure/:classId/copy", change, klass, classExists, validate(copySchema), copyFees);
router.put("/reminder", change, validate(reminderSchema), saveReminder);
router.put("/late-fine", change, validate(lateFineSchema), saveLateFine);
router.put("/sections", change, validate(sectionsSchema), saveSections);

// ---- student fees: every student's account, receipts, the school's own changes -------------------------------------------------------------
const students = requireSchoolPermission("fees.collect", "fees.manage");
// One student's account is also read by whoever may only look at the fees (fees.view: the vice principal, the director), as on the student's page.
const oneStudent = requireSchoolPermission("fees.view", "fees.collect", "fees.manage");
const collect = requireSchoolPermission("fees.collect");
const student = [validate(studentParamsSchema, "params"), studentExists];

router.get("/students", students, validate(studentListSchema, "query"), listStudentFees);
router.put("/students/type", change, validate(typeSchema), setStudentType);
router.get("/students/:studentId", oneStudent, ...student, validate(accountQuerySchema, "query"), getAccount);
// The fee due, asked of the parent on WhatsApp: whoever collects or manages the fees.
router.post("/students/:studentId/remind", students, ...student, remindParent);
router.put("/students/:studentId/optional", change, ...student, validate(optionalSchema), setOptional);
router.put("/students/:studentId/discount", change, ...student, validate(discountSchema), setDiscount);
router.delete("/students/:studentId/discount", change, ...student, removeDiscount);
router.put("/students/:studentId/lines", change, ...student, validate(ownLinesSchema), setOwnLines);
router.delete("/students/:studentId/lines", change, ...student, resetLines);
router.put("/students/:studentId/plan", change, ...student, validate(planSchema), setStudentPlan);
router.put("/students/:studentId/bus", change, ...student, validate(busSchema), setBus);
router.put("/students/:studentId/fines/:lineId/waive", change, validate(lineParamsSchema, "params"), studentExists, validate(waiveSchema), waiveFine);
router.post("/students/:studentId/payments", collect, ...student, validate(paymentSchema), takePayment);
router.post("/students/:studentId/payments/:paymentId/cancel", change, validate(paymentParamsSchema, "params"), studentExists, validate(cancelSchema), cancelPayment);
// A cheque or a demand draft: cleared (its money goes on the fees) or bounced (cancelled, with a charge if the school asks one).
router.post("/students/:studentId/payments/:paymentId/clear", change, validate(paymentParamsSchema, "params"), studentExists, clearPayment);
router.post("/students/:studentId/payments/:paymentId/bounce", change, validate(paymentParamsSchema, "params"), studentExists, validate(bounceSchema), bouncePayment);
router.post("/students/:studentId/settle", change, ...student, validate(settleSchema), settleAccount);
router.post("/students/:studentId/refunds", change, ...student, validate(refundSchema), giveRefund);
router.post("/students/:studentId/refunds/:refundId/cancel", change, validate(refundParamsSchema, "params"), studentExists, validate(cancelSchema), cancelRefund);

// ---- the fees that came from the session before for single students: the school admin's word, or of whoever the admin chose ---------------
router.get("/confirm", requireFeeConfirmer, listToConfirm);
router.post("/confirm", requireFeeConfirmer, validate(confirmSchema), confirmFees);
router.get("/confirm/people", requireRole("school_admin"), listConfirmPeople);
router.put("/confirm/people", requireRole("school_admin"), validate(confirmPeopleSchema), saveConfirmPeople);

// ---- bringing in money already paid, from an Excel file ----------------------------------------------------------------------------------
router.get("/collection/template", collect, validate(templateQuerySchema, "query"), uploadTemplate);
router.post("/collection/read", collect, importFile, readUpload);
router.post("/collection/import", collect, validate(uploadSchema), enterUpload);

export default router;
