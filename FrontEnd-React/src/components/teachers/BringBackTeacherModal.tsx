import { RotateCcw } from "lucide-react";
import { useUpdateTeacherMutation } from "../../redux/api/timetableApi";
import type { Teacher } from "../../types";
import { ConfirmModal } from "../classes/ConfirmModal";
import { useToast } from "../ui/toast-context";

/** "Bring back": asked first, with a box to tick, so a click by mistake brings nobody back (2026-11-29). Their login opens again with them. */
export function BringBackTeacherModal({ teacher, onClose }: { teacher: Teacher; onClose: () => void }) {
  const [update] = useUpdateTeacherMutation();
  const { push } = useToast();
  return (
    <ConfirmModal
      title={`Bring ${teacher.name} back?`}
      confirmLabel="Bring back"
      icon={RotateCcw}
      tone="primary"
      tick={`Yes, bring ${teacher.name} back`}
      onClose={onClose}
      onConfirm={async () => {
        await update({ id: teacher.id, isActive: true }).unwrap();
        push("success", `${teacher.name} is teaching again`);
      }}
    >
      <p>They are a teacher of the school again{teacher.login ? " and can sign in again" : ""}. Classes they had before are not given back by themselves.</p>
    </ConfirmModal>
  );
}
