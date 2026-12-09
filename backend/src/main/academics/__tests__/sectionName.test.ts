import { describe, expect, it } from "vitest";
import { sectionCounts, sectionedName } from "../sectionName";

/** The project owner's rule (2026-12-08): a section is named only when its class has more than one. */
describe("sectionedName", () => {
  it("a class with no section or one section is just the class, whatever its section is called", () => {
    expect(sectionedName("Class 5", "A", 1)).toBe("Class 5");
    expect(sectionedName("Pre-Nursery", "A", 1)).toBe("Pre-Nursery");
    expect(sectionedName("Class 11 Science", "A", 1)).toBe("Class 11 Science");
    expect(sectionedName("Class 1", null, 0)).toBe("Class 1");
    expect(sectionedName("Class 1", undefined, 0)).toBe("Class 1");
  });

  it("two sections or more name it: joined to a class that ends in a number, with a dash otherwise", () => {
    expect(sectionedName("Class 5", "A", 2)).toBe("Class 5A");
    expect(sectionedName("Class 10", "C", 3)).toBe("Class 10C");
    expect(sectionedName("Nursery", "B", 2)).toBe("Nursery - B");
    expect(sectionedName("Class 11 Science", "A", 2)).toBe("Class 11 Science - A");
    expect(sectionedName("Class 5", "Rose", 2)).toBe("Class 5 - Rose");
  });
});

describe("sectionCounts", () => {
  it("counts the sections of each class", () => {
    const counts = sectionCounts([{ classId: "c5" }, { classId: "c5" }, { classId: "c6" }]);
    expect(counts.get("c5")).toBe(2);
    expect(counts.get("c6")).toBe(1);
    expect(counts.get("c7")).toBeUndefined();
  });
});
