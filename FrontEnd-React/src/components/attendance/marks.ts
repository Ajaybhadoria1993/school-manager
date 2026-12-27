import type { AttendanceStatus } from "../../types";

/** The five marks: a short letter on the button (the full word is for a screen reader and the tooltip) and the solid colour it takes when lit. */
export const MARKS: { value: AttendanceStatus; letter: string; label: string; on: string; dot: string }[] = [
  { value: "present", letter: "P", label: "Present", on: "border-success bg-success text-white", dot: "bg-success" },
  { value: "absent", letter: "A", label: "Absent", on: "border-danger bg-danger text-white", dot: "bg-danger" },
  { value: "late", letter: "L", label: "Late", on: "border-warning bg-warning text-white", dot: "bg-warning" },
  { value: "half_day", letter: "H", label: "Half day", on: "border-half bg-half text-white", dot: "bg-half" },
  { value: "leave", letter: "Lv", label: "Leave", on: "border-info bg-info text-white", dot: "bg-info" },
];

/** The hover of a mark (2026-12-26, the owner: "hover krne per upar likha ho P mane present"): "P = Present". */
export const markTip = (m: { letter: string; label: string }) => `${m.letter} = ${m.label}`;

/** A child who came late came: P is lit beside L (2026-12-18). */
export const isLit = (status: AttendanceStatus | null, mark: AttendanceStatus) => status === mark || (status === "late" && mark === "present");

/** The summary's lines, in the order of the ring. */
export const SUMMARY_LINES: { value: AttendanceStatus; label: string }[] = [
  { value: "present", label: "Present" },
  { value: "absent", label: "Absent" },
  { value: "late", label: "Late" },
  { value: "half_day", label: "Half day" },
  { value: "leave", label: "On leave" },
];

/** "2026-11-15" is a Sunday: a day nobody took then says there is no school. */
export const isSunday = (day: string) => new Date(`${day}T00:00:00.000Z`).getUTCDay() === 0;
