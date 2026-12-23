import { describe, expect, it } from "vitest";
import { MARKSHEET_BLANK, MARKSHEET_DEFAULT } from "../../constants/marksheet";
import type { TimetableExam } from "../../types";
import { draftOf, templateOf, type TemplateDraft } from "../marksheet";
import { examsToFill, fillFromTimetable } from "../marksheetFill";

const paper = (subject: string, maxMarks: number | null, classId = "c5") => ({ classId, subject, maxMarks });
const exam = (name: string, papers: TimetableExam["papers"], full = true): TimetableExam => ({ name, full, papers });
const empty = (): TemplateDraft => ({ ...draftOf(MARKSHEET_BLANK), columns: [], subjects: [] });
const fill = (draft: TemplateDraft, timetable: TimetableExam[], chosen = timetable.map((e) => e.name), classes = ["c5"]) => fillFromTimetable(draft, timetable, chosen, classes);
const boxes = (d: TemplateDraft) => d.subjects.map((s) => [s.name, ...s.parts.map((p) => p.cells.join("|"))]);

const HALF = exam("Half Yearly", [paper("Computer", 50), paper("GK", 25)]);
const split = (subject: string, parts: { name: string; max: number | null }[], classId = "c5") => ({ classId, subject, maxMarks: parts.reduce((a, p) => a + (p.max ?? 0), 0) || null, parts });
const PARTS = [
  { name: "Written", max: 40 },
  { name: "Oral", max: 10 },
  { name: "Rhymes", max: null },
];

