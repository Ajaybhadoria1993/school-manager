import type { ClassResult, ExamRooms, ListSheet, RosterRow, SheetCell } from "../../types";
import { formatDay } from "../academicYear";
import { shortDay } from "../calendar";
import { absentInText } from "../exams";
import { countWords } from "../fees";

/** The whole class on one sheet: every child a row, every subject a column, as on the Result page. */
export function classResultSheet(result: ClassResult, exam: string, today: string): ListSheet {
  const twice = (id: string) => result.papers.filter((p) => p.subject.id === id).length > 1;
  const cell = (r: ClassResult["students"][number]["results"][number]): SheetCell => {
    if (!r) return null;
    if (r.absent) return "Ab";
    return [r.grade ?? r.marks, r.gradesIn?.length ? `(${r.gradesIn.join(", ")})` : null, r.absentIn?.length ? `(${absentInText(r.absentIn)})` : null].filter((x) => x !== null && x !== undefined).join(" ");
  };
  const many = result.papers.length > 5;
  return {
    title: `Result of ${result.label}, ${exam}`,
    lines: [`As on ${formatDay(today)} · ${countWords(result.students.length, "student")}`],
    wide: many,
    small: result.papers.length > 9,
    columns: [
      { label: "Roll", align: "center" },
      { label: "Student", bold: true },
      { label: "Admission no.", whole: true },
      ...result.papers.map((p) => ({
        label: twice(p.subject.id) ? `${p.subject.name}, ${shortDay(p.date)}` : p.subject.name,
        sub: p.gradeOnly ? "Grade" : p.maxMarks !== null ? `out of ${p.maxMarks}` : p.held ? undefined : `on ${shortDay(p.date)}`,
        align: "center" as const,
      })),
      { label: "Total", align: "center", whole: true },
      { label: "Percent", align: "center", bold: true },
    ],
    groups: [
      {
        rows: result.students.map((s) => [
          s.rollNumber,
          s.name,
          s.admissionNumber,
          ...s.results.map((r, i) => (s.notTaking?.includes(result.papers[i].id) ? "NT" : cell(r))),
          s.total === null ? null : `${s.total} / ${s.outOf}`,
          s.percent === null ? null : `${s.percent}%`,
        ]),
      },
    ],
    notes: ["Ab: absent. NT: does not take the subject. –: no marks yet."],
  };
}

/** "  Room  101 " and "room 101" are one room (the server's `roomKeyOf`). */
const roomKeyOf = (room: string) => room.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * The seating plan of an exam: first who sits where (for the notice board), then a sheet for each room with its children by name (for its door and
 * its teacher).
 */
export function seatingSheets(rooms: ExamRooms, children: RosterRow[], exam: string): ListSheet[] {
  const dutyOf = new Map((rooms.duties ?? []).map((d) => [roomKeyOf(d.room), d.teachers.map((t) => t.name).join(", ")]));
  const names = [...new Map(rooms.items.map((r) => [roomKeyOf(r.room), r.room]))];
  const left = rooms.left.reduce((n, l) => n + l.withoutRoom + l.withoutRoll, 0);
  const seated = rooms.items.reduce((n, r) => n + r.students, 0);
  const chart: ListSheet = {
    title: `Seating plan, ${exam}`,
    lines: [`${countWords(names.length, "room")} · ${countWords(seated, "student")}`],
    columns: [{ label: "Room", bold: true }, { label: "Class" }, { label: "Roll numbers", align: "center", whole: true }, { label: "Students", align: "center" }, { label: "Teacher on duty" }],
    groups: [{ rows: rooms.items.map((r) => [r.room, r.place, r.fromRoll === r.toRoll ? r.fromRoll : `${r.fromRoll} to ${r.toRoll}`, r.students, dutyOf.get(roomKeyOf(r.room)) || null]) }],
    notes: left > 0 ? [`${countWords(left, "student")} not in a room yet.`] : [],
  };
  const placeOf = new Map(rooms.items.map((r) => [`${r.classId}:${r.sectionId ?? ""}`, r.place]));
  return [
    chart,
    ...names.flatMap(([key, room]): ListSheet[] => {
      const here = children.filter((c) => c.room !== null && roomKeyOf(c.room) === key);
      if (here.length === 0) return [];
      const parts = new Map<string, RosterRow[]>();
      for (const c of here) {
        const place = placeOf.get(`${c.classId}:${c.sectionId ?? ""}`) ?? placeOf.get(`${c.classId}:`) ?? c.className;
        parts.set(place, [...(parts.get(place) ?? []), c]);
      }
      const duty = dutyOf.get(key);
      return [
        {
          title: `${room}, ${exam}`,
          lines: [countWords(here.length, "student"), ...(duty ? [`On duty: ${duty}`] : [])],
          columns: [{ label: "Roll", align: "center" }, { label: "Student", bold: true }, { label: "Admission no.", whole: true }, { label: "Father's name" }],
          groups: [...parts].map(([place, all]) => ({
            title: `${place} · ${countWords(all.length, "student")}`,
            rows: [...all].sort((a, b) => (a.rollNumber ?? 0) - (b.rollNumber ?? 0)).map((c) => [c.rollNumber, c.name, c.admissionNumber, c.fatherName]),
          })),
        },
      ];
    }),
  ];
}
