import { useState } from "react";
import { CalendarPlus, Pencil } from "lucide-react";
import { Button } from "@heroui/react";
import { useGetStructureQuery } from "../../redux/api/academicsApi";
import { useCreateExamMutation, useUpdateExamMutation } from "../../redux/api/examsApi";
import { noSchool, useDaysOff } from "../../hooks/useDaysOff";
import type { Exam, ExamScope, ExamType } from "../../types";
import { DAY_PASSED, dayPassed, addDays } from "../../utils/calendar";
import { EXAM_TYPE_CHIPS, defaultExamName, isOfferedName, reportChoices } from "../../utils/exams";
import { todayInIndia } from "../../utils/students";
import { useSave } from "../classes/useSave";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";
import { ChipPicker } from "../ui/ChipPicker";
import { DateBox } from "../ui/DateBox";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { MultiSelect, Select } from "../ui/Select";

const SCOPE_CHIPS: { value: ExamScope; label: string }[] = [
  { value: "school", label: "Whole school" },
  { value: "departments", label: "Departments" },
  { value: "classes", label: "Classes" },
];

const NOT_SET = "none";
const NO_EXAM_DAYS = "The school is off on the struck days (Sunday, holiday): no exam then.";

/**
 * Schedule (or change) an exam or a test: what it is (one click), its name (the usual one is offered for the kind), the first day and the
 * last (both asked for, 2026-12-09: the time table is made inside them; a one-day exam picks "Same day"), whom it is for (2026-11-26: the whole school, some departments or some classes; the school's classes and departments
 * are read only for those two), how long before a paper to come (2026-12-03), a note. How much it counts in the final result (`Exam.counts`) is not asked for now (2027-01-01, the owner: not clear yet): every exam counts in full. The time of each paper, which is the school's time for its classes that day, is set in the Exam Time
 * Table, not here. Save closes it and tells the page (`onSaved`).
 */