describe("filling a template from the exam timetable", () => {
  it("makes a column of each exam and a line of each subject, out of the paper's marks", () => {
    const { draft, columns, subjects } = fill(empty(), [HALF, exam("Annual", [paper("Computer", 100)])]);
    expect(draft.columns.map((c) => [c.label, c.counts, c.exam])).toEqual([
      ["Half Yearly", "100", undefined],
      ["Annual", "100", undefined],
    ]);
    expect(boxes(draft)).toEqual([
      ["Computer", "50|100"],
      ["GK", "25|"],
    ]);
    expect([columns, subjects]).toEqual([["Half Yearly", "Annual"], ["Computer", "GK"]]);
    expect(templateOf({ ...draft, name: "x" }).errors).toEqual({});
  });

  it("run again, it adds nothing", () => {
    const once = fill(empty(), [HALF]).draft;
    const again = fill(once, [HALF]);
    expect(again.draft).toEqual(once);
    expect([again.columns, again.subjects]).toEqual([[], []]);
  });

  it("changes nothing the school wrote and takes nothing away", () => {
    const before = draftOf(MARKSHEET_DEFAULT);
    const copy = structuredClone(before);
    const { draft } = fill(before, [exam("TERM - I", [paper("english", 150), paper("Computer", 40)])]);
    expect(before).toEqual(copy);
    expect(draft.columns).toEqual(before.columns);
    expect(draft.subjects.slice(0, before.subjects.length)).toEqual(before.subjects);
    expect(boxes(draft).at(-1)).toEqual(["Computer", "40|||"]);
  });

  it("takes the column that names the exam, whatever its heading says", () => {
    const start = { ...empty(), columns: [{ label: "TERM - I", counts: "20", exam: "half  yearly" }] };
    const { draft, columns } = fill(start, [HALF]);
    expect(columns).toEqual([]);
    expect(boxes(draft)).toEqual([
      ["Computer", "50"],
      ["GK", "25"],
    ]);
  });

  it("a heading kept by a column of another exam gets a number, and the new column names its exam", () => {
    const start = { ...empty(), columns: [{ label: "Half Yearly", counts: "100", exam: "Old Exam" }] };
    const { draft } = fill(start, [HALF]);
    expect(draft.columns[1]).toEqual({ label: "Half Yearly 2", counts: "100", exam: "Half Yearly" });
    expect(templateOf({ ...draft, name: "x" }).errors).toEqual({});
  });

  it("shortens a long exam name for the heading and keeps the whole name on the column", () => {
    const name = "Half Yearly Examination of the Session 2026-2027";
    const { draft } = fill(empty(), [exam(name, [paper("GK", 25)])]);
    expect(draft.columns[0]).toEqual({ label: name.slice(0, 30).trim(), counts: "100", exam: name });
    expect(fill(draft, [exam(name, [paper("GK", 25)])]).columns).toEqual([]);
  });

  it("splits a new exam over a subject's lines as another exam splits the same total", () => {
    const start = { ...empty(), columns: [{ label: "A", counts: "100" }], subjects: [{ name: "English", parts: [{ name: "Written", cells: ["80"] }, { name: "Oral", cells: ["20"] }] }] };
    const { draft } = fill(start, [exam("B", [paper("English", 100)])]);
    expect(boxes(draft)).toEqual([["English", "80|80", "20|20"]]);
  });

  it("with no split to copy, writes the marks on the first line and says so", () => {
    const start = { ...empty(), columns: [{ label: "A", counts: "100" }], subjects: [{ name: "English", parts: [{ name: "Written", cells: ["80"] }, { name: "Oral", cells: ["20"] }] }] };
    const { draft, notes } = fill(start, [exam("B", [paper("English", 70)])]);
    expect(boxes(draft)).toEqual([["English", "80|70", "20|"]]);
    expect(notes.join(" ")).toContain("first line");
  });

  it("keeps a subject of grades a subject of grades", () => {
    const start = { ...empty(), columns: [{ label: "A", counts: "100" }], subjects: [{ name: "Drawing", parts: [{ name: "", cells: ["G"] }] }] };
    expect(boxes(fill(start, [exam("B", [paper("Drawing", 50)])]).draft)).toEqual([["Drawing", "G|G"]]);
  });

  it("says when a box of the template and the paper disagree, and leaves the box", () => {
    const start = { ...empty(), columns: [{ label: "Half Yearly", counts: "100" }], subjects: [{ name: "Computer", parts: [{ name: "", cells: ["80"] }] }] };
    const { draft, notes } = fill(start, [HALF]);
    expect(draft.subjects[0].parts[0].cells).toEqual(["80"]);
    expect(notes.join(" ")).toContain("out of 50, the template says 80");
  });

  it("classes with different marks: the highest, and a note; no marks said: 100, and a note", () => {
    const both = exam("T", [paper("GK", 25, "c5"), paper("GK", 40, "c6"), paper("Art", null)]);
    const { draft, notes } = fill(empty(), [both], ["T"], ["c5", "c6"]);
    expect(boxes(draft)).toEqual([
      ["GK", "40"],
      ["Art", "100"],
    ]);
    expect(notes.join(" ")).toContain("different marks");
    expect(notes.join(" ")).toContain("does not say");
  });

  it("looks only at the papers of the template's classes, and only at the exams chosen", () => {
    const timetable = [exam("A", [paper("GK", 25, "c6")]), exam("B", [paper("Art", 30)]), exam("C", [paper("Music", 30)])];
    expect(examsToFill(timetable, ["c5"]).map((e) => e.name)).toEqual(["B", "C"]);
    const { draft } = fill(empty(), timetable, ["A", "B"]);
    expect(draft.columns.map((c) => c.label)).toEqual(["B"]);
    expect(boxes(draft)).toEqual([["Art", "30"]]);
  });

  it("stops at the most a sheet holds, and says what did not fit", () => {
    const timetable = Array.from({ length: 15 }, (_, i) => exam(`Exam ${i}`, Array.from({ length: 45 }, (_, k) => paper(`S${k}`, 10))));
    const { draft, notes } = fill(empty(), timetable);
    expect(draft.columns).toHaveLength(12);
    expect(draft.subjects).toHaveLength(40);
    expect(notes.join(" ")).toContain("No room for Exam 12");
    expect(notes.join(" ")).toContain("No room for S40");
    expect(templateOf({ ...draft, name: "x" }).errors).toEqual({});
  });

  /** Whatever is thrown at it: every line has a box per column, nothing written is changed, running again adds nothing, and it can be saved. */
  it("holds its rules on a thousand made-up templates and timetables", () => {
    let seed = 7;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const pick = <T>(list: T[]) => list[next(list.length)];
    const SUBJECTS = ["English", "english ", "Hindi", "Math", "GK", "Art", "Computer"];
    const EXAMS = ["Half Yearly", "Annual", "Unit Test 1", "TERM - I", "A very long examination name of the whole year"];
    for (let round = 0; round < 1000; round += 1) {
      const columns = Array.from({ length: next(4) }, (_, i) => ({ label: `${pick(EXAMS).slice(0, 25)} ${i}`, counts: "100", ...(next(2) ? { exam: EXAMS[(round + i) % EXAMS.length] } : {}) }));
      const names = [...new Set(Array.from({ length: next(4) }, () => pick(SUBJECTS).trim()))].filter((n, i, all) => all.findIndex((x) => x.toLowerCase() === n.toLowerCase()) === i);
      const subjects = names.map((name) => {
        const parts = next(3) === 0 ? ["Written", "Oral"] : [""];
        return { name, parts: parts.map((p) => ({ name: p, cells: columns.map(() => pick(["", "G", "10", "50", "80"])) })) };
      });
      const start = { ...empty(), name: "x", columns, subjects };
      const timetable = EXAMS.slice(0, 1 + next(5)).map((name) => exam(name, Array.from({ length: next(6) }, () => paper(pick(SUBJECTS), pick([null, 10, 50, 100]), pick(["c5", "c6"])))));
      const copy = structuredClone(start);
      const { draft } = fill(start, timetable);
      const seen = JSON.stringify({ round, start: copy, timetable });

      expect(start, seen).toEqual(copy);
      start.subjects.forEach((s, i) => s.parts.forEach((p, j) => p.cells.forEach((c, k) => c !== "" && expect(draft.subjects[i].parts[j].cells[k], seen).toBe(c))));
      draft.subjects.forEach((s) => s.parts.forEach((p) => expect(p.cells, seen).toHaveLength(draft.columns.length)));
      const lower = draft.subjects.map((s) => s.name.trim().toLowerCase());
      expect(new Set(lower).size, seen).toBe(lower.length);
      const taken = draft.columns.map((c) => (c.exam || c.label).toLowerCase());
      // Columns the school itself set twice on one exam stay as they are; none is added.
      expect(new Set(taken).size, seen).toBeGreaterThanOrEqual(new Set(columns.map((c) => (c.exam || c.label).toLowerCase())).size + draft.columns.length - columns.length);
      expect(fill(draft, timetable).draft, seen).toEqual(draft);
    }
  });

  it("makes the lines a subject's paper was split into (Written, Oral, a Rhymes grade) the lines of its subject, each with its own box", () => {
    const { draft } = fill(empty(), [exam("Term I", [split("English", PARTS), paper("Maths", 50)])]);
    expect(draft.subjects.find((s) => s.name === "English")?.parts).toEqual([
      { name: "Written", cells: ["40"] },
      { name: "Oral", cells: ["10"] },
      { name: "Rhymes", cells: ["G"] },
    ]);
    // A subject no paper splits stays one line.
    expect(draft.subjects.find((s) => s.name === "Maths")?.parts).toEqual([{ name: "", cells: ["50"] }]);
    expect(templateOf({ ...draft, name: "x" }).errors).toEqual({});
  });

  it("has every line of every exam, a box only where that exam has the line, and a paper left whole on the first line", () => {
    const { draft } = fill(empty(), [exam("Term I", [split("English", PARTS)]), exam("Annual", [paper("English", 100)])]);
    expect(draft.subjects.find((s) => s.name === "English")?.parts).toEqual([
      { name: "Written", cells: ["40", "100"] },
      { name: "Oral", cells: ["10", ""] },
      { name: "Rhymes", cells: ["G", ""] },
    ]);
  });

  it("fills a line the school already has by its name, and leaves the lines it did not name empty", () => {
    const start = { ...empty(), columns: [{ label: "Term I", counts: "100" }], subjects: [{ name: "English", parts: [{ name: "Written", cells: [""] }, { name: "Oral", cells: [""] }, { name: "Spelling", cells: [""] }] }] };
    const { draft } = fill(start, [exam("Term I", [split("English", PARTS)])]);
    expect(draft.subjects[0].parts.map((p) => [p.name, p.cells[0]])).toEqual([["Written", "40"], ["Oral", "10"], ["Spelling", ""]]);
  });

  it("puts the whole marks on the first line when none of the school's lines is named as the paper's", () => {
    const start = { ...empty(), columns: [{ label: "Term I", counts: "100" }], subjects: [{ name: "English", parts: [{ name: "Theory", cells: [""] }, { name: "Practical", cells: [""] }] }] };
    const { draft } = fill(start, [exam("Term I", [split("English", PARTS)])]);
    expect(draft.subjects[0].parts.map((p) => p.cells[0])).toEqual(["50", ""]);
  });
});
