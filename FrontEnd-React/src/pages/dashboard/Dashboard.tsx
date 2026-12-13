import { useAuth } from "../../hooks/useAuth";
import { FULL_ACCESS_ROLES, can, canOnSchool } from "../../utils/permissions";
import { ReceptionHome } from "../../components/dashboard/ReceptionHome";
import { SchoolDashboard } from "../../components/dashboard/SchoolDashboard";
import { StaffHome } from "../../components/dashboard/StaffHome";
import { SuperAdminDashboard } from "../../components/dashboard/SuperAdminDashboard";
import { TeacherDashboard } from "../../components/dashboard/TeacherDashboard";

/** One URL, a different home for each kind of user. */
export default function DashboardPage() {
  const { user } = useAuth();
  if (!user) return null;
  if (user.role === "super_admin") return <SuperAdminDashboard />;
  // A teacher's home; a staff member who also teaches, whose role the school gave the dashboard (2026-11-26), the school's (with their classes on it).
  if (user.role === "teacher") return canOnSchool(user, "dashboard.view") ? <SchoolDashboard /> : <TeacherDashboard />;
  // The school admin and the principal: the school's dashboard. Anyone else who works for the school without teaching (Staff > Add staff, the
  // accountant...): the school's dashboard when the school gave them it (Permissions), else their own home with the pages they may open.
  // The receptionist without it (2026-12-07): the front desk's day: who came, the absent children's parents, the calls to make, the fees of today.
  if (!FULL_ACCESS_ROLES.includes(user.role) && !can(user, "dashboard.view")) return user.role === "receptionist" ? <ReceptionHome /> : <StaffHome />;
  return <SchoolDashboard />;
}
