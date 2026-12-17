import { describe, expect, it } from "vitest";
import { DEFAULT_FIELD_RULES, type CustomFieldDef, type FieldRules } from "../../constants/studentFields";
import type { AcademicStructure, ClassItem, ImportNeeds } from "../../types";
import { autoMap, columnsToAdd, forgiveKnownParents, missingStreams, ownColumnsToAdd, parentMobilesOf, prepareRow } from "../studentImport";

/** A bulk upload row is held to what the school made mandatory on Manage fields (2026-11-30), as Add student is. */

const klass = (id: string, name: string, order: number): ClassItem => ({ id, name, order, departmentId: null, capacity: 40, sections: [] });
const CLASSES = [klass("nur", "Nursery", 1), klass("c5", "Class 5", 8), klass("c11s", "Class 11 Science", 15)];
const STRUCTURE: AcademicStructure = {
  academicYear: { id: "y1", name: "2026-2027" },
  settings: { sectionDetailsRequired: false },
  departments: [],
  classes: CLASSES,
  totals: { departments: 0, classes: CLASSES.length, sections: 0, seats: 120 },
};

/** A new school: the category, both parents and their occupation, the whole address and (from Class 1) the previous school. */
const NEEDS: ImportNeeds = { rules: DEFAULT_FIELD_RULES, custom: [] };
const BASIC = ["Student Name", "Class", "Gender", "DOB", "Father Name", "Mobile No"];
const FULL = [...BASIC, "Father Occupation", "Mother Name", "Mother Occupation", "Category", "Address", "Area", "City", "State", "PIN", "Previous School", "Last Class", "TC No"];
const ASHA = ["Asha Verma", "Class 5", "F", "14-05-2016", "Ravi Verma", "9876543210"];
const REST = ["Farmer", "Sita Verma", "Teacher", "General", "12 MG Road", "Arera Colony", "Bhopal", "MP", "462001", "Little Flower", "Class 4", "TC/12"];

const prepare = (headers: string[], cells: string[], needs: ImportNeeds | undefined = NEEDS, row = 2) => prepareRow({ row, cells }, autoMap(headers), STRUCTURE, [], null, needs);

describe("the columns a file gets for what the school made mandatory", () => {
  const columns = (...classes: string[]) => columnsToAdd(autoMap(BASIC), classes.map((name) => ({ cells: ["A B", name, "F", "14-05-2016", "C D", "9876543210"] })), CLASSES, false, NEEDS);

  it("adds an empty column for every mandatory detail the file lacks", () => {
    expect(columns("Class 5")).toEqual(["fatherOccupation", "motherName", "motherOccupation", "address", "area", "city", "state", "pincode", "category", "previousSchool", "lastClass", "tcNumber"]);
  });

  it("adds the previous school only when a row is of Class 1 to 12", () => {
    expect(columns("Nursery")).not.toContain("previousSchool");
    expect(columns("Nursery", "V")).toContain("previousSchool");
    expect(columns("11 Biology")).toContain("previousSchool");
  });

  it("adds nothing the school made optional (the address and the previous school's name stay: no school can switch them off)", () => {
    const optional = Object.fromEntries(Object.keys(DEFAULT_FIELD_RULES).map((key) => [key, "optional"])) as FieldRules;
    expect(columnsToAdd(autoMap(BASIC), [{ cells: ASHA }], CLASSES, false, { rules: optional, custom: [] })).toEqual(["address", "city", "state", "pincode", "previousSchool"]);
  });

  it("adds a mandatory field of the school's own, for its classes only", () => {
    const house: CustomFieldDef = { key: "c_house1", label: "House", type: "choice", options: ["Red"], mode: "required", classNumbers: [11] };
    const own = (name: string) => ownColumnsToAdd({ rules: DEFAULT_FIELD_RULES, custom: [house] }, {}, autoMap(BASIC), [{ cells: ["A B", name] }], CLASSES);
    expect(own("Class 5")).toEqual([]);
    expect(own("11 Science")).toEqual([house]);
  });
});

