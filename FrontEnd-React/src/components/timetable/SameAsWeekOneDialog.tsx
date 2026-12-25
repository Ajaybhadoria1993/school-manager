import { useState } from "react";
import { Undo2 } from "lucide-react";
import { Button } from "@heroui/react";
import { DAY_NAMES } from "../../constants/timetable";
import { AppModal, ModalError } from "../ui/AppModal";

/** A period where Week 1's lesson would put a teacher in two places in this week, and why. */
export interface WeekClash {
  day: number;
  period: number;
  message: string;
}

/**
 * Same as Week 1, when some periods cannot be (2026-12-25, the owner: "baaki sab Week 1 jaisa, clash wala period waise hi"): another class has a
 * timetable of its own in this week, so Week 1's lesson there would put a teacher in two places. The rest becomes Week 1's and these periods keep
 * what this week has; or nothing changes.
 */
export function SameAsWeekOneDialog({
  week,
  clashes,
  onKeep,
  onKeepTeachers,
  onClose,
}: {
  week: number;
  clashes: WeekClash[];
  onKeep: () => Promise<string | null>;
  /** The teachers stay here, the other classes' lessons that have them then are taken out (2026-12-25, the owner: "Esha ko yahan rakho"). */
  onKeepTeachers: () => Promise<string | null>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Who is in the other class then ("Esha Saxena is teaching Class 3 ..."): named on the third button.
  const names = [...new Set(clashes.map((c) => /^(.*?) is teaching /.exec(c.message)?.[1]).filter((n): n is string => !!n))];
  const who = names.length === 1 ? names[0] : "the teachers";

  async function keep(how: () => Promise<string | null>) {
    setBusy(true);
    setError(null);
    const failed = await how();
    setBusy(false);
    if (failed) setError(failed);
    else onClose();
  }

  return (
    <AppModal
      title={`Week ${week} cannot be fully the same as Week 1`}
      icon={Undo2}
      busy={busy}
      // Wide enough for its three buttons in one line (Cancel was cut off, 2026-12-25).
      dialogClassName="sm:max-w-[36rem]!"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onPress={onClose} isDisabled={busy}>
            Cancel
          </Button>
          <Button variant="secondary" isDisabled={busy} onPress={() => void keep(onKeep)}>
            Keep {clashes.length === 1 ? "this period" : "these periods"} as {clashes.length === 1 ? "it is" : "they are"}
          </Button>
          {names.length > 0 && (
            <Button variant="primary" isPending={busy} onPress={() => void keep(onKeepTeachers)}>
              Keep {who} here
            </Button>
          )}
        </>
      }
    >
      <p className="text-sm text-foreground-muted">Everything else becomes like Week 1.</p>
      <ul aria-label="Periods kept as they are" className="space-y-1 text-sm text-foreground">
        {clashes.map((c) => (
          <li key={`${c.day}:${c.period}:${c.message}`}>
            <strong>
              {DAY_NAMES[c.day]}, Period {c.period}:
            </strong>{" "}
            {c.message}
          </li>
        ))}
      </ul>
      {names.length > 0 && (
        <p className="text-xs text-foreground-muted">
          Keep {who} here: Week {week} becomes all like Week 1, and that period of the other class is left empty.
        </p>
      )}
      <ModalError message={error} />
    </AppModal>
  );
}
