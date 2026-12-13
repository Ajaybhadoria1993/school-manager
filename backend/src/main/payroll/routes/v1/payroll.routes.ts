import { Router } from "express";
import { requireAuth } from "../../../../middleware/auth";
import { requireSchoolPermission } from "../../../../middleware/permission";
import { validate } from "../../../../middleware/validate";
import { yearView } from "../../../../middleware/yearView";
import { batchExists, editSlip, generateMonth, getMonth, getSlip, getStructure, giveSalary, listPeople, mySlips, paymentExists, payMonth, paySlip, personExists, reopenSlip, setStructure, slipExists, undoSalary, undoSalaryBatch } from "../../controllers/payroll.controller";
import { batchParamSchema, editSlipSchema, generateSchema, monthParamSchema, payAllSchema, paySchema, peopleQuerySchema, personParamSchema, reopenSchema, salaryPaymentSchema, slipParamSchema, structureSchema } from "../../schemas/payroll.schemas";

/**
 * `/api/v1/payroll` (docs/accounts.md > Payroll): the salary of the school's teachers and staff. Seeing it is `payroll.view`, changing it
 * `payroll.manage` (the school admin and the principal always). `/mine` is for any teacher or staff member: their own paid slips, no permission.
 */
const router = Router();
router.use(requireAuth, yearView);

const see = requireSchoolPermission("payroll.view", "payroll.manage");
const change = requireSchoolPermission("payroll.manage");

router.get("/mine", mySlips);
router.get("/people", see, validate(peopleQuerySchema, "query"), listPeople);
router.get("/people/:type/:id", see, validate(personParamSchema, "params"), personExists, getStructure);
router.put("/people/:type/:id", change, validate(personParamSchema, "params"), personExists, validate(structureSchema), setStructure);

// A month's salary given without a slip, and undone within 24 hours.
router.post("/payments", change, validate(salaryPaymentSchema), giveSalary);
router.post("/payments/batch/:batch/undo", change, validate(batchParamSchema, "params"), batchExists, undoSalaryBatch);
router.post("/payments/:id/undo", change, validate(slipParamSchema, "params"), paymentExists, undoSalary);

router.get("/months/:month", see, validate(monthParamSchema, "params"), getMonth);
router.post("/months/:month/generate", change, validate(monthParamSchema, "params"), validate(generateSchema), generateMonth);
router.post("/months/:month/pay", change, validate(monthParamSchema, "params"), validate(payAllSchema), payMonth);

router.get("/slips/:id", see, validate(slipParamSchema, "params"), getSlip);
router.put("/slips/:id", change, validate(slipParamSchema, "params"), slipExists, validate(editSlipSchema), editSlip);
router.post("/slips/:id/pay", change, validate(slipParamSchema, "params"), slipExists, validate(paySchema), paySlip);
router.post("/slips/:id/reopen", change, validate(slipParamSchema, "params"), slipExists, validate(reopenSchema), reopenSlip);

export default router;
