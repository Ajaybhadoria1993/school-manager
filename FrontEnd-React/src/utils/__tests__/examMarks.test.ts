import { describe, expect, it } from "vitest";
import type { MarksSheet } from "../../types";
import { isFilled, linesProblem, savedEntry, sendOf, withAbsent } from "../examMarks";
import { wayOf } from "../gradeEntry";

const LINES = [
  { name: "Written", max: 80 },
  { name: "Oral", max: 20 },
  { name: "Conduct", max: null },
];
const child = (over: object = {}) => ({ id: "a", name: "Asha", admissionNumber: "A1", rollNumber: 1, marks: null, absent: false, ...over });
const typed = (written: string, oral: string, conduct: string | null) => ({ marks: "", absent: false, parts: [{ marks: written, grade: null }, { marks: oral, grade: null }, { marks: "", grade: conduct }] });

describe("the lines of a marks sheet", () => {
  it("are filled all or none, each within its own marks", () => {
    expect(linesProblem(LINES, [typed("", "", null)])).toBeNull();
    expect(linesProblem(LINES, [typed("80", "20", "A")])).toBeNull();
    expect(linesProblem(LINES, [typed("0", "0.5", "D")])).toBeNull();
    expect(linesProblem(LINES, [typed("70", "", "A")])).toMatch(/every box/);
    expect(linesProblem(LINES, [typed("70", "10", null)])).toMatch(/every box/);
    expect(linesProblem(LINES, [typed("81", "10", "A")])).toBe("Written is out of 80");
    expect(linesProblem(LINES, [typed("70", "1.3", "A")])).toMatch(/half marks/);
    expect(linesProblem(LINES, [typed("70", ".", "A")])).toMatch(/half marks/);
    expect(linesProblem(LINES, [{ ...typed("99", "", null), absent: true }])).toBeNull();
  });

  it("are sent line by line, a grade saved on a line going back as it was", () => {
    const saved = child({ marks: 74, parts: [{ name: "Written", marks: 60, grade: null }, { name: "Oral", marks: 14, grade: "B" }, { name: "Conduct", marks: null, grade: "A" }] });
    const entry = savedEntry(saved, LINES);
    entry.parts![0] = { marks: "61", grade: null };
    expect(sendOf(saved, entry, LINES)?.parts).toEqual([
      { name: "Written", marks: 61, grade: null, absent: false },
      { name: "Oral", marks: null, grade: "B", absent: false },
      { name: "Conduct", marks: null, grade: "A", absent: false },
    ]);
  });

  it("Absent ticked and unticked again keeps every box as typed; an absent child is still sent as absent only (2026-12-23)", () => {
    const written = typed("26", "8", "B1");
    const absent = withAbsent(written, true);
    expect(absent.parts).toEqual(written.parts);
    expect(sendOf(child(), absent, LINES)).toEqual({ studentId: "a", marks: null, absent: true });
    expect(withAbsent(absent, false)).toEqual(written);
    expect(withAbsent({ marks: "45", absent: false }, false)).toEqual({ marks: "45", absent: false });
  });

  it("an absent child is sent as absent; a child cleared, with empty lines", () => {
    expect(sendOf(child(), { marks: "", absent: true }, LINES)).toEqual({ studentId: "a", marks: null, absent: true });
    const entered = child({ marks: 74, parts: [{ name: "Written", marks: 60, grade: null }, { name: "Oral", marks: 14, grade: null }] });
    expect(sendOf(entered, typed("", "", null), LINES)?.parts?.every((p) => p.marks === null && p.grade === null)).toBe(true);
  });

  it("a child nobody touched is not sent, whatever their marks were saved on", () => {
    const moved = child({ marks: 40, parts: [{ name: "Theory", marks: 40, grade: null }] });
    expect(sendOf(moved, savedEntry(moved, LINES), LINES)).toBeNull();
    expect(sendOf(child(), savedEntry(child(), LINES), LINES)).toBeNull();
  });

  it("a child saved as one number is left alone until the lines are written", () => {
    const old = child({ marks: 90, parts: [] });
    expect(sendOf(old, savedEntry(old, LINES), LINES)).toBeNull();
    expect(sendOf(old, typed("60", "15", "A"), LINES)?.parts).toHaveLength(3);
    expect(sendOf(old, { marks: "", absent: true }, LINES)?.absent).toBe(true);
    expect(isFilled(savedEntry(old, LINES))).toBe(false);
  });

  it("a sheet of one box is sent as before", () => {
    expect(sendOf(child(), { marks: "12.5", absent: false })).toEqual({ studentId: "a", marks: 12.5, absent: false });
    expect(sendOf(child(), { marks: "", absent: false })).toEqual({ studentId: "a", marks: null, absent: false });
  });
});

describe("marks or grades", () => {
  const sheet = (give?: "marks" | "grades" | "either", graded = false) =>
    ({ give, scale: [{ name: "A", from: 80, to: 100 }], students: [{ id: "a", grade: graded ? "A" : null, parts: [] }] }) as unknown as MarksSheet;

  it("is what the school says; where the teacher picks, their pick, else grades only when some are in already", () => {
    expect(wayOf(sheet("marks", true), "grades")).toEqual({ way: "marks", picks: false, grades: ["A"] });
    expect(wayOf(sheet("grades"), "marks")).toMatchObject({ way: "grades", picks: false });
    expect(wayOf(sheet("either"), undefined)).toMatchObject({ way: "marks", picks: true });
    expect(wayOf(sheet("either", true), undefined).way).toBe("grades");
    expect(wayOf(sheet("either", true), "marks").way).toBe("marks");
    // An older server says nothing of it: numbers.
    expect(wayOf(sheet(undefined), undefined)).toMatchObject({ way: "marks", picks: false });
  });
});
