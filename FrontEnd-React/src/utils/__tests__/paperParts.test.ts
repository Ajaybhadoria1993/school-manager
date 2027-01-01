import { describe, it, expect } from "vitest";
import { draftPartsOf, marksBody, marksProblem, overTotal, onlyGrade, partsText, restOf, totalText, withPart, withoutPart, type DraftPart } from "../paperParts";

const line = (name: string, marks: string, grade = false): DraftPart => ({ name, marks, grade });

describe("the lines of a paper", () => {
  it("come back from the server as boxes to type in, a grade line with no marks", () => {
    expect(draftPartsOf([{ name: "Written", max: 40 }, { name: "Rhymes", max: null }])).toEqual([line("Written", "40"), line("Rhymes", "", true)]);
    expect(draftPartsOf(undefined)).toEqual([]);
  });

  it("leave the rest of the total to the first part; with that one a grade there is no total to leave it of, and the numbers typed add up to it", () => {
    expect(restOf("100", [line("Written", ""), line("Oral", "30")])).toBe(70);
    expect(restOf("100", [line("Written", ""), line("Oral", "", true), line("Practical", "20")])).toBe(80);
    expect(restOf("100", [line("Written", "", true), line("Oral", "30"), line("Practical", "20")])).toBeNull();
    expect(totalText("100", [line("Written", "", true), line("Oral", "30"), line("Practical", "20")])).toBe("50");
    expect(totalText("100", [line("Written", "", true), line("Oral", "", true)])).toBe("");
    expect(totalText("100", [line("Written", ""), line("Oral", "30")])).toBe("100");
    expect(restOf("", [line("Written", ""), line("Oral", "30")])).toBeNull();
    expect(restOf("100", [line("Rhymes", "", true), line("Drawing", "", true)])).toBeNull();
  });

  it("cannot be more than the total, which is said at once", () => {
    expect(overTotal("100", [line("Written", ""), line("Oral", "30")])).toBeUndefined();
    expect(overTotal("100", [line("Written", ""), line("Oral", "110")])).toBe("These come to 110: the paper is of 100");
    expect(overTotal("100", [line("Written", ""), line("Oral", "100")])).toBe("Nothing is left for Written");
  });

  it("say what is wrong: no total, no name, the same name twice, no marks; nothing typed at all is fine", () => {
    expect(marksProblem("", [])).toBeUndefined();
    expect(marksProblem("100", [line("Written", ""), line("Oral", "30"), line("Rhymes", "", true)])).toBeUndefined();
    expect(marksProblem("0", [])).toBe("Marks are 1 to 1000");
    expect(marksProblem("1001", [])).toBe("Marks are 1 to 1000");
    expect(marksProblem("", [line("Written", ""), line("Oral", "30")])).toBe("Write the total marks");
    expect(marksProblem("100", [line("", ""), line("Oral", "30")])).toBe("Name every part");
    expect(marksProblem("100", [line("Oral", ""), line(" oral ", "10")])).toBe("oral is in this paper twice");
    expect(marksProblem("100", [line("Written", ""), line("Oral", "")])).toBe("Write the marks of Oral");
  });

  it("are sent as names and marks, a grade part with none; a paper with no parts as one number", () => {
    expect(marksBody("100", [line(" Written  work ", "5"), line("Oral", "30"), line("Rhymes", "", true)])).toEqual({ parts: [{ name: "Written work", max: 70 }, { name: "Oral", max: 30 }, { name: "Rhymes", max: null }] });
    expect(marksBody("50", [])).toEqual({ maxMarks: 50, parts: [] });
    expect(marksBody("", [])).toEqual({ maxMarks: null, parts: [] });
  });

  it("are added with the usual names, and a part alone is no split", () => {
    const two = withPart([]);
    expect(two.map((p) => p.name)).toEqual(["Written", "Oral"]);
    expect(withPart(two).map((p) => p.name)).toEqual(["Written", "Oral", "Practical"]);
    // As the subject is given; each can be changed after.
    expect(withPart([], true)).toEqual([line("Written", "", true), line("Oral", "", true)]);
    expect(onlyGrade(true, withPart([], true))).toBe(true);
    expect(onlyGrade(true, withPart(withPart([], true), false))).toBe(false);
    expect(withoutPart(withPart(two), 1).map((p) => p.name)).toEqual(["Written", "Practical"]);
    expect(withoutPart(two, 1)).toEqual([]);
  });

  it("are told in a few words", () => {
    expect(partsText([{ name: "Written", max: 40 }, { name: "Oral", max: 10 }, { name: "Rhymes", max: null }])).toBe("Written 40 · Oral 10 · Rhymes (grade)");
    expect(partsText([])).toBe("");
  });
});
