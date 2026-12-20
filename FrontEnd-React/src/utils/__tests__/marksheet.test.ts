import { describe, expect, it } from "vitest";
import { MARKSHEET_DEFAULT } from "../../constants/marksheet";
import type { MarksheetSchool, MarksheetTemplateBody } from "../../types";
import { cellOf, divisionOf, draftOf, fitZoom, letterheadOf, sampleSheet, templateOf } from "../marksheet";

const termWise = () => MARKSHEET_DEFAULT;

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
    const own: MarksheetTemplateBody = {
      ...termWise(),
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
    const sheet = sampleSheet({ ...termWise(), totalColumn: "Grand Total", percentageRow: "Percentage" });
    expect(sheet.rowMax).toBe(300);
    expect(sheet.lines).toHaveLength(9);
    expect(Number(sheet.lines[0].total)).toBe(sheet.lines[0].cells.reduce((sum, c) => sum + Number(c), 0));
    expect(sheet.grandOutOf).toBe(2700);
    expect(sheet.percentages).toHaveLength(4);
    expect(sheet.grandPercentage).toMatch(/%$/);
    expect(sheet.graded.map((l) => l.total)).toEqual(["", ""]);
  });

  it("leaves every mark empty on the blank format: only what the school fixed is there", () => {
    const sheet = sampleSheet({ ...termWise(), columns: termWise().columns.slice(0, 2), subjects: [{ name: "English", parts: [{ name: "Written", cells: [80, 100] }, { name: "Oral", cells: [20, null] }] }, { name: "PD", parts: [{ name: "", cells: ["grade", "grade"] }] }] }, true);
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

  it("takes a number, G or nothing in a box", () => {
    expect(["80", " g ", "Grade", "", "-", "0", "A", "2.5"].map(cellOf)).toEqual([80, "grade", "grade", null, null, undefined, undefined, undefined]);
  });

  it("keeps what was typed until Save, and names the boxes that are not filled", () => {
    const draft = draftOf({ ...termWise(), name: "Seniors" });
    expect(templateOf(draft).errors).toEqual({});
    expect(templateOf(draft).template).toEqual({ ...termWise(), name: "Seniors" });
    const empty = templateOf({ ...draft, name: " ", columns: [{ label: "", counts: "0" }], subjects: [{ name: "", parts: [{ name: "", cells: ["x"] }] }] });
    expect(Object.keys(empty.errors)).toEqual(expect.arrayContaining(["name", "columns.0.label", "columns.0.counts", "subjects.0.name", "subjects.0.parts.0.cells.0"]));
  });

  it("sends the school's own header lines as nothing, and an emptied one as empty", () => {
    const school: MarksheetSchool = { name: "Holy Buds", address: "Circular Road", email: null, phone: "9243426316", topLine: null, logoUrl: "", session: "2026-2027" };
    const look = { layout: "classic" as const, color: "#1e2a6e", textSize: "medium" as const, title: "REPORT CARD", titleColor: null, showSession: true, fieldStyle: "boxes" as const, signaturesInTable: false, watermarkLogo: true, watermarkName: false };
    const head = { ...look, name: "Holy Buds", topLine: null, address: "", email: null, phone: "9000000000", showLogo: true, signatures: ["Principal", " "], footerNote: "" };
    expect(letterheadOf(head, school)).toEqual({ ...look, name: null, topLine: null, address: "", email: null, phone: "9000000000", showLogo: true, signatures: ["Principal"], footerNote: null });
  });
});
