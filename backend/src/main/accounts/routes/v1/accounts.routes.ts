import { Router } from "express";
import { requireAuth } from "../../../../middleware/auth";
import { yearView } from "../../../../middleware/yearView";
import { validate } from "../../../../middleware/validate";
import { requireSchoolPermission } from "../../../../middleware/permission";
import { downloadDayBook, downloadPaper, getDayBook, getSummary, paperAllowed, shareDayBook, sharePaper, whatsappPaper } from "../../controllers/accounts.controller";
import { paperParamsSchema, paperQuerySchema, rangeQuerySchema, shareSchema } from "../../schemas/accounts.schemas";

/**
 * `/api/v1/accounts`: the accountant's desk (docs/accounts.md). The papers the school hands out as a PDF (fee receipt, fee bill, salary slip,
 * expense voucher): download one, send it to the parent on WhatsApp, or make a link to it that opens without signing in. More is added with
 * Expenses, Payroll and the Reports.
 */
const router = Router();
router.use(requireAuth, yearView);

router.get("/papers/:kind/:id", validate(paperParamsSchema, "params"), paperAllowed, validate(paperQuerySchema, "query"), downloadPaper);
router.post("/papers/:kind/:id/share", validate(paperParamsSchema, "params"), paperAllowed, validate(shareSchema), sharePaper);
router.post("/papers/:kind/:id/whatsapp", validate(paperParamsSchema, "params"), paperAllowed, validate(paperQuerySchema), whatsappPaper);

// The day book and the money summary of the days asked (`accounts.reports`; the school admin and the principal always).
const reports = requireSchoolPermission("accounts.reports");
router.get("/day-book", reports, validate(rangeQuerySchema, "query"), getDayBook);
router.get("/day-book.pdf", reports, validate(rangeQuerySchema, "query"), downloadDayBook);
router.post("/day-book/share", reports, validate(rangeQuerySchema), shareDayBook);
router.get("/summary", reports, validate(rangeQuerySchema, "query"), getSummary);

export default router;
