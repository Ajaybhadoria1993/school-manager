import { describe, expect, it } from "vitest";
import { classAbove, classNumber } from "../classNumber";

describe("which classes are Class 1 to 12 (a school's own names: the previous school is needed from there)", () => {
  it("reads the number of a class in any of the ways a school writes it", () => {
    const cases: [string, number][] = [
      ["Class 1", 1],
      ["Class 5", 5],
      ["class-10", 10],
      ["Class 12", 12],
      ["5", 5],
      ["V", 5],
      ["V A", 5],
      ["Class VIII", 8],
      ["X", 10],
      ["XI Science", 11],
      ["XII Commerce", 12],
      ["12th Arts", 12],
      ["1st", 1],
      ["2nd Std", 2],
      ["Std 7", 7],
      ["Standard 9", 9],
      ["Grade 3", 3],
      ["Class 5 - A", 5],
      ["  class   6  ", 6],
    ];
    for (const [name, number] of cases) expect(classNumber(name), name).toBe(number);
  });

  it("is nothing for the pre-school classes and for anything that is not a class from 1 to 12", () => {
    for (const name of ["Nursery", "Pre-Nursery", "Pre Nursery", "LKG", "UKG", "L.K.G.", "KG 1", "KG-2", "Play Group", "Playgroup", "Kindergarten", "Pre-Primary", "Class 0", "Class 13", "13", "XIII", "", "   ", "Hostel"]) {
      expect(classNumber(name), name).toBeNull();
    }
  });
});

describe("classAbove: where a student moves up to", () => {
  const list = (...names: string[]) => names.map((className) => ({ className }));
  const above = (names: string[], name: string) => {
    const { next, choices, last, withoutStreams } = classAbove(list(...names), names.indexOf(name));
    return { next: next?.className, choices: choices.map((c) => c.className), last, ...(withoutStreams ? { withoutStreams } : {}) };
  };
  const goesTo = (next: string) => ({ next, choices: [], last: false });
  const leaves = { next: undefined, choices: [], last: true };
  const choose = (...choices: string[]) => ({ next: undefined, choices, last: false });

  it("is the next number, and the order of the list before Class 1", () => {
    const names = ["Nursery", "LKG", "UKG", "Class 1", "Class 2"];
    expect(above(names, "Nursery")).toEqual(goesTo("LKG"));
    expect(above(names, "UKG")).toEqual(goesTo("Class 1"));
    expect(above(names, "Class 1")).toEqual(goesTo("Class 2"));
    expect(above(names, "Class 2")).toEqual(leaves);
    // The number decides, wherever the class stands on the list.
    expect(above(["Class 2", "Class 1", "KG 2"], "Class 1")).toEqual(goesTo("Class 2"));
    expect(above(["Class 2", "Class 1", "KG 2"], "KG 2")).toEqual(goesTo("Class 1"));
  });

  it("a number the school does not have is not skipped by itself: the school chooses", () => {
    expect(above(["Class 5", "Class 7", "Class 8", "Class 10"], "Class 5")).toEqual(choose("Class 7", "Class 8", "Class 10"));
    expect(above(["Class 5", "Class 7", "Class 8", "Class 10"], "Class 8")).toEqual(choose("Class 10"));
  });

  it("the last number leaves, whatever stands after it; a class with a name of its own is never guessed", () => {
    const names = ["Class 11 Science", "Class 12 Science", "Tuition Batch"];
    expect(above(names, "Class 12 Science")).toEqual(leaves);
    expect(above(names, "Tuition Batch")).toEqual(choose("Class 11 Science", "Class 12 Science"));
    expect(above(["Class 5", "Premium Batch"], "Premium Batch")).toEqual(choose("Class 5"));
  });

  it("a stream goes on in its stream and may change it; the last year has nowhere to go", () => {
    const names = ["Class 10", "Class 11 Science", "Class 11 Commerce", "Class 12 Science", "Class 12 Commerce"];
    const twelve = ["Class 12 Science", "Class 12 Commerce"];
    expect(above(names, "Class 11 Science")).toEqual({ next: "Class 12 Science", choices: twelve, last: false });
    expect(above(names, "Class 11 Commerce")).toEqual({ next: "Class 12 Commerce", choices: twelve, last: false });
    expect(above(names, "Class 12 Science")).toEqual(leaves);
    // Its stream is not taught next year: never another one by itself.
    expect(above(["Class 11 Science", "Class 11 Arts", "Class 12 Science"], "Class 11 Arts")).toEqual(choose("Class 12 Science"));
  });

  it("Class 10 chooses among the streams, and Class 11 or 12 as a whole is never an answer", () => {
    expect(above(["Class 10", "Class 11 Science", "Class 11 Arts"], "Class 10")).toEqual(choose("Class 11 Science", "Class 11 Arts"));
    expect(above(["Class 10", "Class 11", "Class 11 Science", "Class 11 Arts"], "Class 10")).toEqual(choose("Class 11 Science", "Class 11 Arts"));
    expect(above(["Class 10", "Class 11 Science"], "Class 10")).toEqual(goesTo("Class 11 Science"));
    expect(above(["Class 10", "Class 11"], "Class 10")).toEqual({ next: undefined, choices: [], last: false, withoutStreams: "Class 11" });
  });

  it("is nothing for a class that is not on the list", () => {
    expect(classAbove(list("Class 1"), -1)).toEqual({ choices: [], last: false });
  });
});
