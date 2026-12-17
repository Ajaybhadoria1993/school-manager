import { useState } from "react";
import { ArrowRightLeft } from "lucide-react";
import { Button } from "@heroui/react";
import { useCan } from "../../../hooks/useCan";
import { useLeaveFlow } from "../../../hooks/useLeaveFlow";
import { useLeavingFees } from "../../../hooks/useLeavingFees";
import { useGetStructureQuery } from "../../../redux/api/academicsApi";
import { useMoveStudentMutation, useTransferOutStudentMutation } from "../../../redux/api/studentsApi";
import { MAX_ROLL_DIGITS, MAX_ROLL_NUMBER } from "../../../constants/students";
import { cn } from "../../../utils/helpers";
import { todayInIndia } from "../../../utils/students";
import type { StudentDetail } from "../../../types";
import { useSave } from "../../classes/useSave";
import { AppModal, ModalError } from "../../ui/AppModal";
import { Field } from "../../ui/Field";
import { Input } from "../../ui/Input";
import { Select } from "../../ui/Select";
import { useToast } from "../../ui/toast-context";
import { CollectLeavingFee } from "../status/CollectLeavingFee";
import { LeaveWarnings } from "../status/LeaveWarnings";
import { LeavingFees } from "../status/LeavingFees";

type Kind = "place" | "school";

/**
 * "Transfer": a student goes to another class or section of this school, or to another school. Nothing is deleted either way: a move
 * is written into the student's history (where from, where to, who, when, why), and a transfer to another school makes them inactive
 * with the transfer certificate kept. A full section is said and can be gone over only with the person's yes (Transfer anyway). The
 * new school needs only its name; the certificate's number and day and a remark are kept when given. For another school the student's
 * fees are shown first, and while any are due the window warns twice (only the school admin may go on).
 */
