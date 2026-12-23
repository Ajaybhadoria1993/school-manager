import { describe, it, expect } from "vitest";
import { draftPartsOf, partsBody, partsProblem, partsText, totalOfDraft, type DraftPart } from "../paperParts";

const line = (name: string, marks: string, grade = false): DraftPart => ({ name, marks, grade });

describe("the lines of a paper", () => {
  it("come back from the server as boxes to type in, a grade line with no marks", () => {
    expect(draftPartsOf([{ name: "Written", max: 40 }, { name: "Rhymes", max: null }])).toEqual([line("Written", "40"), line("Rhymes", "", true)]);
    expect(draftPartsOf(undefined)).toEqual([]);
  });

  it("add up to what the paper is out of, a grade line adding nothing", () => {
    expect(totalOfDraft([line("Written", "40"), line("Oral", "10"), line("Rhymes", "", true)])).toBe(50);
    expect(totalOfDraft([line("Rhymes", "", true), line("Drawing", "", true)])).toBeNull();
  });

  it("are fine when there are none, or two or more that are named, different and out of some marks", () => {
    expect(partsProblem([])).toBeUndefined();
    expect(partsProblem([line("Written", "40"), line("Oral", "10"), line("Rhymes", "", true)])).toBeUndefined();
  });

  it("say what is wrong: one line, a line with no name, the same name twice, marks missing or too many", () => {
    expect(partsProblem([line("Written", "40")])).toContain("second line");
    expect(partsProblem([line("", "40"), line("Oral", "10")])).toBe("Name every line");
    expect(partsProblem([line("Oral", "40"), line(" oral ", "10")])).toBe("oral is in this paper twice");
    expect(partsProblem([line("Written", ""), line("Oral", "10")])).toContain("Write the marks");
    expect(partsProblem([line("Written", "0"), line("Oral", "10")])).toContain("Write the marks");
    expect(partsProblem([line("A", "600"), line("B", "600")])).toContain("more than 1000");
  });

  it("are sent as names and marks, a grade line with none", () => {
    expect(partsBody([line(" Written  work ", "40"), line("Rhymes", "", true)])).toEqual([{ name: "Written work", max: 40 }, { name: "Rhymes", max: null }]);
  });

  it("are told in a few words", () => {
    expect(partsText([{ name: "Written", max: 40 }, { name: "Oral", max: 10 }, { name: "Rhymes", max: null }])).toBe("Written 40 · Oral 10 · Rhymes (grade)");
    expect(partsText([])).toBe("");
  });
});
