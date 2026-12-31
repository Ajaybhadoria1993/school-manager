import type { AuthUser } from "../types";
import { canOnSchool } from "./permissions";

/** The permission that opens each page the dashboard leads to. */
const NEEDS: Record<string, string> = {
  "/school/students": "students.view",
  "/school/students/new": "students.add",
  "/teachers": "teachers.view",
  "/attendance/students": "attendance.view",
  "/attendance/teachers": "attendance.teachers",
  "/attendance/staff": "attendance.staff",
  "/leaves": "leaves.view",
  "/leaves?tab=teachers": "staffleaves.view",
  "/school-class": "classes.view",
  "/fees/students": "fees.view",
  "/inquiries": "inquiries.view",
  "/accounts/payroll": "payroll.view",
  "/school/promotion": "promotion.manage",
  "/accounts/day-book": "accounts.reports",
  "/accounts/expenses": "expenses.view",
};

/** Whether this person may open the page of a dashboard link (its filters after the ? do not matter, but for a tab that has a permission of its own). */
export const opensForDashboard = (user: AuthUser) => (to: string) => {
  const key = NEEDS[to] ?? NEEDS[to.split("?")[0]];
  return !key || canOnSchool(user, key);
};