export function TransferDialog({ student, onClose }: { student: StudentDetail; onClose: () => void }) {
  const structureRes = useGetStructureQuery();
  const [move] = useMoveStudentMutation();
  const [transferOut] = useTransferOutStudentMutation();
  const { push } = useToast();
  const { busy, error, run } = useSave(onClose);
  const [kind, setKind] = useState<Kind>("place");

  // Another class or section.
  const [classId, setClassId] = useState(student.place?.classId ?? "");
  const [sectionId, setSectionId] = useState(student.place?.sectionId ?? "");
  const [roll, setRoll] = useState("");
  const [reason, setReason] = useState("");
  // Another school.
  const [schoolName, setSchoolName] = useState("");
  const [tcNumber, setTcNumber] = useState("");
  const [tcDate, setTcDate] = useState("");
  const [remarks, setRemarks] = useState("");

  const [problem, setProblem] = useState<{ field: string; message: string } | null>(null);
  const classes = structureRes.data?.data.classes ?? [];
  const klass = classes.find((c) => c.id === classId);

  const [collecting, setCollecting] = useState(false);
  const mayCollect = useCan()("fees.collect");
  const fees = useLeavingFees(kind === "school" ? student.id : null);
  const leave = useLeaveFlow({
    send: async (about) => {
      const res = await transferOut({
        id: student.id,
        schoolName: schoolName.trim(),
        ...(tcNumber.trim() ? { tcNumber: tcNumber.trim() } : {}),
        ...(tcDate ? { tcDate } : {}),
        ...(remarks.trim() ? { remarks: remarks.trim() } : {}),
        ...about,
      }).unwrap();
      push("success", res.message ?? "Transferred to another school");
    },
    onSent: onClose,
  });
  const collect = mayCollect && fees.currentDue > 0 ? () => setCollecting(true) : undefined;

  async function send(allowOverCapacity: boolean) {
    setProblem(null);
    if (kind === "school") {
      if (schoolName.trim().length < 2) return setProblem({ field: "schoolName", message: "Enter the name of the new school" });
      const about = fees.body();
      if (about) leave.start(about, fees.due > 0 ? [{ studentId: student.id, name: student.name, due: fees.due }] : []);
      return;
    }
    if (!klass) return setProblem({ field: "classId", message: "Choose the class" });
    if (klass.sections.length > 0 && !sectionId) return setProblem({ field: "sectionId", message: "Choose the section" });
    const rollNumber = roll.trim() ? Number(roll) : null;
    if (rollNumber !== null && (!Number.isInteger(rollNumber) || rollNumber < 1 || rollNumber > MAX_ROLL_NUMBER)) {
      return setProblem({ field: "roll", message: `The roll number is up to ${MAX_ROLL_DIGITS} digits` });
    }
    if (klass.id === student.place?.classId && (sectionId || null) === (student.place?.sectionId ?? null) && rollNumber === null) {
      return setProblem({ field: "classId", message: "Choose a different class or section" });
    }
    await run(async () => {
      const res = await move({
        id: student.id,
        classId: klass.id,
        ...(sectionId ? { sectionId } : {}),
        ...(rollNumber !== null ? { rollNumber } : {}),
        ...(reason.trim() ? { reason: reason.trim() } : {}),
        ...(allowOverCapacity ? { allowOverCapacity: true } : {}),
      }).unwrap();
      push("success", res.message ?? "Transferred");
    });
  }

  const full = error?.code === "SECTION_FULL" || error?.code === "CLASS_FULL";

  if (collecting) return <CollectLeavingFee studentId={student.id} amount={fees.currentDue} onDone={() => setCollecting(false)} />;
  if (leave.warning) {
    return (
      <LeaveWarnings
        owing={leave.warning.owing}
        confirmLabel="Yes, make inactive"
        busy={leave.busy}
        error={leave.error}
        onBack={leave.back}
        onCollect={
          collect &&
          (() => {
            leave.back();
            collect();
          })
        }
        onConfirm={leave.confirm}
      />
    );
  }
  const sending = busy || leave.busy;

  return (
    <AppModal
      title={`Transfer ${student.name}`}
      icon={ArrowRightLeft}
      busy={sending}
      size={kind === "school" ? "lg" : "md"}
      wide={kind === "school"}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onPress={onClose} isDisabled={sending}>
            Cancel
          </Button>
          {full && (
            <Button variant="secondary" isPending={busy} onPress={() => void send(true)}>
              Transfer anyway
            </Button>
          )}
          <Button variant="primary" isPending={sending} isDisabled={fees.loading} onPress={() => void send(false)}>
            Transfer student
          </Button>
        </>
      }
    >
      <div role="radiogroup" aria-label="Where to" className="grid gap-2 sm:grid-cols-2">
        {([
          { value: "place", label: "Another class or section", hint: "In this school, this year" },
          { value: "school", label: "Another school", hint: "Leaves with a transfer certificate" },
        ] as const).map((o) => (
          <label
            key={o.value}
            className={cn(
              "flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 transition-colors",
              kind === o.value ? "border-primary bg-primary-soft/50 ring-1 ring-primary" : "border-border bg-surface hover:border-primary/50"
            )}
          >
            <input type="radio" name="transfer-kind" aria-label={o.label} value={o.value} checked={kind === o.value} onChange={() => (setKind(o.value), setProblem(null))} aria-describedby={`transfer-${o.value}-hint`} className="mt-1 accent-primary" />
            <span>
              <span className="block text-sm font-bold text-foreground">{o.label}</span>
              <span id={`transfer-${o.value}-hint`} className="block text-xs text-foreground-muted">
                {o.hint}
              </span>
            </span>
          </label>
        ))}
      </div>

      {kind === "place" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="transfer-class" label="Class" error={problem?.field === "classId" ? problem.message : undefined}>
            <Select
              id="transfer-class"
              aria-label="Class"
              value={classId}
              options={classes.map((c) => ({ value: c.id, label: c.name }))}
              placeholder="Pick the class"
              onChange={(id) => {
                setClassId(id);
                const picked = classes.find((c) => c.id === id);
                setSectionId(picked?.sections.length === 1 ? picked.sections[0].id : "");
              }}
            />
          </Field>
          {/* A class with one section is just the class: the section is chosen with it. */}
          {klass && klass.sections.length > 1 && (
            <Field id="transfer-section" label="Section" error={problem?.field === "sectionId" ? problem.message : undefined}>
              <Select
                id="transfer-section"
                aria-label="Section"
                value={sectionId}
                options={klass.sections.map((s) => ({ value: s.id, label: `Section ${s.name}` }))}
                placeholder="Pick the section"
                onChange={setSectionId}
              />
            </Field>
          )}
          <Field id="transfer-roll" label="Roll number" optional hint="A roll number is per section. If you leave it empty, give one later on the student's page." error={problem?.field === "roll" ? problem.message : undefined}>
            <Input id="transfer-roll" inputMode="numeric" maxLength={MAX_ROLL_DIGITS} value={roll} onChange={(e) => setRoll(e.target.value.replace(/\D/g, ""))} />
          </Field>
          <Field id="transfer-reason" label="Reason" optional>
            <Input id="transfer-reason" maxLength={200} placeholder="For example: parents asked for the morning section" value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="transfer-school" label="Name of the new school" error={problem?.field === "schoolName" ? problem.message : undefined} className="sm:col-span-2">
            <Input id="transfer-school" maxLength={150} value={schoolName} onChange={(e) => setSchoolName(e.target.value)} />
          </Field>
          <Field id="transfer-tc-number" label="TC number" optional>
            <Input id="transfer-tc-number" maxLength={40} value={tcNumber} onChange={(e) => setTcNumber(e.target.value)} />
          </Field>
          <Field id="transfer-tc-date" label="TC date" optional>
            <Input id="transfer-tc-date" type="date" max={todayInIndia()} value={tcDate} onChange={(e) => setTcDate(e.target.value)} />
          </Field>
          <Field id="transfer-remarks" label="Remarks" optional className="sm:col-span-2">
            <Input id="transfer-remarks" maxLength={200} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
          </Field>
          <p className="text-xs text-foreground-muted sm:col-span-2">
            {student.name} becomes inactive with these details kept. Nothing is deleted: their record, their class history and their parents stay, and Make active brings them back.
          </p>
          <div className="sm:col-span-2">
            <LeavingFees name={student.name} state={fees} onCollect={collect} />
          </div>
        </div>
      )}

      <ModalError message={kind === "school" ? leave.error : (error?.message ?? null)} />
    </AppModal>
  );
}
