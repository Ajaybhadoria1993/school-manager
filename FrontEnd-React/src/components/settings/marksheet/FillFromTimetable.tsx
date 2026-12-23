import { useState } from "react";
import { CalendarCheck } from "lucide-react";
import type { TimetableExam } from "../../../types";
import { AppModal } from "../../ui/AppModal";
import { Button } from "../../ui/Button";
import { Switch } from "../../ui/Switch";

/**
 * Which of this year's exams go on the template. The exams a report card is usually of (half-yearly, annual, quarterly, pre-board) are ticked;
 * unit and monthly tests are the school's to add.
 */
export function FillFromTimetable({ exams, onFill, onClose }: { exams: TimetableExam[]; onFill: (names: string[]) => void; onClose: () => void }) {
  const [chosen, setChosen] = useState(() => new Set(exams.filter((e) => e.full).map((e) => e.name)));
  const toggle = (name: string, on: boolean) =>
    setChosen((all) => {
      const next = new Set(all);
      if (on) next.add(name);
      else next.delete(name);
      return next;
    });

  return (
    <AppModal
      title="Fill from exam timetable"
      icon={CalendarCheck}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={chosen.size === 0} onClick={() => onFill(exams.filter((e) => chosen.has(e.name)).map((e) => e.name))}>
            Fill
          </Button>
        </>
      }
    >
      {exams.length === 0 ? (
        <p className="text-sm text-foreground-muted">No exam timetable for these classes yet. Make one under Exams, then come back.</p>
      ) : (
        <>
          <p className="text-sm text-foreground-muted">Their exams become columns and their subjects become lines. What you have written stays as it is, and nothing is saved until you press Save.</p>
          <ul className="space-y-2">
            {exams.map((e) => (
              <li key={e.name}>
                <Switch checked={chosen.has(e.name)} onChange={(on) => toggle(e.name, on)}>
                  {e.name}
                </Switch>
              </li>
            ))}
          </ul>
        </>
      )}
    </AppModal>
  );
}
