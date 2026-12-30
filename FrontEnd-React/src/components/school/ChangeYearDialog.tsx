import { useState } from "react";
import { CalendarRange } from "lucide-react";
import { Button } from "@heroui/react";
import { useGuardedSave } from "../../hooks/useGuardedSave";
import { useChangeAcademicYearMutation } from "../../redux/api/academicsApi";
import type { AcademicYear } from "../../types";
import { checkAcademicYear, formatDay, nextYearAfter } from "../../utils/academicYear";
import { todayInIndia } from "../../utils/students";
import { useSave } from "../classes/useSave";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";
import { DateBox } from "../ui/DateBox";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { useToast } from "../ui/toast-context";

/**
 * A year's name and its last day, when one was typed wrong or the session is made longer. The next year starts by itself the day after the
 * running one ends (`next`: its name), so the day is said with what follows from it. Of a year that is over only the name is changed.
 */
export function ChangeYearDialog({ year, next, onClose }: { year: AcademicYear; next?: string; onClose: () => void }) {
  const [change] = useChangeAcademicYearMutation();
  const { push } = useToast();
  const { busy, error, run } = useSave(onClose);
  const [name, setName] = useState(year.name);
  const [endDate, setEndDate] = useState(year.endDate);
  const over = year.status === "closed";
  const running = year.status === "active";
  const today = todayInIndia();
  const checked = checkAcademicYear(name, year.startDate, endDate);
  const dayProblem = over ? undefined : (checked.endDate ?? (running && endDate !== year.endDate && endDate < today ? "The last day cannot be before today." : undefined));
  const { guard, message } = useGuardedSave(checked.name ?? dayProblem, "change-year-problem");

  function save() {
    const body = { ...(name.trim() !== year.name ? { name: name.trim() } : {}), ...(!over && endDate !== year.endDate ? { endDate } : {}) };
    if (Object.keys(body).length === 0) return onClose();
    void run(async () => {
      const res = await change({ id: year.id, ...body }).unwrap();
      push("success", res.message ?? "Saved");
    });
  }

  return (
    <AppModal
      title={`Change ${year.name}`}
      icon={CalendarRange}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} disabled={busy} />
          <Button variant="primary" isPending={busy} onPress={guard(save)}>
            Save
          </Button>
        </>
      }
    >
      <Field id="year-name" label="Name">
        <Input id="year-name" value={name} maxLength={20} autoComplete="off" aria-invalid={!!checked.name} onChange={(e) => setName(e.target.value)} />
      </Field>
      {over ? (
        <p className="text-sm text-foreground-muted">This year is over, so you can only change its name.</p>
      ) : (
        <Field
          id="year-end"
          label="Last day"
          hint={dayProblem ? undefined : running ? `${next ?? "The next year"} will start automatically the next day, ${formatDay(nextYearAfter({ startDate: year.startDate, endDate }).startDate)}.` : `This year starts on ${formatDay(year.startDate)}.`}
        >
          <DateBox id="year-end" label="last day" value={endDate} min={running ? today : year.startDate} clearable={false} invalid={!!dayProblem} onChange={setEndDate} />
        </Field>
      )}
      {message}
      <ModalError message={error?.message ?? null} />
    </AppModal>
  );
}
