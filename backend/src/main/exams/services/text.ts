const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-09-15" -> "15 Sep". */
export const shortDay = (day: string) => `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;

/** "2026-04-01" -> "1 Apr 2026". */
export const dayWithYear = (day: string) => `${shortDay(day)} ${day.slice(0, 4)}`;

export { clock12 } from "../../timetable/time";
