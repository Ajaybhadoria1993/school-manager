import { useState } from "react";
import { Power, RotateCcw } from "lucide-react";
import { LEADER_ROLES } from "../../constants/staffMembers";
import { useAuth } from "../../hooks/useAuth";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { useUpdateStaffMemberMutation } from "../../redux/api/staffApi";
import type { StaffMember } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { canOnSchool } from "../../utils/permissions";
import { ConfirmModal } from "../classes/ConfirmModal";
import { Button } from "../ui/Button";
import { useResultModal } from "../ui/ResultModal";

/**
 * Make inactive / Make active, on a staff member's page and on their change form: the button for the header and the windows it opens. The
 * main admin and whoever was given the box (2026-12-20); the people who run the school are switched off and on by the admin alone. The
 * person stays on the page, which shows the new state.
 */
export function useStaffSwitch(member: StaffMember) {
  const readOnly = useReadOnlyYear();
  const { user } = useAuth();
  const [update] = useUpdateStaffMemberMutation();
  const result = useResultModal();
  const [asking, setAsking] = useState<"off" | "on" | null>(null);
  const maySwitch = user?.role === "school_admin" || (!LEADER_ROLES.includes(member.role) && canOnSchool(user, "staff.status"));
  const inactive = member.status === "inactive";

  async function turn(on: boolean) {
    setAsking(null);
    try {
      await update({ id: member.id, isActive: on }).unwrap();
      const said = on ? (member.login ? "They can sign in again." : "They are on the staff list again.") : member.login ? "Their login is closed: they cannot sign in until they are made active again." : "They stay on the list as inactive.";
      result.done(on ? `${member.name} is active again` : `${member.name} is inactive`, said);
    } catch (err) {
      result.failed(on ? "Not made active" : "Not made inactive", getApiError(err)?.message ?? "Could not save. Please try again.");
    }
  }

  const button =
    readOnly || !maySwitch ? null : inactive ? (
      <Button type="button" variant="outline" aria-label={`Make ${member.name} active`} onClick={() => setAsking("on")}>
        <RotateCcw className="size-4" aria-hidden />
        Make active
      </Button>
    ) : (
      <Button type="button" variant="outline" aria-label={`Make ${member.name} inactive`} onClick={() => setAsking("off")}>
        <Power className="size-4" aria-hidden />
        Make inactive
      </Button>
    );

  const modals = (
    <>
      {asking === "on" && (
        <ConfirmModal title={`Make ${member.name} active?`} confirmLabel="Make active" icon={RotateCcw} tone="primary" tick={`Yes, make ${member.name} active`} onClose={() => setAsking(null)} onConfirm={() => turn(true)}>
          <p>
            {member.login ? "They are on the staff again and can sign in again." : "They are on the staff list again."}
            {member.isTeacher ? " Classes they had before are not given back by themselves." : ""}
          </p>
        </ConfirmModal>
      )}
      {asking === "off" && (
        <ConfirmModal title={`Make ${member.name} inactive?`} confirmLabel="Make inactive" onClose={() => setAsking(null)} onConfirm={() => turn(false)}>
          <p>{member.login ? "Their login is closed at once: they cannot sign in until you make them active again. Nothing they did is lost." : "They stay on the list as inactive. Nothing they did is lost."}</p>
        </ConfirmModal>
      )}
      {result.modal}
    </>
  );

  return { button, modals };
}
