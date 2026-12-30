import type { StaffMember } from "../../types";
import { ConfirmModal } from "../classes/ConfirmModal";
import { useLeaveSides } from "../people/useLeaveSides";

/** "Make inactive?", with the other boards / branches they work on, ticked (2026-12-29): one left unticked keeps them, and their login, there. */
export function MakeInactiveModal({ member, onClose, onConfirm }: { member: StaffMember; onClose: () => void; onConfirm: (sides: { alsoLeave?: string[]; stayingNames: string }) => Promise<unknown> }) {
  const { picker, loading, alsoLeave, stayingNames, here } = useLeaveSides("staff", member.id, !!member.login);
  return (
    <ConfirmModal title={`Make ${member.name} inactive?`} confirmLabel="Make inactive" waiting={loading} onClose={onClose} onConfirm={() => onConfirm({ alsoLeave, stayingNames })}>
      <p>
        {stayingNames
          ? `They become inactive in ${here}, and still sign in for ${stayingNames}. Nothing they did is lost.`
          : member.login
            ? "Their login is closed at once: they cannot sign in until you make them active again. Nothing they did is lost."
            : "They stay on the list as inactive. Nothing they did is lost."}
      </p>
      {picker}
    </ConfirmModal>
  );
}
