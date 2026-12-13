import { Router } from "express";
import { requireAuth, requireRole } from "../../../../middleware/auth";
import { requireSchoolPermission } from "../../../../middleware/permission";
import { validate } from "../../../../middleware/validate";
import { yearView } from "../../../../middleware/yearView";
import { DASHBOARD_READERS, OFFICE_KEYS, RECEPTION_KEYS } from "../../constants";
import { receptionDashboard, schoolDashboard, schoolOffice, schoolTrend } from "../../controllers/dashboard.controller";
import { dashboardQuerySchema, receptionQuerySchema, trendQuerySchema } from "../../schemas/dashboard.schemas";

/**
 * `/api/v1/dashboard`: the home pages' numbers, each in one answer. The student numbers follow the year a school admin is looking at
 * (X-Academic-Year); what is about today (attendance, leaves, the calendar) is always today.
 */
const router = Router();

router.use(requireAuth, yearView);

// `?from=&to=`: the days the head picked (none: today), each figure with the same number of days just before it.
router.get("/school", requireSchoolPermission("dashboard.view"), validate(dashboardQuerySchema, "query"), schoolDashboard);
// `?period=week|month`: the children's attendance day by day, for the chart.
router.get("/school/trend", requireSchoolPermission("dashboard.view"), validate(trendQuerySchema, "query"), schoolTrend);
// `?from=&to=`: the money (day book) and the inquiries of those days; each part by its own page's permission.
router.get(
  "/school/office",
  requireSchoolPermission(OFFICE_KEYS.money, OFFICE_KEYS.inquiries),
  validate(dashboardQuerySchema, "query"),
  schoolOffice
);

// `?date=` (today when none): the front desk's day: the children, the teachers and staff, the inquiries and the fees; each part by its own page's permission.
router.get(
  "/reception",
  requireSchoolPermission(RECEPTION_KEYS.students, RECEPTION_KEYS.teachers, RECEPTION_KEYS.staff, RECEPTION_KEYS.inquiries),
  validate(receptionQuerySchema, "query"),
  receptionDashboard
);

export default router;
