import { SpecialDayService } from "../../timetable/services/specialDay.service";
import { CalendarService } from "./calendar.service";

/**
 * The days of a period that count for nobody: a holiday, or a special day without classes for the class. A day taken first and declared
 * closed afterwards (rain, an election) keeps its marks, but no tally or percentage counts them; taking the holiday off counts them again.
 */
export async function closedDays(tenantId: string, from: string, to: string): Promise<(classId: string, date: string) => boolean> {
  const [holidays, noClasses] = await Promise.all([CalendarService.holidaysBetween(tenantId, from, to), SpecialDayService.noClasses(tenantId, from, to)]);
  return (classId, date) => holidays.some((h) => h.startDate <= date && h.endDate >= date) || !!noClasses(classId, date);
}
