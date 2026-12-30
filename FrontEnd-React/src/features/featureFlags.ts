import { createContext, useContext } from "react";
import type { AuthUser, TenantState } from "../types";

/** A feature of the super admin's switches. The list and its words come from the API (backend features/catalog.ts). */
export type FeatureKey = string;

/** What a switched off feature says when the mouse is on it, and its page. */
export const UPGRADE_WORDS = "Upgrade your plan";
export const FEATURE_OFF_WORDS = "This feature is turned off for your school. Please contact EduCentrex.";

/** The pages of each feature. A feature that is only a control on other pages (uploads, WhatsApp) has none. */
export const FEATURE_PATHS: Record<FeatureKey, string[]> = {
  chat: ["/chat"],
  studentAttendance: ["/attendance/students", "/class-attendance"],
  teacherAttendance: ["/attendance/teachers"],
  staffAttendance: ["/attendance/staff"],
  qrAttendance: ["/attendance/qr"],
  leave: ["/leaves", "/my-leave", "/school/arrangements"],
  studentPickup: ["/student-pickup"],
  transport: ["/transport", "/my-bus"],
  busTracking: ["/transport/tracking"],
  timetable: ["/school/timings", "/school/timetable", "/school/teacher-timetable", "/class-timetable"],
  classwork: ["/class-diary", "/my-syllabus"],
  classTests: ["/class-tests", "/school/class-tests"],
  exams: ["/school/exams", "/school/results", "/school/exam-timetable", "/my-exams", "/my-results"],
  teacherReport: ["/teacher-activity"],
  calendar: ["/calendar"],
  fees: ["/fees"],
  expenses: ["/accounts/expenses"],
  payroll: ["/accounts/payroll", "/my-salary"],
  dayBook: ["/accounts/day-book", "/accounts/overview"],
  events: ["/events"],
  inquiries: ["/inquiries"],
  letters: ["/letters", "/my-letters"],
  documents: ["/documents"],
  requests: ["/requests"],
  promotion: ["/school/promotion"],
  loginActivity: ["/login-activity"],
};

/** What is off for this person: nothing for parents (left as they were) and the platform team. */
export function featuresOffFor(user: AuthUser | null | undefined, tenant: TenantState | null | undefined): FeatureKey[] {
  if (!user || user.role === "parent" || user.role === "super_admin") return [];
  return tenant?.disabledFeatures ?? [];
}

export const pathsOff = (off: FeatureKey[]): string[] => off.flatMap((key) => FEATURE_PATHS[key] ?? []);

export function isPathOff(pathname: string, off: FeatureKey[]): boolean {
  const path = pathname.toLowerCase();
  return pathsOff(off).some((p) => path === p || path.startsWith(p + "/"));
}

/** Filled by the signed-in shell (MainLayout). Outside it, as in a component test, everything is on. */
export const FeaturesOffContext = createContext<FeatureKey[]>([]);

export const useFeaturesOff = () => useContext(FeaturesOffContext);
export const useFeatureOff = (key: FeatureKey) => useFeaturesOff().includes(key);
