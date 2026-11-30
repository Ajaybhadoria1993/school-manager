import { describe, expect, it } from "vitest";
import type { AcademicStructure, ClassItem } from "../../types";
import { closestStream, newStreamProblem, streamClassName, streamDepartment, streamSeats, streamTitle, streamsOf } from "../streams";

const klass = (id: string, name: string, departmentId: string | null = null, capacity: number | null = 40): ClassItem => ({ id, name, order: 1, departmentId, capacity, sections: [] });
const CLASSES = [klass("c10", "Class 10", "sec", 60), klass("s", "Class 11 Science", "sen", 45), klass("c", "Class 11 Commerce", "sen", 45), klass("a", "Class 12 Arts", "sen", 30)];
const structure = (classes: ClassItem[], departments: { id: string; name: string }[]) => ({ classes, departments }) as unknown as AcademicStructure;

describe("a new stream of Class 11 or 12", () => {
  it("makes a class named by its number and stream", () => {
    expect(streamClassName(11, "  Home   Science ")).toBe("Class 11 Home Science");
    expect(streamsOf(CLASSES, 11)).toEqual(["Science", "Commerce"]);
  });

  it("writes a name typed in small letters with capitals, and leaves the school's own capitals", () => {
    expect(streamTitle("computer science")).toBe("Computer Science");
    expect(streamTitle("science + maths")).toBe("Science + Maths");
    expect(streamTitle("PCM")).toBe("PCM");
  });

  it("finds the stream a mistyped name means, and nothing for another name", () => {
    const have = ["Science", "Commerce", "Arts"];
    expect(closestStream("Scince", have)).toBe("Science");
    expect(closestStream("Comerce", have)).toBe("Commerce");
    expect(closestStream("Biology", have)).toBeUndefined();
    expect(closestStream("Art", ["Maths"])).toBeUndefined();
  });

  it("refuses no name, one letter, a long one, brackets and one the class already has", () => {
    const problem = (name: string) => newStreamProblem(name, 11, CLASSES);
    expect(problem("")).toBe("Enter the stream");
    expect(problem("B")).toBe("A stream's name has at least 2 letters");
    expect(problem("x".repeat(31))).toBe("Keep the stream under 30 characters");
    expect(problem("<b>")).toBe("The stream cannot contain < or >");
    expect(problem("science")).toBe("Class 11 Science is already there");
    expect(problem("Arts")).toBeNull();
    expect(problem("Biology")).toBeNull();
  });

  it("goes into the other streams' department, else a senior one, else none", () => {
    expect(streamDepartment(12, structure(CLASSES, []))).toBe("sen");
    expect(streamDepartment(11, structure([klass("c10", "Class 10", "sec")], [{ id: "sec", name: "Secondary" }, { id: "x", name: "Senior Secondary" }]))).toBe("x");
    expect(streamDepartment(11, structure([], [{ id: "sec", name: "Secondary" }]))).toBeNull();
  });

  it("starts with the seats most stream classes have, or enough for the students waiting", () => {
    expect(streamSeats(CLASSES)).toBe(45);
    expect(streamSeats(CLASSES, 50)).toBe(50);
    expect(streamSeats([klass("c10", "Class 10", null, 60)])).toBe(40);
  });
});
