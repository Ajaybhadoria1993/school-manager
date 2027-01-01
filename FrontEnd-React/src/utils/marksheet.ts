import type { MarkBox, MarksheetDesign, MarksheetFormat, MarksheetLetterhead, MarksheetSchool, MarksheetTable } from "../types";

/** The design as it would be saved, and its lines that have no name (the paths and words the server uses). */
export function designOf(d: MarksheetDesign): { design: MarksheetDesign; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  d.studentFields.forEach((f, i) => {
    if (!f.label.trim()) errors[`design.studentFields.${i}.label`] = "Name this field";
  });
  d.summary.forEach((l, i) => {
    if (!l.label.trim()) errors[`design.summary.${i}.label`] = "Name this line";
  });
  const trimmed = (text: string | null) => (text === null ? null : text.trim());
  const design = {
    studentFields: d.studentFields.map((f) => ({ ...f, label: f.label.trim() })),
    summary: d.summary.map((l) => ({ ...l, label: l.label.trim() })),
    tableTitle: trimmed(d.tableTitle),
    totalColumn: trimmed(d.totalColumn),
    totalRow: trimmed(d.totalRow),
    percentageRow: trimmed(d.percentageRow),
    summaryPairs: d.summaryPairs,
  };
  return { design, errors };
}

/** A class's marks inside the school's design. */
export const formatOf = (design: MarksheetDesign, { columns, subjects }: MarksheetTable): MarksheetFormat => ({ ...design, columns, subjects });

/** As it is saved: null shows the school's own, "" (an emptied line) is not printed. */
export const letterheadOf = (head: MarksheetLetterhead, school: MarksheetSchool): MarksheetLetterhead => {
  const line = (key: "name" | "topLine" | "address" | "email" | "phone") => {
    const typed = head[key]?.trim();
    return typed === undefined || typed === (school[key] ?? "") ? null : typed;
  };
  return {
    ...head,
    title: head.title.trim(),
    name: line("name") || null,
    topLine: line("topLine"),
    address: line("address"),
    email: line("email"),
    phone: line("phone"),
    signatures: head.signatures.map((s) => s.trim()).filter(Boolean),
    footerNote: head.footerNote?.trim() || null,
  };
};

export const ZOOM = { min: 0.25, max: 1.5, step: 0.1 };
export const clampZoom = (zoom: number) => Math.min(ZOOM.max, Math.max(ZOOM.min, Math.round(zoom * 100) / 100));

/** How big the paper (794 x 1123) is drawn until the person chooses: all of it in the preview, as wide as the room while it is being changed. */
export function fitZoom(room: { width: number; height: number }, view: "edit" | "preview") {
  if (!room.width || !room.height) return 1;
  const across = room.width / 794;
  // Rounded down, so that what is fitted never needs a scroll bar.
  return clampZoom(Math.floor((view === "edit" ? Math.min(1, across) : Math.min(across, room.height / 1123)) * 100) / 100);
}

export const divisionOf = (percent: number) => (percent >= 60 ? "First" : percent >= 45 ? "Second" : percent >= 33 ? "Third" : "-");

const SHARES = [0.86, 0.78, 0.92, 0.74, 0.88];
const GRADES = ["A+", "A", "B+", "A+", "B"];
const round = (n: number) => Math.round(n * 100) / 100;
const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);
const sameOf = (numbers: number[]) => (numbers.length > 0 && numbers.every((n) => n === numbers[0]) ? numbers[0] : null);
const percentOf = (got: number, outOf: number) => (outOf ? `${round((got / outOf) * 100)}%` : "-");

/**
 * A child that does not exist, for the preview: marks (or a grade) in every box, and the totals worked out the way the real sheet is.
 * Lines with marks come first and are added up; lines with grades only follow the total.
 * `blank` is the same sheet to be filled by hand: what the school fixed stays (out of how much, "-" where an exam has no such line), no marks.
 */
export function sampleSheet(t: MarksheetTable, blank = false) {
  const all = t.subjects.flatMap((s) => s.parts.map((p) => ({ label: [s.name, p.name].filter(Boolean).join(" "), boxes: p.cells })));
  // Lines of grades only follow the total (the server's rule, for a real child).
  const graded = all.filter((l) => l.boxes.includes("grade") && !l.boxes.some((b) => typeof b === "number"));
  const numbered = all.filter((l) => !graded.includes(l));
  const columns = t.columns.map((c, col) => {
    const maxes = numbered.map((l) => l.boxes[col]).filter((b): b is number => typeof b === "number");
    const marks = numbered.map((l, i) => {
      const box = l.boxes[col];
      return typeof box === "number" ? Math.round(box * SHARES[(i + col) % SHARES.length]) : 0;
    });
    // One number under the heading when every line of this exam is out of the same.
    return { ...c, max: sameOf(maxes), got: sum(marks), outOf: sum(maxes), marks };
  });
  const cell = (box: MarkBox, line: number, col: number) => {
    if (box === null || box === undefined) return "-";
    if (box === "grade") return blank ? "" : GRADES[(line + col) % GRADES.length];
    const got = blank ? "" : String(columns[col].marks[line]);
    return columns[col].max === null ? `${got}/${box}` : got;
  };
  const row = (l: (typeof all)[number], line: number) => ({ label: l.label, cells: t.columns.map((_, col) => cell(l.boxes[col], line, col)) });
  // Each line added across its exams, for the grand total column.
  const rowOutOf = numbered.map((l) => sum(l.boxes.filter((b): b is number => typeof b === "number")));
  const rowMax = sameOf(rowOutOf.filter((n) => n > 0));
  const rowTotal = (line: number) => {
    if (!rowOutOf[line]) return "";
    const got = blank ? "" : String(sum(columns.map((c) => c.marks[line])));
    return rowMax === null ? `${got}/${rowOutOf[line]}` : got;
  };
  // Columns that count the same per cent are added together first: "20% of Term I + Mid Term + Term II".
  const counted = columns.filter((c) => c.outOf > 0);
  const groups = [...new Set(counted.map((c) => c.counts))].map((counts) => {
    const same = counted.filter((c) => c.counts === counts);
    const got = sum(same.map((c) => c.got));
    const outOf = sum(same.map((c) => c.outOf));
    return { counts, labels: same.map((c) => c.label), got, outOf, countedGot: round((got * counts) / 100), countedOutOf: round((outOf * counts) / 100) };
  });
  const total = round(sum(groups.map((g) => g.countedGot)));
  const outOf = round(sum(groups.map((g) => g.countedOutOf)));
  const grandGot = sum(columns.map((c) => c.got));
  const grandOutOf = sum(columns.map((c) => c.outOf));
  const gradeLabel = (l: (typeof all)[number]) => (numbered.length > 0 && l.boxes.includes("grade") ? `${l.label} (Grade)` : l.label);
  return {
    lines: numbered.map((l, i) => ({ ...row(l, i), total: rowTotal(i) })),
    graded: graded.map((l, i) => ({ ...row(l, i), label: gradeLabel(l), total: "" })),
    columns,
    rowMax,
    grandGot,
    grandOutOf,
    percentages: columns.map((c) => percentOf(c.got, c.outOf)),
    grandPercentage: percentOf(grandGot, grandOutOf),
    groups,
    total,
    outOf,
    percent: outOf ? round((total / outOf) * 100) : 0,
  };
}
