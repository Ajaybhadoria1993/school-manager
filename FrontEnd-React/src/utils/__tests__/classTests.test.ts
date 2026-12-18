import { describe, expect, it } from "vitest";
import type { ClassTestRow } from "../../types";
import { changeWarning, classesOfTests, editsText, filterTests, testStatus } from "../classTests";

const test = (id: string, date: string, marked: number, classId = "c5", sectionId: string | null = null, label = "Class 5"): ClassTestRow => ({
  id,
  subjectId: "s",
  subjectName: "English",
  date,
  topic: "Poems",
  maxMarks: 20,
  marked,
  average: null,
  canWrite: true,
  classId,
  sectionId,
  label,
  by: "Dev Patel",
  children: 2,
});
const TODAY = "2026-12-10";

describe("class tests", () => {
  it("a test is Coming before its day, Marks due on or after it, Marks in once any mark is entered", () => {
    expect(testStatus(test("a", "2026-12-18", 0), TODAY)).toBe("coming");
    expect(testStatus(test("a", TODAY, 0), TODAY)).toBe("due");
    expect(testStatus(test("a", "2026-12-01", 0), TODAY)).toBe("due");
    expect(testStatus(test("a", "2026-12-01", 1), TODAY)).toBe("in");
  });

  it("filters by class and by status together, and keeps the list's order", () => {
    const tests = [test("a", "2026-12-18", 0), test("b", "2026-12-01", 2), test("c", "2026-12-02", 0, "c1", null, "Class 1"), test("d", "2026-11-20", 0)];
    expect(filterTests(tests, TODAY, "all", "all").map((t) => t.id)).toEqual(["a", "b", "c", "d"]);
    expect(filterTests(tests, TODAY, "c5:none", "all").map((t) => t.id)).toEqual(["a", "b", "d"]);
    expect(filterTests(tests, TODAY, "all", "due").map((t) => t.id)).toEqual(["c", "d"]);
    expect(filterTests(tests, TODAY, "c5:none", "in").map((t) => t.id)).toEqual(["b"]);
    expect(filterTests(tests, TODAY, "c1:none", "coming")).toEqual([]);
  });

  it("says how many changes the marks have left, or that they are final (2026-12-18)", () => {
    expect(editsText({ editsLeft: 2, locked: false })).toBe("2 changes left");
    expect(editsText({ editsLeft: 1, locked: false })).toBe("1 change left");
    expect(editsText({ editsLeft: 0, locked: true })).toBe("The marks are final");
    // An older server says nothing of it: nothing is shown.
    expect(editsText({})).toBeNull();
  });

  it("warns what a change to marks already in leaves after it (2026-12-18)", () => {
    expect(changeWarning(2)).toBe("This changes marks that are already in. After this, 1 more change.");
    expect(changeWarning(1)).toBe("This changes marks that are already in. After this the marks are final.");
    expect(changeWarning(undefined)).toBe("This changes marks that are already in.");
  });

  it("lists the classes that have a test, once each", () => {
    const tests = [test("a", "2026-12-18", 0), test("b", "2026-12-01", 2), test("c", "2026-12-02", 0, "c1", null, "Class 1")];
    expect(classesOfTests(tests)).toEqual([
      { value: "c5:none", label: "Class 5" },
      { value: "c1:none", label: "Class 1" },
    ]);
  });
});
