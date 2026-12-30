import { useState } from "react";
import { FilePen, LogOut } from "lucide-react";
import { useNavigate } from "react-router";
import { Button } from "@heroui/react";
import { useCan } from "../../hooks/useCan";
import { useGetTeachersQuery, useReplaceTeacherMutation, useUpdateTeacherMutation } from "../../redux/api/timetableApi";
import type { Teacher } from "../../types";
import { useSave } from "../classes/useSave";
import { useLeaveSides } from "../people/useLeaveSides";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";
import { Field } from "../ui/Field";
import { Select } from "../ui/Select";
import { useToast } from "../ui/toast-context";

const NOBODY = "nobody";

/**
 * "Has left?": the teacher is made inactive after a question (never deleted: old timetables say who taught), and their login closes with it. Their
 * classes never stop it (2026-11-29): the school may give them to another teacher in the same step, or leave them without a teacher for now. Then the
 * experience letter is offered to those who may make letters. A teacher of more than one board or branch (2026-12-29): the others are asked here too,
 * ticked; the letter is offered only when they have left them all.
 */
export function LeaveTeacherModal({ teacher, onClose }: { teacher: Teacher; onClose: () => void }) {
  const can = useCan();
  // Giving classes over changes timetables, so it is offered to those who may change them.
  const mayGive = can("timetable.edit");
  const mayWrite = can("letters.manage");
  const others = (useGetTeachersQuery({ status: "active" }, { skip: !mayGive }).data?.data.items ?? []).filter((t) => t.id !== teacher.id);
  const [update] = useUpdateTeacherMutation();
  const [replace] = useReplaceTeacherMutation();
  const { push } = useToast();
  const navigate = useNavigate();
  const [to, setTo] = useState(NOBODY);
  /** Set once they have left: how many periods of the timetable had to be emptied. */
  const [left, setLeft] = useState<number | null>(null);
  const { busy, error, run, clearError } = useSave(() => {});

  const elsewhere = useLeaveSides("teacher", teacher.id, !!teacher.login || !!teacher.onStaff);
  const { alsoLeave, stayingNames, here } = elsewhere;

  const emptiedWords = (n: number) => `${n} period${n === 1 ? " of the timetable was" : "s of the timetable were"} emptied: the usual teacher is busy then.`;

  async function leave() {
    let emptied = 0;
    if (to === NOBODY) emptied = (await update({ id: teacher.id, isActive: false, alsoLeave }).unwrap()).data.emptiedPeriods ?? 0;
    else await replace({ id: teacher.id, withTeacherId: to, deactivate: true, alsoLeave }).unwrap();
    if (mayWrite && !stayingNames) return setLeft(emptied);
    const said = stayingNames ? `${teacher.name} has left ${here} and still works in ${stayingNames}` : `${teacher.name} is marked as left`;
    push("success", emptied ? `${said}. ${emptiedWords(emptied)}` : said);
    onClose();
  }

  if (left !== null) {
    return (
      <AppModal
        title={`${teacher.name} is marked as left`}
        icon={LogOut}
        onClose={onClose}
        footer={
          <>
            <Button variant="secondary" onPress={onClose}>
              Done
            </Button>
            <Button variant="primary" onPress={() => void navigate(`/letters?experience=${teacher.id}`)}>
              <FilePen className="size-4" aria-hidden />
              Make experience letter
            </Button>
          </>
        }
      >
        {left > 0 && <p className="text-sm text-foreground-muted">{emptiedWords(left)}</p>}
      </AppModal>
    );
  }

  const classes = teacher.load.sections;
  return (
    <AppModal
      title={`${teacher.name} has left?`}
      icon={LogOut}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} disabled={busy} />
          <Button variant="primary" isPending={busy || elsewhere.loading} onPress={() => void run(leave)}>
            Yes, they have left
          </Button>
        </>
      }
    >
      <p className="text-sm text-foreground-muted">
        They leave the lists you pick from{stayingNames ? ` in ${here}, and still sign in for ${stayingNames}` : teacher.login ? " and cannot sign in any more" : ""}. Nothing is deleted: old timetables still say who taught, and you can bring them back.
      </p>
      {elsewhere.picker}
      {classes > 0 && (
        <p className="text-sm font-semibold text-foreground">
          {teacher.name} teaches {classes} class{classes === 1 ? "" : "es"} ({teacher.load.periodsAllotted} periods a week).
        </p>
      )}
      {mayGive && (
        <Field id="leave-handover" label="Give their classes to" optional>
          <Select
            id="leave-handover"
            value={to}
            options={[{ value: NOBODY, label: "Nobody for now" }, ...others.map((t) => ({ value: t.id, label: t.name }))]}
            onChange={(next) => (setTo(next), clearError())}
          />
        </Field>
      )}
      {to === NOBODY && <p className="text-xs text-foreground-muted">Their classes and periods stay without a teacher until you give one.</p>}
      {to !== NOBODY && elsewhere.leavingNames && <p className="text-xs text-foreground-muted">Their classes in {elsewhere.leavingNames} stay without a teacher until you give one there.</p>}
      <ModalError message={error?.message ?? null} />
    </AppModal>
  );
}