export function ExamDialog({ exam, onClose, onSaved }: { exam: Exam | null; onClose: () => void; onSaved: (exam: Exam, created: boolean) => void }) {
  const [create] = useCreateExamMutation();
  const [update] = useUpdateExamMutation();
  const [type, setType] = useState<ExamType | "">(exam?.type ?? "");
  const [name, setName] = useState(exam?.name ?? "");
  const [startDate, setStartDate] = useState(exam?.startDate ?? "");
  const [endDate, setEndDate] = useState(exam?.endDate ?? "");
  const [scope, setScope] = useState<ExamScope>(exam?.scope ?? "school");
  const [departmentIds, setDepartmentIds] = useState<string[]>(exam?.scope === "departments" ? (exam.audience?.departments.map((d) => d.id) ?? []) : []);
  const [classIds, setClassIds] = useState<string[]>(exam?.scope === "classes" ? (exam.audience?.classes.map((c) => c.id) ?? []) : []);
  const [note, setNote] = useState(exam?.note ?? "");
  const [reportBefore, setReportBefore] = useState(exam?.reportBefore ? String(exam.reportBefore) : NOT_SET);
  const [tried, setTried] = useState(false);
  const { busy, error, run } = useSave(() => undefined);
  const structure = useGetStructureQuery(undefined, { skip: scope === "school" });
  const today = todayInIndia();
  const off = useDaysOff();
  // A day the exam already starts or ends on may stay; a day the whole school has off is not offered for a new one.
  const offStart = (d: string) => (d === exam?.startDate ? undefined : off(d));
  const offEnd = (d: string) => (d === exam?.endDate ? undefined : off(d));
  // Class tests are the teacher's (2026-12-13): the kind is offered only for an exam that already is one.
  const kinds = EXAM_TYPE_CHIPS.filter((c) => c.value !== "class_test" || exam?.type === "class_test");

  const problems = {
    type: type === "" ? "Choose what it is" : undefined,
    name: name.trim() === "" ? "Enter the exam name" : /[<>]/.test(name) ? "The name cannot contain < or >" : undefined,
    startDate: startDate === "" ? "Choose the first day" : dayPassed(startDate, today, exam?.startDate) ? DAY_PASSED : offStart(startDate) ? noSchool(offStart(startDate)!) : undefined,
    endDate:
      endDate === "" ? "Choose the last day" : startDate !== "" && endDate < startDate ? "The last day cannot be before the first day" : dayPassed(endDate, today, exam?.endDate) ? DAY_PASSED : offEnd(endDate) ? noSchool(offEnd(endDate)!) : undefined,
    departmentIds: scope === "departments" && departmentIds.length === 0 ? "Choose the departments" : undefined,
    classIds: scope === "classes" && classIds.length === 0 ? "Choose the classes" : undefined,
  };
  // A day without school says why at once (2026-12-31, the owner); the rest waits for Save.
  const dayShut = { startDate: startDate && offStart(startDate), endDate: endDate && offEnd(endDate) } as Partial<Record<keyof typeof problems, string>>;
  const shown = (key: keyof typeof problems) => (tried || dayShut[key] ? problems[key] : undefined) ?? serverSays(key);
  const serverSays = (path: string) => (Array.isArray(error?.details) ? (error.details as { path?: string; message?: string }[]).find((d) => d?.path === path)?.message : undefined);

  function choose(next: ExamType) {
    // The usual name of the kind is offered; one the school typed is left alone.
    if (isOfferedName(name)) setName(defaultExamName(next));
    setType(next);
  }

  function save() {
    setTried(true);
    if (Object.values(problems).some(Boolean) || type === "") return;
    const input = {
      name: name.trim(),
      type,
      startDate,
      endDate,
      scope,
      departmentIds: scope === "departments" ? departmentIds : [],
      classIds: scope === "classes" ? classIds : [],
      // The time is each paper's now (2026-11-26): an older exam's own school hours are let go.
      schoolStart: null,
      schoolEnd: null,
      note: note.trim() || null,
      reportBefore: reportBefore === NOT_SET ? null : Number(reportBefore),
    };
    void run(async () => {
      if (exam) onSaved((await update({ id: exam.id, ...input }).unwrap()).data, false);
      else onSaved((await create(input).unwrap()).data, true);
    });
  }

  const departments = structure.data?.data.departments ?? [];
  const classes = structure.data?.data.classes ?? [];

  return (
    <AppModal
      title={exam ? `Change ${exam.name}` : "Schedule exam"}
      icon={exam ? Pencil : CalendarPlus}
      size="lg"
      wide
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} disabled={busy} />
          <Button variant="primary" isPending={busy} onPress={save}>
            Save
          </Button>
        </>
      }
    >
      {/* The name first, and the usual kinds as small chips right under it: one click fills the usual name (2026-12-09, the user). */}
      <div className="space-y-2">
        <Field id="exam-name" label="Name" error={shown("name")}>
          <Input id="exam-name" value={name} maxLength={80} placeholder="Half-Yearly Exam, Unit Test 1..." aria-invalid={shown("name") ? true : undefined} onChange={(e) => setName(e.target.value)} />
        </Field>
        <ChipPicker small label="Kind of exam" value={type} options={kinds} onChange={(v) => choose(v as ExamType)} />
        {shown("type") && (
          <p role="alert" className="text-xs font-medium text-danger">
            {shown("type")}
          </p>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="exam-start" label="Start date" error={shown("startDate")}>
          <DateBox
            id="exam-start"
            label="Start date"
            value={startDate}
            onChange={setStartDate}
            unavailable={(d) => dayPassed(d, today, exam?.startDate) || !!offStart(d)}
            note={NO_EXAM_DAYS}
            invalid={!!shown("startDate")}
            shortcuts={[
              { label: "Today", value: today },
              { label: "Tomorrow", value: addDays(today, 1) },
            ].filter((s) => !offStart(s.value))}
          />
        </Field>
        <Field id="exam-end" label="End date" error={shown("endDate")}>
          <DateBox id="exam-end" label="End date" value={endDate} onChange={setEndDate} min={startDate || undefined} unavailable={(d) => dayPassed(d, today, exam?.endDate) || !!offEnd(d)} note={NO_EXAM_DAYS} invalid={!!shown("endDate")} shortcuts={startDate ? [{ label: "Same day", value: startDate }] : undefined} />
        </Field>
      </div>
      <Field id="exam-report" label="Come before the exam" optional>
        <Select id="exam-report" value={reportBefore} onChange={setReportBefore} options={[{ value: NOT_SET, label: "Not set" }, ...reportChoices(exam?.reportBefore)]} />
      </Field>
      <Field id="exam-scope" label="For">
        <ChipPicker label="For" value={scope} options={SCOPE_CHIPS} onChange={(v) => setScope(v as ExamScope)} />
      </Field>
      {scope === "departments" && (
        <Field id="exam-departments" label="Departments" error={shown("departmentIds")}>
          <MultiSelect
            id="exam-departments"
            placeholder="Select departments"
            value={departmentIds}
            onChange={setDepartmentIds}
            invalid={!!shown("departmentIds")}
            options={departments.map((d) => ({ value: d.id, label: d.name }))}
          />
        </Field>
      )}
      {scope === "classes" && (
        <Field id="exam-classes" label="Classes" error={shown("classIds")}>
          <MultiSelect id="exam-classes" placeholder="Select classes" value={classIds} onChange={setClassIds} invalid={!!shown("classIds")} options={classes.map((c) => ({ value: c.id, label: c.name }))} />
        </Field>
      )}
      <Field id="exam-note" label="Note" optional>
        <Input id="exam-note" value={note} maxLength={300} placeholder="Bring your own geometry box..." onChange={(e) => setNote(e.target.value)} />
      </Field>
      <ModalError message={error && !["startDate", "endDate", "departmentIds", "classIds"].some((p) => serverSays(p)) ? error.message : null} />
    </AppModal>
  );
}
