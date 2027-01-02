import type { ListSheet, SheetColumn, SheetDay, StudentRange, TeacherSheetRow } from "../../types";
import { cameToSchool, dayCount, dayLook, lateText, markedAbsent, percentText, showsEveryDay, weekdayLetter } from "../attendance";
import { longDay, monthBounds, monthTitle } from "../calendar";
import { clock12 } from "../clock";
import { formatDay } from "../academicYear";

/** "December 2026" for a whole month (or this month up to today), else "1 Dec 2026 to 7 Dec 2026", or the one day. */
export function rangeTitle(from: string, to: string, asked = to): string {
  if (from === to && asked === to) return longDay(from);
  const month = from.slice(0, 7);
  const whole = monthBounds(month);
  if (from === whole.from && asked === whole.to) return to === whole.to ? monthTitle(month) : `${monthTitle(month)}, up to ${formatDay(to)}`;
  return `${formatDay(from)} to ${formatDay(to)}`;
}

const dayColumn = (d: { date: string; weekday: number }, shade: boolean): SheetColumn => ({ label: weekdayLetter(d.weekday), sub: String(Number(d.date.slice(8))), align: "center", shade });
const count = (label: string, bold = false): SheetColumn => ({ label, align: "center", bold });

/** The register of a class: a column for each day up to a month, then how many days each child came. `asked` is the last day asked for. */
export function studentRegisterSheet(data: StudentRange, asked: string): ListSheet {
  const grid = showsEveryDay(dayCount(data.from, data.to));
  const days = grid ? data.days : [];
  return {
    title: `Attendance register, ${data.label}`,
    lines: [rangeTitle(data.from, data.to, asked)],
    wide: grid && days.length > 7,
    small: days.length > 7,
    columns: [count("Roll"), { label: "Student", bold: true }, ...(days.length > 7 ? [] : [{ label: "Admission no.", whole: true }]), ...days.map((d) => dayColumn(d, d.holiday !== null || d.weekday === 7)), count("Present"), count("Absent"), count("%", true)],
    groups: [
      {
        rows: data.students.map((s, i) => {
          const markOf = new Map(s.records.map((r) => [r.date, r.status]));
          const any = s.tally.days > 0;
          return [
            s.rollNumber ?? i + 1,
            s.name,
            ...(days.length > 7 ? [] : [s.admissionNumber]),
            ...days.map((d) => {
              const status = markOf.get(d.date);
              return !status ? "" : status === "late" ? "P·L" : status === "half_day" ? "H" : cameToSchool(status) ? "P" : "A";
            }),
            any ? s.tally.present + s.tally.late + s.tally.half_day : null,
            any ? s.tally.absent + s.tally.leave : null,
            percentText(s.tally.percent),
          ];
        }),
      },
    ],
    notes: grid ? ["P: present, P·L: came late, H: half day, A: absent or on leave. Grey: Sunday or holiday. Empty: attendance not taken."] : [],
  };
}

/** The teachers' or the staff's sheet: for one day when each came and left; for more days a column for each day up to a month, and the counts. */
export function peopleSheet({ title, person, about, rows, days, from, to, asked }: { title: string; person: string; about: string[]; rows: TeacherSheetRow[]; days: SheetDay[]; from: string; to: string; asked: string }): ListSheet {
  const post = (t: TeacherSheetRow) => [t.designation ?? t.department?.label, t.employeeCode].filter(Boolean).join(", ") || null;
  const lines = [rangeTitle(from, to, asked), ...about];
  if (days.length === 1) {
    return {
      title,
      lines,
      columns: [{ label: person, bold: true }, { label: "Post" }, { label: "Status" }, { label: "Came at", whole: true }, { label: "Left at", whole: true }, { label: "Time" }, { label: "Reason" }],
      groups: [
        {
          rows: rows.map((t) => {
            const r = t.records[0];
            return [t.name, post(t), dayLook(r).label, r.checkedInTime ? clock12(r.checkedInTime) : null, r.checkedOutTime ? clock12(r.checkedOutTime) : null, lateText(r.lateByMinutes) || null, r.note?.trim() || r.leftReason?.trim() || ""];
          }),
        },
      ],
    };
  }
  const grid = showsEveryDay(dayCount(from, to)) ? days : [];
  return {
    title,
    lines,
    wide: grid.length > 7,
    small: grid.length > 7,
    columns: [
      { label: person, bold: true },
      ...(grid.length > 7 ? [] : [{ label: "Post" }]),
      ...grid.map((d) => dayColumn(d, d.holiday !== null || !d.working)),
      count("Present"),
      count("Late"),
      count("Half day"),
      count("Absent"),
      count("Not marked"),
      count("%", true),
    ],
    groups: [
      {
        rows: rows.map((t) => {
          const lookOf = new Map(t.records.map((r) => [r.date, r]));
          return [
            t.name,
            ...(grid.length > 7 ? [] : [post(t)]),
            ...grid.map((d) => {
              const r = lookOf.get(d.date);
              // A holiday or an off day is grey already; a day to come has nothing to say.
              return !r || ["off", "holiday", "upcoming", "pending"].includes(r.status) ? "" : dayLook(r).letter;
            }),
            t.tally.present,
            t.tally.late,
            t.tally.half_day,
            markedAbsent(t.tally),
            t.tally.not_marked ?? 0,
            percentText(t.tally.percent),
          ];
        }),
      },
    ],
    notes: grid.length > 0 ? ["P: present, P·L: came late, H: half day, A: absent, Lv: leave, NM: not marked. Grey: holiday or school is off."] : [],
  };
}
