import { useState } from "react";
import { CalendarPlus } from "lucide-react";
import { Button as HeroButton } from "@heroui/react";
import { useRecordLeaveMutation } from "../../redux/api/classroomApi";
import { useSave } from "../classes/useSave";
import { AppModal, ModalError } from "../ui/AppModal";
import { DateBox } from "../ui/DateBox";
import { Field } from "../ui/Field";
import { SearchSelect } from "../ui/SearchSelect";
import { LEAVE_REASONS, ReasonPicker } from "./ReasonPicker";

/**
 * The class teacher (or the school) writes down a leave a family told them about: the child, from which day to which, and why. It is approved
 * at once, and those days start as Leave on the attendance sheet.
 */
export function AddLeaveDialog({
  students,
  studentId,
  date,
  onClose,
  onSaved,
}: {
  students: { id: string; name: string; admissionNumber: string }[];
  /** The child already chosen ("" for none). */
  studentId: string;
  /** The day the sheet is open on: the leave starts there. */
  date: string;
  onClose: () => void;
  onSaved: (leave: { studentId: string; fromDate: string; toDate: string }) => void;
}) {
  const [record] = useRecordLeaveMutation();
  const [child, setChild] = useState(studentId);
  const [fromDate, setFromDate] = useState(date);
  const [toDate, setToDate] = useState("");
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const { busy, error, run } = useSave(() => undefined);
  const problems = {
    child: child === "" ? "Choose the student" : undefined,
    fromDate: fromDate === "" ? "Choose the first day" : undefined,
    toDate: toDate !== "" && toDate < fromDate ? "The last day cannot be before the first day" : undefined,
    reason: reason.trim() === "" ? "Write why the child will not come" : undefined,
  };
  const shown = (k: keyof typeof problems) => (tried ? problems[k] : undefined);

  function send() {
    setTried(true);
    if (problems.child || problems.fromDate || problems.toDate || problems.reason) return;
    const leave = { studentId: child, fromDate, toDate: toDate || fromDate };
    void run(async () => {
      await record({ ...leave, reason: reason.trim() }).unwrap();
      onSaved(leave);
    });
  }

  return (
    <AppModal
      title="Add leave"
      icon={CalendarPlus}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <HeroButton variant="secondary" onPress={onClose} isDisabled={busy}>
            Cancel
          </HeroButton>
          <HeroButton variant="primary" isPending={busy} onPress={send}>
            Save leave
          </HeroButton>
        </>
      }
    >
      <Field id="leave-child" label="Student" error={shown("child")}>
        <SearchSelect id="leave-child" value={child} onChange={setChild} placeholder="Search student" options={students.map((s) => ({ value: s.id, label: `${s.name} (${s.admissionNumber})` }))} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="leave-from" label="From" error={shown("fromDate")}>
          <DateBox id="leave-from" label="From" value={fromDate} onChange={setFromDate} invalid={!!shown("fromDate")} />
        </Field>
        <Field id="leave-to" label="To" optional error={shown("toDate")}>
          <DateBox id="leave-to" label="To" value={toDate} onChange={setToDate} min={fromDate || undefined} invalid={!!shown("toDate")} />
        </Field>
      </div>
      <Field id="leave-reason" label="Reason" error={shown("reason")}>
        <ReasonPicker of="the leave" options={LEAVE_REASONS} value={reason} onChange={setReason} maxLength={300} invalid={!!shown("reason")} />
      </Field>
      <ModalError message={error?.message ?? null} />
    </AppModal>
  );
}
