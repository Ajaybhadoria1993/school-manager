import { describe, expect, it } from "vitest";
import { MARKSHEET_DESIGN } from "../../constants/marksheet";
import type { MarkBox, MarksheetSchool, MarksheetTable } from "../../types";
import { designOf, divisionOf, fitZoom, formatOf, letterheadOf, sampleSheet } from "../marksheet";

const subject = (name: string, cells: MarkBox[], ...parts: string[]) => ({ name, parts: (parts.length ? parts : [""]).map((part) => ({ name: part, cells })) });
const TERMS = [50, 100, 50, 100];
const GRADED: MarkBox[] = ["grade", "grade", "grade", "grade"];
const termWise = (): MarksheetTable => ({
  columns: [
    { label: "TERM - I", counts: 20 },
    { label: "MID - TERM", counts: 20 },
    { label: "TERM - II", counts: 20 },
    { label: "ANNUAL EXAM", counts: 80 },
  ],
  subjects: [subject("English", TERMS, "Written", "Oral", "Rhymes"), subject("Hindi", TERMS, "Written", "Oral", "Rhymes"), subject("Math", TERMS, "Written", "Oral"), subject("EVS", TERMS, "Oral"), subject("PD", GRADED), subject("Drawing & SUPW", GRADED)],
});

describe("the sample marksheet", () => {
  it("works out the school's own format: 20% of the three terms (1800 = 360) and 80% of the annual exam (900 = 720), out of 1080", () => {
    const sheet = sampleSheet(termWise());
    expect(sheet.lines).toHaveLength(9);
    expect(sheet.lines[0].label).toBe("English Written");
    expect(sheet.graded.map((l) => l.label)).toEqual(["PD (Grade)", "Drawing & SUPW (Grade)"]);
    expect(sheet.columns.map((c) => c.max)).toEqual([50, 100, 50, 100]);
    expect(sheet.groups.map((g) => [g.counts, g.outOf, g.countedOutOf])).toEqual([
      [20, 1800, 360],
      [80, 900, 720],
    ]);
    expect(sheet.outOf).toBe(1080);
    expect(sheet.percent).toBeGreaterThan(0);
    expect(sheet.percent).toBeLessThanOrEqual(100);
  });

  it("gives every line its own marks: Written out of 80, Oral out of 20, and nothing where an exam does not have it", () => {
    const own: MarksheetTable = {
      columns: [
        { label: "Half", counts: 100 },
        { label: "Annual", counts: 100 },
      ],
      subjects: [
        {
          name: "English",
          parts: [
            { name: "Written", cells: [80, 80] },
            { name: "Oral", cells: [20, null] },
          ],
        },
      ],
    };
    const sheet = sampleSheet(own);
    expect(sheet.columns.map((c) => [c.max, c.outOf])).toEqual([
      [null, 100],
      [80, 80],
    ]);
    expect(sheet.lines[0].cells[0]).toMatch(/^\d+\/80$/);
    expect(sheet.lines[1].cells[1]).toBe("-");
    expect(sheet.outOf).toBe(180);
  });

  it("adds each line across its exams and each exam down, with its per cent", () => {
    const sheet = sampleSheet(termWise());
    expect(sheet.rowMax).toBe(300);
    expect(sheet.lines).toHaveLength(9);
    expect(Number(sheet.lines[0].total)).toBe(sheet.lines[0].cells.reduce((sum, c) => sum + Number(c), 0));
    expect(sheet.grandOutOf).toBe(2700);
    expect(sheet.percentages).toHaveLength(4);
    expect(sheet.grandPercentage).toMatch(/%$/);
    expect(sheet.graded.map((l) => l.total)).toEqual(["", ""]);
  });

  it("leaves every mark empty on the blank format: only what the school fixed is there", () => {
    const sheet = sampleSheet({ columns: termWise().columns.slice(0, 2), subjects: [{ name: "English", parts: [{ name: "Written", cells: [80, 100] }, { name: "Oral", cells: [20, null] }] }, { name: "PD", parts: [{ name: "", cells: ["grade", "grade"] }] }] }, true);
    expect(sheet.lines.map((l) => l.cells)).toEqual([
      ["/80", ""],
      ["/20", "-"],
    ]);
    expect(sheet.lines.map((l) => l.total)).toEqual(["/180", "/20"]);
    expect(sheet.graded[0].cells).toEqual(["", ""]);
  });

  it("draws the whole page in the preview, and as wide as the room while it is being changed", () => {
    expect(fitZoom({ width: 800, height: 600 }, "preview")).toBe(0.53);
    expect(fitZoom({ width: 400, height: 900 }, "preview")).toBe(0.5);
    expect(fitZoom({ width: 635.2, height: 600 }, "edit")).toBe(0.8);
    expect(fitZoom({ width: 2000, height: 600 }, "edit")).toBe(1);
    expect(fitZoom({ width: 100, height: 100 }, "preview")).toBe(0.25);
    expect(fitZoom({ width: 0, height: 0 }, "preview")).toBe(1);
  });

  it("says the division of a percentage", () => {
    expect([75, 60, 59, 45, 33, 20].map(divisionOf)).toEqual(["First", "First", "Second", "Second", "Third", "-"]);
  });

  it("names the lines of the design that have no name, and keeps the class's own table in it", () => {
    expect(designOf(MARKSHEET_DESIGN)).toEqual({ design: MARKSHEET_DESIGN, errors: {} });
    const { design, errors } = designOf({ ...MARKSHEET_DESIGN, tableTitle: " Marks ", studentFields: [{ key: "name", label: " ", size: "full" }], summary: [{ key: "total", label: "" }] });
    expect(design.tableTitle).toBe("Marks");
    expect(errors).toEqual({ "design.studentFields.0.label": "Name this field", "design.summary.0.label": "Name this line" });
    expect(formatOf(MARKSHEET_DESIGN, termWise())).toEqual({ ...MARKSHEET_DESIGN, ...termWise() });
  });

  it("sends the school's own header lines as nothing, and an emptied one as empty", () => {
    const school: MarksheetSchool = { name: "Holy Buds", address: "Circular Road", email: null, phone: "9243426316", topLine: null, logoUrl: "", session: "2026-2027" };
    const look = { layout: "classic" as const, color: "#1e2a6e", textSize: "medium" as const, title: "REPORT CARD", titleColor: null, showSession: true, fieldStyle: "boxes" as const, signaturesInTable: false, watermarkLogo: true, watermarkName: false };
    const head = { ...look, name: "Holy Buds", topLine: null, address: "", email: null, phone: "9000000000", showLogo: true, signatures: ["Principal", " "], footerNote: "" };
    expect(letterheadOf(head, school)).toEqual({ ...look, name: null, topLine: null, address: "", email: null, phone: "9000000000", showLogo: true, signatures: ["Principal"], footerNote: null });
  });
});