describe("a row and what the school made mandatory", () => {
  it("says every empty box in the form's words and lists them as gaps: the row is never stopped by them", () => {
    const row = prepare(FULL, [...ASHA, ...REST.map(() => "")]);
    expect(row.problems).toEqual([]);
    expect(row.gaps.map((p) => [p.label, p.message])).toEqual(
      expect.arrayContaining([
        ["Category", "Choose the category"],
        ["Address", "Enter the street address"],
        ["Area or landmark", "Enter the area or landmark"],
        ["City", "Enter the city"],
        ["State", "Choose the state"],
        ["PIN code", "PIN code is 6 digits"],
        ["Previous school", "Enter the previous school's name"],
        ["Last class", "Enter the last class at the previous school"],
        ["TC no.", "Enter the TC number"],
        ["Father's occupation", "Enter the occupation"],
        ["Parents", "Add both parents: the father and the mother (a name is enough for the one without a mobile number)"],
      ])
    );
    expect(row.gaps).toHaveLength(11);
    // Both parents: only the missing one's name box is marked.
    expect(row.gaps.find((p) => p.label === "Parents")?.fields).toEqual(["motherName"]);
    expect([...(row.lacking ?? [])].sort()).toEqual(
      ["address", "area", "category", "city", "fatherOccupation", "lastClass", "motherName", "pincode", "previousSchool", "state", "tcNumber"].sort()
    );
  });

  it("is ready once every mandatory box has an answer", () => {
    const row = prepare(FULL, [...ASHA, ...REST]);
    expect(row.problems).toEqual([]);
    expect(row.lacking).toBeUndefined();
  });

  it("asks a Nursery student for no previous school", () => {
    const row = prepare(FULL, ["Mira Das", "Nursery", "F", "14-05-2022", "Anil Das", "9876543211", ...REST.slice(0, 9), "", "", ""]);
    expect(row.problems).toEqual([]);
  });

  it("asks nothing of it before the school's settings are known", () => {
    expect(prepareRow({ row: 2, cells: ASHA }, autoMap(BASIC), STRUCTURE).problems).toEqual([]);
  });

  it("lists a mandatory field of the school's own that has no answer as a gap, even when its column was taken away", () => {
    const house: CustomFieldDef = { key: "c_house1", label: "House", type: "choice", options: ["Red", "Blue"], mode: "required" };
    const row = prepare(FULL, [...ASHA, ...REST], { rules: DEFAULT_FIELD_RULES, custom: [house] });
    expect(row.problems).toEqual([]);
    expect(row.gaps).toEqual([{ label: "House", message: "Choose the House", fields: ["c_house1"] }]);
    expect(row.lacking).toEqual(["c_house1"]);
  });
});

describe("a parent the school already has", () => {
  const noOccupation = [...ASHA, "", ...REST.slice(1)];

  it("is not asked for the occupation again", () => {
    const row = prepare(FULL, noOccupation);
    expect(row.occupationOf).toEqual({ fatherOccupation: "9876543210" });
    const [forgiven] = forgiveKnownParents([row], new Set(["9876543210"]));
    expect(forgiven.gaps).toEqual([]);
    expect(forgiven.lacking).toEqual([]);
    expect(forgiveKnownParents([row], new Set())[0].gaps).toHaveLength(1);
  });

  it("counts the parents an earlier ready row of the file brings (a brother or sister), not those of a row that needs a fix", () => {
    const first = prepare(FULL, [...ASHA, ...REST], NEEDS, 2);
    const second = prepare(FULL, noOccupation, NEEDS, 3);
    expect(forgiveKnownParents([first, second], new Set())[1].gaps).toEqual([]);
    // A row with no name is not uploaded, so its parents are not "in the school" for the rows after it.
    const broken = prepare(FULL, ["", ...ASHA.slice(1), ...REST], NEEDS, 2);
    expect(forgiveKnownParents([broken, second], new Set())[1].gaps).toHaveLength(1);
  });

  it("lists every parent's mobile once, to ask the school about", () => {
    expect(parentMobilesOf([prepare(FULL, [...ASHA, ...REST]), prepare(FULL, noOccupation)])).toEqual(["9876543210"]);
  });
});

describe("streams the school does not have", () => {
  const row = (n: number, klassCell: string) => prepareRow({ row: n, cells: ["Asha Verma", klassCell, "F", "14-05-2009", "Ravi Verma", "9876543210"] }, autoMap(BASIC), STRUCTURE);

  it("are listed once each with their rows, however the file writes the capitals", () => {
    const rows = [row(2, "11 Biology"), row(3, "Class 11 biology"), row(4, "12 Arts"), row(5, "11 Science"), row(6, "Class 5")];
    expect(missingStreams(rows).map((m) => [m.number, m.asked, m.rows])).toEqual([
      [11, "Biology", [2, 3]],
      [12, "Arts", [4]],
    ]);
  });

  it("a row naming no stream asks for one only when the school has none for that class", () => {
    expect(missingStreams([row(2, "11"), row(3, "12")]).map((m) => [m.number, m.asked])).toEqual([[12, ""]]);
  });
});
