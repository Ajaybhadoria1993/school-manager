import { Router } from "express";
import { requireAuth } from "../../../../middleware/auth";
import { requireSchoolPermission } from "../../../../middleware/permission";
import { validate } from "../../../../middleware/validate";
import { yearView } from "../../../../middleware/yearView";
import { addVendor, cancelExpense, changeVendor, createExpense, deactivateVendor, expenseExists, getExpense, getOptions, listExpenses, listVendors, reactivateVendor, vendorExists } from "../../controllers/expenses.controller";
import { cancelSchema, createExpenseSchema, idParamSchema, listQuerySchema, vendorListQuerySchema, vendorSchema } from "../../schemas/expenses.schemas";

/**
 * `/api/v1/expenses` (docs/accounts.md > Expenses): what the school spends, and the vendors it buys from. Seeing them is `expenses.view`, writing
 * `expenses.manage` (the school admin and the principal always). An expense is written into the running session and is never deleted:
 * a wrong one is cancelled with a reason. yearView: a school admin may look at a past session; nothing is changed there.
 */
const router = Router();
router.use(requireAuth, yearView);

const see = requireSchoolPermission("expenses.view", "expenses.manage");
const change = requireSchoolPermission("expenses.manage");

router.get("/options", see, getOptions);
router.get("/vendors", see, validate(vendorListQuerySchema, "query"), listVendors);
router.post("/vendors", change, validate(vendorSchema), addVendor);
router.put("/vendors/:id", change, validate(idParamSchema, "params"), vendorExists, validate(vendorSchema), changeVendor);
router.post("/vendors/:id/deactivate", change, validate(idParamSchema, "params"), vendorExists, deactivateVendor);
router.post("/vendors/:id/reactivate", change, validate(idParamSchema, "params"), vendorExists, reactivateVendor);

router.get("/", see, validate(listQuerySchema, "query"), listExpenses);
router.post("/", change, validate(createExpenseSchema), createExpense);
router.get("/:id", see, validate(idParamSchema, "params"), getExpense);
router.post("/:id/cancel", change, validate(idParamSchema, "params"), expenseExists, validate(cancelSchema), cancelExpense);

export default router;
