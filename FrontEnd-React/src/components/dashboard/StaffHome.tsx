import { FeatureGate } from "../../features/FeatureGate";
import { UserRound } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { isDriver } from "../../utils/permissions";
import { MyTripPanel } from "../transport/MyTripPanel";
import { ROLE_LABELS } from "../layout/nav-config";
import { Block, Row } from "../teachers/DetailBlocks";
import { MyAttendanceCard } from "./MyAttendanceCard";
import { WelcomeHeader } from "./school/WelcomeHeader";

/**
 * The home of a staff member who works for the school without teaching (a receptionist, the management, a librarian, a role the school
 * wrote): a greeting and who they are signed in as (the title they were given, the username the school made for them, and the email only
 * if the school gave one). What more they can open is what their role is given in the menu (the calendar for now): each module of the
 * school lists the roles that may use it, so a role gets its pages as its modules are built.
 */
export function StaffHome() {
  const { user, tenant } = useAuth();
  if (!user) return null;
  return (
    <div className="space-y-6">
      {isDriver(user) ? (
        <FeatureGate feature="transport" className="block">
          <FeatureGate feature="busTracking" className="block">
            <MyTripPanel firstName={user.name.split(" ")[0]} />
          </FeatureGate>
        </FeatureGate>
      ) : <WelcomeHeader firstName={user.name.split(" ")[0]} schoolName={tenant?.name ?? "your school"} shortcuts={false} />}
      {/* Their own attendance (2026-11-22): they mark themselves present, like a teacher; the school sees it on Attendance > Staff. */}
      <MyAttendanceCard who="staff" />
      <Block icon={UserRound} tone="primary" title="About you">
        <Row label="Name">{user.name}</Row>
        <Row label="Role">{user.roleLabel ?? ROLE_LABELS[user.role]}</Row>
        {user.username && <Row label="Username">{user.username}</Row>}
        {user.email && <Row label="Email">{user.email}</Row>}
        <Row label="School">{tenant?.name ?? ""}</Row>
      </Block>
    </div>
  );
}
