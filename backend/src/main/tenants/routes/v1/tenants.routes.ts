import { Router } from "express";
import { requireAuth, requireSuperAdmin } from "../../../../middleware/auth";
import { inviteLimiter } from "../../../../middleware/rateLimit";
import { validate } from "../../../../middleware/validate";
import {
  approveSchool,
  getCounts,
  getOverview,
  getReview,
  inviteSchool,
  listTenants,
  reactivateSchool,
  rejectSchool,
  resendInvite,
  suspendSchool,
} from "../../controllers/tenants.controller";
import {
  approveSchema,
  inviteSchoolSchema,
  listTenantsQuerySchema,
  reactivateSchema,
  rejectSchema,
  suspendSchema,
  tenantIdParamSchema,
} from "../../schemas/tenants.schemas";
import { allowWhatsApp } from "../../../whatsapp/controllers/whatsapp.controller";
import { whatsappAllowSchema } from "../../../whatsapp/schemas/whatsapp.schemas";

import { getSchoolFeatures, setSchoolFeatures } from "../../../features/controllers/features.controller";
import { featuresSchema } from "../../../features/schemas/features.schemas";
import { approveQrRequest, listQrRequests, rejectQrRequest } from "../../../attendance/controllers/attendance.controller";
import { qrRequestIdParamSchema } from "../../../attendance/schemas/attendance.schemas";

import { approveRoleChange, listRoleChanges, rejectRoleChange } from "../../../roleChange/controllers/roleChange.controller";
import { listRoleChangesSchema, rejectRoleChangeSchema, roleChangeIdSchema } from "../../../roleChange/schemas/roleChange.schemas";

const router = Router();

// Everything here is for the platform owner only.
router.use(requireAuth, requireSuperAdmin);

router.get("/", validate(listTenantsQuerySchema, "query"), listTenants);
// Fixed paths first: otherwise "/:id" would swallow them.
router.get("/counts", getCounts);
router.get("/overview", getOverview);
// The school admins' requests to change their own post (main/roleChange).
router.get("/role-changes", validate(listRoleChangesSchema, "query"), listRoleChanges);
router.post("/role-changes/:id/approve", validate(roleChangeIdSchema, "params"), approveRoleChange);
router.post("/role-changes/:id/reject", validate(roleChangeIdSchema, "params"), validate(rejectRoleChangeSchema), rejectRoleChange);
// A school's new attendance QR is made only when the super admin approves it (2026-12-20).
router.get("/qr-requests", listQrRequests);
router.post("/qr-requests/:id/approve", validate(qrRequestIdParamSchema, "params"), approveQrRequest);
router.post("/qr-requests/:id/reject", validate(qrRequestIdParamSchema, "params"), rejectQrRequest);
router.post("/invite", inviteLimiter, validate(inviteSchoolSchema), inviteSchool);

router.get("/:id/review", validate(tenantIdParamSchema, "params"), getReview);
router.post("/:id/resend-invite", inviteLimiter, validate(tenantIdParamSchema, "params"), resendInvite);
router.post("/:id/approve", validate(tenantIdParamSchema, "params"), validate(approveSchema), approveSchool);
router.post("/:id/reject", validate(tenantIdParamSchema, "params"), validate(rejectSchema), rejectSchool);
router.post("/:id/suspend", validate(tenantIdParamSchema, "params"), validate(suspendSchema), suspendSchool);
router.post("/:id/reactivate", validate(tenantIdParamSchema, "params"), validate(reactivateSchema), reactivateSchool);
router.put("/:id/whatsapp", validate(tenantIdParamSchema, "params"), validate(whatsappAllowSchema), allowWhatsApp);
router.get("/:id/features", validate(tenantIdParamSchema, "params"), getSchoolFeatures);
router.put("/:id/features", validate(tenantIdParamSchema, "params"), validate(featuresSchema), setSchoolFeatures);

export default router;
