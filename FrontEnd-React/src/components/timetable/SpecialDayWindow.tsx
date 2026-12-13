import { CalendarClock } from "lucide-react";
import { useGetStructureQuery } from "../../redux/api/academicsApi";
import { useGetSchedulesQuery } from "../../redux/api/timetableApi";
import { getApiError } from "../../utils/apiErrors";
import { readWeek } from "../../utils/schoolWeek";
import type { SpecialDay } from "../../types";
import { AppModal, ModalError } from "../ui/AppModal";
import { SpecialDayDialog } from "./SpecialDays";

/**
 * The Special day window away from School timings (the calendar): it reads the school's usual day and its classes only now, when the window is
 * wanted, and then opens the same window.
 */
export function SpecialDayWindow({ day, initialDate, onClose }: { day: SpecialDay | null; initialDate?: string; onClose: () => void }) {
  const schedules = useGetSchedulesQuery();
  const structure = useGetStructureQuery();
  const rows = schedules.data?.data.items;
  const classes = structure.data?.data.classes;

  if (rows && classes) return <SpecialDayDialog day={day} initialDate={initialDate} usual={readWeek(rows).plan.usual} classes={classes} onClose={onClose} />;

  const failure = schedules.error ?? structure.error;
  if (!failure) return null;
  return (
    <AppModal title="Special day" icon={CalendarClock} size="sm" onClose={onClose}>
      <ModalError message={getApiError(failure)?.message ?? "Could not load the school's timing."} />
    </AppModal>
  );
}
