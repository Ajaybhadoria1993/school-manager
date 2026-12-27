import { useState } from "react";
import { CalendarX2 } from "lucide-react";
import { shortDay } from "../../utils/calendar";
import type { TeacherSheetRow } from "../../types";
import { ABSENT_REASONS, HALF_DAY_REASONS, LEAVE_REASONS, ReasonPicker } from "../classwork/ReasonPicker";
import { AppModal } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { DateBox } from "../ui/DateBox";

export type AskedMark = "absent" | "half_day" | "leave";

/** What the window sends back: the reason, and for a leave its first and last day. */
export interface MarkDetails {
  note?: string;
  date: string;
  toDate?: string;
}

const WORDS: Record<AskedMark, { title: string; options: readonly string[] }> = {
  absent: { title: "Absent", options: ABSENT_REASONS },
  half_day: { title: "Half day", options: HALF_DAY_REASONS },
  leave: { title: "Leave", options: LEAVE_REASONS },
};

/**
 * Asked before an Absent, a Half day or a Leave is put on a teacher's or a staff member's day (2026-12-26, the owner: "jese student per class
 * teacher side s reason puchta h, aur leave per kb s kb tk reason k sath"): the reason (the usual ones, or written; Absent and Half day may be
 * Not informed, a Leave needs one), and for a leave the first and the last day (the working days between are Leave).
 */
export function PersonMarkDialog({ row, mark, date, busy, onSave, onClose }: { row: TeacherSheetRow; mark: AskedMark; date: string; busy: boolean; onSave: (details: MarkDetails) => void; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [from, setFrom] = useState(date);
  const [to, setTo] = useState(date);
  const [tried, setTried] = useState(false);
  const leave = mark === "leave";
  const words = WORDS[mark];
  const noReason = leave && !reason.trim();
  const badRange = leave && (!from || !to || to < from);

  const save = () => {
    setTried(true);
    if (noReason || badRange) return;
    onSave({ note: reason.trim() || undefined, date: leave ? from : date, ...(leave && to !== from ? { toDate: to } : {}) });
  };

  return (
    <AppModal
      title={`${words.title}: ${row.name}`}
      icon={CalendarX2}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={save} disabled={busy}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {leave ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <DateBox id="leave-from" label="From" value={from} onChange={(d) => setFrom(d)} clearable={false} invalid={tried && !from} />
            <DateBox id="leave-to" label="To" value={to} onChange={(d) => setTo(d)} min={from || undefined} clearable={false} invalid={tried && badRange} />
          </div>
        ) : (
          <p className="text-sm text-foreground-muted">{shortDay(date)}</p>
        )}
        <div className="space-y-1.5">
          <p className="text-sm font-semibold text-foreground">Reason</p>
          <ReasonPicker of={row.name} options={words.options} blank={!leave} maxLength={300} value={reason} onChange={setReason} invalid={tried && noReason} />
          {tried && noReason && <p className="text-xs text-danger">Write the reason of the leave</p>}
          {tried && badRange && <p className="text-xs text-danger">The last day cannot be before the first</p>}
        </div>
      </div>
    </AppModal>
  );
}
