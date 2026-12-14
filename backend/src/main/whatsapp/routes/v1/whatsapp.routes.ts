import { Router } from "express";
import { requireAuth, requireRole } from "../../../../middleware/auth";
import { validate } from "../../../../middleware/validate";
import { getWhatsApp, setStaffReport, setWhatsAppEnabled } from "../../controllers/whatsapp.controller";
import { staffReportSchema, whatsappEnableSchema } from "../../schemas/whatsapp.schemas";

const router = Router();

// The school's own switch. The super admin's permission is on /tenants/:id/whatsapp.
router.use(requireAuth, requireRole("school_admin"));
router.get("/", getWhatsApp);
router.put("/", validate(whatsappEnableSchema), setWhatsAppEnabled);
router.put("/staff-report", validate(staffReportSchema), setStaffReport);

export default router;
