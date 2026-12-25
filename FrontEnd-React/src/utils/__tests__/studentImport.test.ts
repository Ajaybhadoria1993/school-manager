import { describe, expect, it } from "vitest";
import { STATES } from "../../constants/schoolOptions";
import { GENDERS } from "../../constants/students";
import { DEFAULT_FIELD_RULES, type CustomFieldDef, type FieldRules } from "../../constants/studentFields";
import type { AcademicStructure, ClassItem, ExportColumn, ImportMatch, SeatsRaised } from "../../types";
import {
  ADMISSION_NUMBER_MESSAGE,
  alreadyOf,
  assignColumn,
  autoMap,
  columnChoices,
  columnsToAdd,
  crossCheck,
  emptyMapping,
  fieldsByColumn,
  fieldsOf,
  fileProblem,
  headerKey,
  joinNames,
  labelOf,
  lookAlikes,
  maskDayInput,
  matchInputOf,
  matchNoteOf,
  matchProblemOf,
  matchClass,
  mergeSeatsRaised,
  overSeats,
  rowsToMove,
  inSection,
  placeInSections,
  normaliseBloodGroup,
  normaliseCategory,
  normaliseDay,
  normaliseDisability,
  normaliseGender,
  normaliseMobile,
  normaliseReligion,
  normaliseState,
  normaliseYesNo,
  ownColumnsOf,
  prepareRow,
  problemOf,
  problemsCsv,
  takenNameNote,
  targetLabel,
  typedTableFields,
  usableTarget,
  type OwnColumn,
} from "../studentImport";

// ---- A school: pre-primary classes, Class 1 (no sections), Class 5 (A, B), Class 6 (A), Class 10 and 11 -----------------------

const klass = (id: string, name: string, order: number, sections: string[] = []): ClassItem => ({
  id,
  name,
  order,
  departmentId: null,
  capacity: null,
  sections: sections.map((s) => ({ id: `${id}-${s}`, classId: id, name: s, capacity: 40, room: null })),
});
const CLASSES: ClassItem[] = [
  klass("nur", "Nursery", 1),
  klass("lkg", "LKG", 2),
  klass("ukg", "UKG", 3),
  klass("c1", "Class 1", 4),
  klass("c5", "Class 5", 8, ["A", "B"]),
  klass("c6", "Class 6", 9, ["A"]),
  klass("c10", "Class 10", 13),
  // Class 11 as a whole (from before streams) takes no student; its streams are classes of their own.
  klass("c11", "Class 11", 14),
  klass("c11s", "Class 11 Science", 15, ["A", "B"]),
  klass("c11c", "Class 11 Commerce", 16),
  klass("c12s", "Class 12 Science", 17),
];
const STRUCTURE: AcademicStructure = {
  academicYear: { id: "y1", name: "2026-2027" },
  settings: { sectionDetailsRequired: false },
  departments: [],
  classes: CLASSES,
  totals: { departments: 0, classes: CLASSES.length, sections: 3, seats: 120 },
};

// ---- A school's own sheet, as schools keep them ------------------------------------------------------------------------------

const HEADERS = ["S.No", "Adm No", "Student Name", "Class", "Sec", "Gender", "DOB", "Father Name", "Mobile No", "Mother Name", "Address", "Village", "Pin", "Blood Group", "State", "Previous School"];
/** The columns of the address and the previous school, for a file that has them (the others have them added empty when it opens). */
const ADDRESS_COLUMNS = ["Address", "Village", "State", "Pin", "Previous School"];
type Title = (typeof HEADERS)[number];
/** One row of the sheet: the cells named by their titles, the rest empty. */
const sheetRow = (row: number, values: Partial<Record<Title, string>>, headers: readonly string[] = HEADERS) => ({ row, cells: headers.map((h) => values[h] ?? "") });
const AARAV: Partial<Record<Title, string>> = {
  "S.No": "1",
  "Adm No": "2019/45",
  "Student Name": "Aarav Kumar Sharma",
  Class: "V",
  Sec: "a",
  Gender: "M",
  DOB: "14-05-2016",
  "Father Name": "Ramesh Sharma",
  "Mobile No": "+91 98765 43210",
  "Mother Name": "Sunita Sharma",
  Address: "12 MG Road",
  Village: "Bhopal",
  Pin: "462 001",
  "Blood Group": "B +ve",
  State: "MP",
  "Previous School": "Little Flower School",
};
const MAPPING = autoMap(HEADERS);
const prepare = (values: Partial<Record<Title, string>>, row = 4) => prepareRow(sheetRow(row, values), MAPPING, STRUCTURE);
/** The boxes a row is told about by a cell: what stops it (name, class) and the gaps that do not (everything else). */
const problemFor = (p: ReturnType<typeof prepare>, field: string) => [...p.problems, ...p.gaps].filter((x) => x.fields.includes(field));

// ---- The school's own fields -------------------------------------------------------------------------------------------------

const HOUSE: CustomFieldDef = { key: "c_house1", label: "Club", type: "choice", options: ["Red", "Blue"], mode: "required" };
const BUS: CustomFieldDef = { key: "c_bus001", label: "Bus pass no.", type: "text", options: [], mode: "optional" };
const FEE: CustomFieldDef = { key: "c_fee001", label: "Fee paid", type: "yesNo", options: [], mode: "optional" };
const HEIGHT: CustomFieldDef = { key: "c_hgt001", label: "Height (cm)", type: "number", options: [], mode: "optional" };
const JOINED: CustomFieldDef = { key: "c_join01", label: "Hostel from", type: "date", options: [], mode: "optional" };
const ROUTE: CustomFieldDef = { key: "c_route1", label: "Route", type: "text", options: [], mode: "optional" };

describe("column titles", () => {
  it("are compared without case, spaces, punctuation or the * of a needed column", () => {
    expect(headerKey("Father's Mobile *")).toBe("fathersmobile");
    expect(headerKey("  D.O.B. ")).toBe("dob");
    expect(headerKey("Aadhar No")).toBe("aadharno");
  });
});

describe("values are read as a person writes them", () => {
  it("days: day first as in India, any separator, two-digit years, month names, ISO, Excel day numbers", () => {
    expect(normaliseDay("14-05-2016")).toBe("2016-05-14");
    expect(normaliseDay("14/5/16")).toBe("2016-05-14");
    expect(normaliseDay("14.05.2016")).toBe("2016-05-14");
    expect(normaliseDay("2016-05-14")).toBe("2016-05-14");
    expect(normaliseDay("2016/5/14")).toBe("2016-05-14");
    expect(normaliseDay("14 May 2016")).toBe("2016-05-14");
    expect(normaliseDay("14-may-2016")).toBe("2016-05-14");
    expect(normaliseDay("01-01-25")).toBe("2025-01-01");
    expect(normaliseDay("01-01-95")).toBe("1995-01-01");
    // A sheet set to US dates: the second number cannot be a month.
    expect(normaliseDay("5/14/2016")).toBe("2016-05-14");
    // An Excel day number (a CSV saved from Excel).
    expect(normaliseDay("42504")).toBe("2016-05-14");
  });

  it("days that are not real are passed on as written, so the check can say so", () => {
    expect(normaliseDay("31-02-2015")).toBe("31-02-2015");
    expect(normaliseDay("someday")).toBe("someday");
    expect(normaliseDay("  ")).toBe("");
  });

  it("genders, mobiles, states, blood groups, categories, religions, disabilities and Yes / No", () => {
    expect(["m", "M", "boy", "Male"].map(normaliseGender)).toEqual(["Male", "Male", "Male", "Male"]);
    expect(["f", "Girl", "FEMALE"].map(normaliseGender)).toEqual(["Female", "Female", "Female"]);
    expect(normaliseGender("Other")).toBe("Other");
    expect(normaliseGender(" robot ")).toBe("robot");

    expect(normaliseMobile("+91 98765 43210")).toBe("9876543210");
    expect(normaliseMobile("919876543210")).toBe("9876543210");
    expect(normaliseMobile("09876543210")).toBe("9876543210");
    expect(normaliseMobile("9876543210.0")).toBe("9876543210");
    expect(normaliseMobile("98765-43210")).toBe("9876543210");
    expect(normaliseMobile("12345")).toBe("12345");

    expect(normaliseState("MP")).toBe("Madhya Pradesh");
    expect(normaliseState("m.p.")).toBe("Madhya Pradesh");
    expect(normaliseState("madhya pradesh")).toBe("Madhya Pradesh");
    expect(normaliseState("Orissa")).toBe("Odisha");
    expect(normaliseState("Jammu & Kashmir")).toBe("Jammu and Kashmir");
    expect(normaliseState("Narnia")).toBe("Narnia");

    expect(normaliseBloodGroup("B +ve")).toBe("B+");
    expect(normaliseBloodGroup("b positive")).toBe("B+");
    expect(normaliseBloodGroup("AB-ve")).toBe("AB-");
    expect(normaliseBloodGroup("o neg")).toBe("O-");
    expect(normaliseBloodGroup("Z+")).toBe("Z+");

    expect(normaliseCategory("gen")).toBe("General");
    expect(normaliseCategory("UR")).toBe("General");
    expect(normaliseCategory("obc")).toBe("OBC");

    expect(normaliseReligion("islam")).toBe("Muslim");
    expect(normaliseReligion("hindu")).toBe("Hindu");
    expect(normaliseDisability("nil")).toBe("None");
    expect(normaliseDisability("NA")).toBe("None");

    expect(["Yes", "y", "haan", "1", "TRUE", "Yes."].map(normaliseYesNo)).toEqual([true, true, true, true, true, true]);
    expect(["", "No", "n", "nahi", "0", "-"].map(normaliseYesNo)).toEqual([false, false, false, false, false, false]);
    expect(normaliseYesNo("maybe")).toBeNull();
  });

  it('reads "J&K", as forms write it, as Jammu and Kashmir', () => {
    expect(normaliseState("J&K")).toBe("Jammu and Kashmir");
    expect(normaliseState("J & K")).toBe("Jammu and Kashmir");
  });
});

describe("a name a new field of the school's own cannot take (the heading's list says so instead of offering it)", () => {
  const HOUSE: CustomFieldDef = { key: "c_house1", label: "Club", type: "choice", options: ["Red"], mode: "hidden" };

  it("Age is worked out from the date of birth, so it is not uploaded; the note says what to do instead", () => {
    for (const typed of ["Age", "age", "  AGE  "]) {
      const note = takenNameNote(typed, []);
      expect(note, typed).toContain("Age is worked out from the Date of birth, so it is not uploaded");
      expect(note, typed).toContain("another name");
    }
  });

  it("any other detail of the list is already a field of the school, whatever its case or spacing", () => {
    expect(takenNameNote("student  name", [])).toBe("“Student Name” is already one of your fields. Choose it from the list, or add yours under another name.");
    expect(takenNameNote("Religion", [])).toContain("“Religion” is already one of your fields");
    expect(takenNameNote("father's mobile", [])).toContain("“Father's Mobile” is already one of your fields");
  });

  it("one of the school's own fields too, even a switched-off one (the dialog would refuse it)", () => {
    expect(takenNameNote("club", [HOUSE])).toBe("“Club” is already one of your fields. Choose it from the list, or add yours under another name.");
  });

  it("a name that is free has no note, and neither has an empty one", () => {
    for (const typed of ["Age in file", "Locker No", "Club no", "", "   "]) expect(takenNameNote(typed, [HOUSE]), typed).toBeNull();
  });
});

describe("a day typed in a table box puts its dashes in by itself", () => {
  it("digits become DD-MM-YYYY as they are typed", () => {
    expect(maskDayInput("15031998")).toBe("15-03-1998");
    expect(maskDayInput("1")).toBe("1");
    expect(maskDayInput("15")).toBe("15");
    expect(maskDayInput("150")).toBe("15-0");
    expect(maskDayInput("15031")).toBe("15-03-1");
    // Nothing after the year's four digits.
    expect(maskDayInput("150319981")).toBe("15-03-1998");
  });

  it("a dash typed or left behind by the mask does not break it (typing on, or deleting back)", () => {
    expect(maskDayInput("15-0")).toBe("15-0");
    expect(maskDayInput("15-031998")).toBe("15-03-1998");
    expect(maskDayInput("15-")).toBe("15");
    expect(maskDayInput("15-03-")).toBe("15-03");
  });

  it("leaves alone what the person writes in their own way: other separators, one-digit days, letters, an empty box", () => {
    for (const own of ["", "1-5-2016", "14/05/2016", "14.05.2016", "14 May 2016", "2016-05-14", "abc", "1/5"]) expect(maskDayInput(own), own).toBe(own);
  });
});

describe("a class of the file is matched to a class of the school", () => {
  it('by its number in any spelling: "V", "5th", "Std 5", "Class-5", "X", "XI"', () => {
    for (const value of ["V", "5th", "Std 5", "Class-5", "class 5", "5", "Grade 5"]) expect(matchClass(value, CLASSES), value).toEqual({ classId: "c5", sectionId: null });
    expect(matchClass("X", CLASSES)?.classId).toBe("c10");
    expect(matchClass("10th", CLASSES)?.classId).toBe("c10");
    expect(matchClass("XI", CLASSES)?.classId).toBe("c11");
    expect(matchClass("I", CLASSES)?.classId).toBe("c1");
  });

  it("pre-primary classes by their usual names", () => {
    expect(matchClass("KG 1", CLASSES)?.classId).toBe("lkg");
    expect(matchClass("Jr KG", CLASSES)?.classId).toBe("lkg");
    expect(matchClass("U.K.G.", CLASSES)?.classId).toBe("ukg");
    expect(matchClass("nur", CLASSES)?.classId).toBe("nur");
  });

  it('with the section in the same cell: "5-A", "V B", "Class 5A"', () => {
    expect(matchClass("5-A", CLASSES)).toEqual({ classId: "c5", sectionId: "c5-A" });
    expect(matchClass("V B", CLASSES)).toEqual({ classId: "c5", sectionId: "c5-B" });
    expect(matchClass("Class 5A", CLASSES)).toEqual({ classId: "c5", sectionId: "c5-A" });
  });

  it("is nothing for a class the school does not have", () => {
    expect(matchClass("Class 9", CLASSES)).toBeNull();
    expect(matchClass("Play group", CLASSES)).toBeNull();
    expect(matchClass("", CLASSES)).toBeNull();
  });

  it('keeps the class when only the section in the cell is not one of its sections ("5-C"): the class is right', () => {
    expect(matchClass("5-C", CLASSES)).toEqual({ classId: "c5", sectionId: null, unknownSection: "C" });
    expect(matchClass("Class 1 A", CLASSES)).toEqual({ classId: "c1", sectionId: null, unknownSection: "A" });
  });

  it('reads an ordinal written apart ("5 th") and a trailing "Std" as part of the class, not as a section', () => {
    expect(matchClass("5 th", CLASSES)).toEqual({ classId: "c5", sectionId: null });
    expect(matchClass("1 st", CLASSES)).toEqual({ classId: "c1", sectionId: null });
    expect(matchClass("5th Std", CLASSES)).toEqual({ classId: "c5", sectionId: null });
    expect(matchClass("V Standard", CLASSES)).toEqual({ classId: "c5", sectionId: null });
    expect(matchClass("5th Std B", CLASSES)).toEqual({ classId: "c5", sectionId: "c5-B" });
  });
});

describe("the columns of a file are recognised by their titles", () => {
  it("a school's own sheet: every usual title, the whole name in one column, an unknown column left out", () => {
    expect(MAPPING).toMatchObject({
      admissionNumber: 1,
      fullName: 2,
      firstName: null,
      lastName: null,
      className: 3,
      sectionName: 4,
      gender: 5,
      dateOfBirth: 6,
      fatherName: 7,
      fatherMobile: 8,
      motherName: 9,
      address: 10,
      city: 11,
      pincode: 12,
      bloodGroup: 13,
      state: 14,
      previousSchool: 15,
    });
    expect(fieldsByColumn(MAPPING, HEADERS.length)[0]).toBeNull();
  });

  it("the office form number is its own column: Form No., Form Number and Application No. all land on it, and SR / Scholar no. stays apart", () => {
    const mapping = autoMap(["Name", "Class", "Form No.", "SR / Scholar no."]);
    expect(mapping.formNumber).toBe(2);
    expect(mapping.srNumber).toBe(3);
    expect(autoMap(["Name", "Class", "Form Number"]).formNumber).toBe(2);
    expect(autoMap(["Name", "Class", "Application No."]).formNumber).toBe(2);
  });

  it("first and last name columns win over a whole-name column; a parent's own mobile over a plain Mobile", () => {
    const names = autoMap(["First Name", "Last Name", "Name"]);
    expect([names.firstName, names.lastName, names.fullName]).toEqual([0, 1, null]);
    const mobiles = autoMap(["Mobile", "Father's Mobile", "Mother's Mobile"]);
    expect([mobiles.fatherMobile, mobiles.motherMobile]).toEqual([1, 2]);
  });

  it("a House column is found by its title; a Group column is the stream's, never the house, even beside a Stream column", () => {
    for (const title of ["House", "House name", "School House"]) expect(autoMap(["Name", "Class", title]).house, title).toBe(2);
    const both = autoMap(["Name", "Class", "Stream", "Group"]);
    expect([both.stream, both.house]).toEqual([2, null]);
    expect(autoMap(["Name", "Class", "Group"]).house).toBeNull();
  });

  it("the school's export headings first, so a file it exported comes back as it is (the age is not read)", () => {
    const layout: ExportColumn[] = [
      { key: "studentName", heading: "Naam" },
      { key: "className", heading: "Kaksha" },
      { key: "fatherMobile", heading: "Contact" },
      { key: "age", heading: "Age" },
    ];
    const mapping = autoMap(["Naam", "Kaksha", "Contact", "Age"], layout);
    expect([mapping.fullName, mapping.className, mapping.fatherMobile]).toEqual([0, 1, 2]);
    expect(fieldsByColumn(mapping, 4)[3]).toBeNull();
  });

  it("a heading of one of the school's own fields stays that field, even when it is also a usual name (Route)", () => {
    const layout: ExportColumn[] = [
      { key: "studentName", heading: "Name" },
      { key: "className", heading: "Class" },
      { key: "c_route1", heading: "Route" },
    ];
    const headers = ["Name", "Class", "Route"];
    const mapping = autoMap(headers, layout);
    expect(mapping.transportRoute).toBeNull();
    const taken = new Set(fieldsByColumn(mapping, 3).flatMap((f, i) => (f ? [i] : [])));
    expect(ownColumnsOf(headers, [ROUTE], layout, taken)).toEqual({ c_route1: 2 });
  });

  it("a column holds one detail: giving it another lets the first go, and a detail moved to another column leaves its old one", () => {
    let mapping = assignColumn(emptyMapping(), 0, "city");
    mapping = assignColumn(mapping, 0, "state");
    expect([mapping.city, mapping.state]).toEqual([null, 0]);
    mapping = assignColumn(mapping, 3, "state");
    expect(mapping.state).toBe(3);
    expect(fieldsByColumn(mapping, 4)).toEqual([null, null, null, "state"]);
    expect(assignColumn(mapping, 3, null).state).toBeNull();
  });
});

describe("the school's own fields in a file", () => {
  it("are found by their name or by their heading in the school's export, once each, never in a column already read", () => {
    expect(ownColumnsOf(["Club", "Bus Pass No"], [HOUSE, BUS], [], new Set())).toEqual({ c_house1: 0, c_bus001: 1 });
    expect(ownColumnsOf(["School Club"], [HOUSE], [{ key: "c_house1", heading: "School Club" }], new Set())).toEqual({ c_house1: 0 });
    expect(ownColumnsOf(["Club"], [HOUSE], [], new Set([0]))).toEqual({});
    expect(ownColumnsOf(["Gender"], [HOUSE], [], new Set())).toEqual({});
  });
});

describe("the columns the table adds, empty, when a file lacks what every student needs", () => {
  it("gender, date of birth and a parent's name and mobile, for a file of names and classes (and nothing else: the rest is optional)", () => {
    const headers = ["Name", "Class"];
    expect(columnsToAdd(autoMap(headers), [], CLASSES)).toEqual(["gender", "dateOfBirth", "fatherName", "fatherMobile"]);
    expect(columnsToAdd(autoMap(headers), [], CLASSES)).toEqual(["gender", "dateOfBirth", "fatherName", "fatherMobile"]);
  });

  it("the missing half of a split name, and the class", () => {
    const headers = ["First Name", "Gender", "DOB", "Mobile"];
    expect(columnsToAdd(autoMap(headers), [], CLASSES)).toEqual(["lastName", "className", "fatherName"]);
  });

  it("no address, no previous school and no section column: an old register seldom holds them, so the file is not asked for them", () => {
    const headers = ["Name", "Class", "Gender", "DOB", "Father Name", "Mobile"];
    // The section is never asked of a file: a class with sections gets its students placed in them (placeInSections).
    expect(columnsToAdd(autoMap(headers), [], CLASSES)).toEqual([]);
  });

  it("nothing for a file that has every column", () => {
    expect(columnsToAdd(MAPPING, [], CLASSES)).toEqual([]);
  });
});

describe("one row of the file as an admission", () => {
  it("cleans every value, matches the class and section, makes the parents guardians, and has nothing to fix", () => {
    const p = prepare(AARAV);
    expect(p.problems).toEqual([]);
    expect(p.warnings).toEqual([]);
    expect(p).toMatchObject({ row: 4, name: "Aarav Kumar Sharma", classLabel: "Class 5A", parentLabel: "Ramesh Sharma · 9876543210", classId: "c5", sectionId: "c5-A" });
    expect(p.input.admissionNumber).toBe("2019/45");
    expect(p.input.student).toMatchObject({
      firstName: "Aarav Kumar",
      lastName: "Sharma",
      gender: "Male",
      dateOfBirth: "2016-05-14",
      classId: "c5",
      sectionId: "c5-A",
      bloodGroup: "B+",
      address: { line1: "12 MG Road", city: "Bhopal", pincode: "462001" },
      guardians: [
        { name: "Ramesh Sharma", relation: "Father", isPrimary: true, mobile: "9876543210" },
        { name: "Sunita Sharma", relation: "Mother", isPrimary: false },
      ],
    });
    expect(p.guardianSources).toEqual(["father", "mother"]);
  });

  it("never stops a row for what only the school wants (Aadhaar, the TC number, the occupation...): those are not checked here", () => {
    const p = prepare(AARAV);
    expect(p.problems).toEqual([]);
    const headers = [...HEADERS, "Aadhaar No", "TC No"];
    const odd = prepareRow(sheetRow(4, { ...AARAV, "Aadhaar No": "", "TC No": "" } as never, headers), autoMap(headers), STRUCTURE);
    expect(odd.problems).toEqual([]);
  });

  it("the address and the previous school are never a problem when empty (an old register seldom holds them): the row is ready, whatever the class", () => {
    expect(prepare({ ...AARAV, Address: "", Village: "", Pin: "", State: "" }).problems).toEqual([]);
    for (const klassName of ["Class 1", "Class 5", "Nursery", "LKG", "UKG"]) {
      const p = prepare({ ...AARAV, Class: klassName, Sec: klassName === "Class 5" ? "A" : "", Address: "", "Previous School": "" });
      expect(p.problems, klassName).toEqual([]);
    }
  });

  it("a detail that IS given is still checked and goes with the row: a PIN code of 5 digits is a gap (never a stop), a previous school is kept", () => {
    expect(prepare({ ...AARAV, Pin: "4620" }).problems).toEqual([]);
    expect(prepare({ ...AARAV, Pin: "4620" }).gaps).toEqual([{ label: "PIN code", message: "PIN code is 6 digits", fields: ["pincode"] }]);
    expect(prepare(AARAV).input.student.previousSchool).toMatchObject({ name: "Little Flower School" });
  });

  it("a row with only a name and a class is ready: everything else is a gap, and the server is sent no gender, birthday or parent", () => {
    const p = prepare({ "Student Name": "Riya Das", Class: "Class 1", Sec: "", Gender: "", DOB: "", "Father Name": "", "Mobile No": "", "Mother Name": "" });
    expect(p.problems).toEqual([]);
    expect(p.gaps.length).toBeGreaterThan(0);
    expect(p.input.student).toMatchObject({ firstName: "Riya", lastName: "Das" });
    expect(p.input.student.guardians).toEqual([]);
  });

  it("a row with no name, or no class, is still stopped", () => {
    expect(problemFor(prepare({ ...AARAV, "Student Name": "" }), "fullName").length).toBeGreaterThan(0);
    expect(prepare({ ...AARAV, Class: "", Sec: "" }).problems.length).toBeGreaterThan(0);
  });

  it('a class the school does not have says so in the Class cell, once ("Class 9")', () => {
    const p = prepare({ ...AARAV, Class: "Class 9", Sec: "" });
    expect(problemFor(p, "className")).toEqual([{ label: "Class", message: 'Your school has no "Class 9": type one of your classes', fields: ["className"] }]);
    expect(p.classLabel).toBe("Class 9");
  });

  it("an empty class asks for one", () => {
    const p = prepare({ ...AARAV, Class: "", Sec: "" });
    expect(problemFor(p, "className")).toHaveLength(1);
    expect(p.classLabel).toBe("(no class)");
  });

  it("a class with sections and no section given is no problem: the row waits to be placed in one of them", () => {
    const p = prepare({ ...AARAV, Class: "6", Sec: "" });
    expect(p.problems).toEqual([]);
    expect(p.warnings).toEqual([]);
    expect(p.classId).toBe("c6");
    expect(p.sectionId).toBeNull();
    expect(p.autoSection).toEqual({ word: "" });
  });

  it("a section that is not the class's is no problem either: the row waits to be placed, and the word of the file is kept to say so", () => {
    const p = prepare({ ...AARAV, Class: "5", Sec: "C" });
    expect(p.problems).toEqual([]);
    expect(p.sectionId).toBeNull();
    expect(p.autoSection).toEqual({ word: "C" });
  });

  it('a section in the class cell that is not the class\'s ("5-C") is the same: no problem, the class is right', () => {
    const p = prepare({ ...AARAV, Class: "5-C", Sec: "" });
    expect(p.problems).toEqual([]);
    expect(p.classId).toBe("c5");
    expect(p.autoSection).toEqual({ word: "C" });
  });

  it("a section of the class, in its own column or in the class cell, is used as written and nothing is left to place", () => {
    expect(prepare({ ...AARAV, Class: "5", Sec: "b" })).toMatchObject({ sectionId: "c5-B", autoSection: null });
    expect(prepare({ ...AARAV, Class: "5-A", Sec: "" })).toMatchObject({ sectionId: "c5-A", autoSection: null });
    // A class without sections has nothing to place.
    expect(prepare({ ...AARAV, Class: "Class 1", Sec: "" }).autoSection).toBeNull();
  });

  it("a section given for a class without sections is not used, and the row says so", () => {
    const fromColumn = prepare({ ...AARAV, Class: "Class 1", Sec: "A" });
    expect(fromColumn.problems).toEqual([]);
    expect(fromColumn.sectionId).toBeNull();
    expect(fromColumn.warnings).toEqual(["Class 1 has no sections: the section in the file (A) is not used."]);
    const fromCell = prepare({ ...AARAV, Class: "Class 1 A", Sec: "" });
    expect(fromCell.problems).toEqual([]);
    expect(fromCell.classId).toBe("c1");
    expect(fromCell.warnings).toEqual(["Class 1 has no sections: the section in the file (A) is not used."]);
  });

  it("a whole name of one word asks for the last name in the name cell only when the school made the last name mandatory (Manage fields)", () => {
    const withRules = (rules: FieldRules) => prepareRow(sheetRow(4, { ...AARAV, "Student Name": "Riya" }), MAPPING, STRUCTURE, [], null, { rules, custom: [] });
    // A new school: the last name is mandatory.
    expect(problemFor(withRules(DEFAULT_FIELD_RULES), "fullName")).toEqual([expect.objectContaining({ label: "Student name" })]);
    // 2026-12-22 (the owner): the school may choose not to need it; then one word is a whole name. Nor does a plain read ask.
    expect(problemFor(withRules({ ...DEFAULT_FIELD_RULES, lastName: "optional" }), "fullName")).toEqual([]);
    expect(problemFor(prepare({ ...AARAV, "Student Name": "Riya" }), "fullName")).toEqual([]);
  });

  it("takes an initial, a comma and a Master before a whole name", () => {
    const named = (name: string) => {
      const p = prepare({ ...AARAV, "Student Name": name });
      expect(problemFor(p, "fullName"), name).toEqual([]);
      return [p.input.student.firstName, p.input.student.lastName];
    };
    expect(named("R Sharma")).toEqual(["R", "Sharma"]);
    expect(named("Priya K")).toEqual(["Priya", "K"]);
    expect(named("Sharma, Riya")).toEqual(["Riya", "Sharma"]);
    expect(named("Master Rohan Das")).toEqual(["Rohan", "Das"]);
  });

  it("a day that is not real, a wrong mobile, a word that is no gender: each in its own cell", () => {
    const p = prepare({ ...AARAV, DOB: "31-02-2015", "Mobile No": "12345", Gender: "robot" });
    expect(problemFor(p, "dateOfBirth")).toHaveLength(1);
    expect(problemFor(p, "fatherMobile")).toEqual([expect.objectContaining({ label: "Father's mobile" })]);
    // The form's gender is a dropdown, so its check never sees a word like this: the table says what to write.
    expect(problemFor(p, "gender")).toEqual([{ label: "Gender", message: "Write Male, Female or Other", fields: ["gender"] }]);
  });

  it("a state, blood group or category that is not on the form's list is a problem here (the server would refuse the row)", () => {
    const headers = [...HEADERS, "Category"];
    const mapping = autoMap(headers);
    const p = prepareRow(sheetRow(4, { ...AARAV, State: "Narnia", "Blood Group": "Z+", Category: "Rich" } as never, headers), mapping, STRUCTURE);
    expect(problemFor(p, "state")).toEqual([{ label: "State", message: "Choose a state from the list", fields: ["state"] }]);
    expect(problemFor(p, "bloodGroup")).toEqual([{ label: "Blood group", message: "Choose a blood group from the list", fields: ["bloodGroup"] }]);
    expect(problemFor(p, "category")).toEqual([{ label: "Category", message: "Choose a category from the list", fields: ["category"] }]);
    // Written the usual ways, they are fine.
    const fine = prepareRow(sheetRow(4, { ...AARAV, State: "MP", "Blood Group": "o +ve", Category: "gen" } as never, headers), mapping, STRUCTURE);
    expect(fine.problems).toEqual([]);
    expect(fine.input.student).toMatchObject({ address: { state: "Madhya Pradesh" }, bloodGroup: "O+", category: "General" });
  });

  it("a row without any parent asks for one with a mobile number", () => {
    const p = prepare({ ...AARAV, "Father Name": "", "Mobile No": "", "Mother Name": "" });
    expect(p.problems).toEqual([]);
    expect(p.gaps).toContainEqual(expect.objectContaining({ label: "Parents", message: "Add at least one parent with a mobile number" }));
  });

  it("a guardian written down as a second Father (or Mother) is a problem in the Guardian's relation cell: a child has one of each", () => {
    const headers = ["Student Name", "Class", "Gender", "DOB", "Father Name", "Mobile No", "Mother Name", "Guardian Name", "Guardian Mobile", "Guardian Relation", ...ADDRESS_COLUMNS];
    const mapping = autoMap(headers);
    const base = { "Student Name": "Asha Verma", Class: "Class 1", Gender: "F", DOB: "14-05-2016", "Father Name": "Ravi Verma", "Mobile No": "9876543210", "Mother Name": "Sita Verma", "Guardian Name": "Mohan Verma", "Guardian Mobile": "9876543211", Address: "12 MG Road", Village: "Bhopal", State: "MP", Pin: "462001", "Previous School": "Little Flower School" };
    const prepareWith = (relation: string) => prepareRow(sheetRow(2, { ...base, "Guardian Relation": relation } as never, headers), mapping, STRUCTURE);
    expect(prepareWith("Father").gaps).toEqual([
      { label: "Guardian's relation", message: "A child has only one father: choose Guardian or Other for this one", fields: ["guardianRelation"] },
    ]);
    expect(prepareWith("mother").gaps).toEqual([
      { label: "Guardian's relation", message: "A child has only one mother: choose Guardian or Other for this one", fields: ["guardianRelation"] },
    ]);
    // An uncle, written as the guardian, or nothing at all (Guardian), is fine.
    expect(prepareWith("Guardian").gaps).toEqual([]);
    expect(prepareWith("").problems).toEqual([]);
    expect(prepareWith("Uncle").problems).toEqual([]);
  });

  it("the first parent with a 10-digit mobile is the primary contact and gets the email", () => {
    const headers = ["Student Name", "Class", "Gender", "DOB", "Father Name", "Mother Name", "Mother Mobile", "Email", ...ADDRESS_COLUMNS];
    const mapping = autoMap(headers);
    const p = prepareRow(
      sheetRow(
        2,
        { "Student Name": "Asha Verma", Class: "Class 1", Gender: "F", DOB: "14-05-2016", "Father Name": "Ravi Verma", "Mother Name": "Sita Verma", "Mother Mobile": "9876543211", Email: "sita@example.com", Address: "12 MG Road", Village: "Bhopal", State: "MP", Pin: "462001", "Previous School": "Little Flower School" } as never,
        headers
      ),
      mapping,
      STRUCTURE
    );
    expect(p.problems).toEqual([]);
    expect(p.input.student.guardians).toMatchObject([
      { name: "Ravi Verma", relation: "Father", isPrimary: false },
      { name: "Sita Verma", relation: "Mother", isPrimary: true, mobile: "9876543211", email: "sita@example.com" },
    ]);
  });

  it("a parent's email typed with capital letters in the file is kept in small letters", () => {
    const headers = ["Student Name", "Class", "Gender", "DOB", "Father Name", "Father Mobile", "Email", ...ADDRESS_COLUMNS];
    const p = prepareRow(
      sheetRow(
        2,
        { "Student Name": "Asha Verma", Class: "Class 1", Gender: "F", DOB: "14-05-2016", "Father Name": "Ravi Verma", "Father Mobile": "9876543210", Email: "Ravi.Verma@Example.COM", Address: "12 MG Road", Village: "Bhopal", State: "MP", Pin: "462001", "Previous School": "Little Flower School" } as never,
        headers
      ),
      autoMap(headers),
      STRUCTURE
    );
    expect(p.input.student.guardians[0].email).toBe("ravi.verma@example.com");
  });

  it("an admission number, a religion, a Yes / No that cannot be read are problems with the form's words", () => {
    const headers = [...HEADERS, "Religion", "RTE"];
    const mapping = autoMap(headers);
    const p = prepareRow(sheetRow(4, { ...AARAV, "Adm No": "bad#1", Religion: "Pastafarian", RTE: "maybe" } as never, headers), mapping, STRUCTURE);
    expect(problemFor(p, "admissionNumber")).toEqual([{ label: "Admission no.", message: ADMISSION_NUMBER_MESSAGE, fields: ["admissionNumber"] }]);
    expect(problemFor(p, "religion")).toEqual([{ label: "Religion", message: "Choose a religion from the list", fields: ["religion"] }]);
    expect(problemFor(p, "rteSeat")).toEqual([{ label: "RTE seat", message: "Write Yes or No", fields: ["rteSeat"] }]);
  });

  describe("with the school's own fields", () => {
    const headers = [...HEADERS, "Club", "Bus pass", "Fee paid", "Height", "Hostel from"];
    const mapping = autoMap(headers);
    const own: OwnColumn[] = [HOUSE, BUS, FEE, HEIGHT, JOINED].map((field, i) => ({ field, column: HEADERS.length + i }));
    const withOwn = (values: Record<string, string>) => prepareRow(sheetRow(4, { ...AARAV, ...values } as never, headers), mapping, STRUCTURE, own);

    it("reads each by its kind: a choice in any case, Yes / No in any spelling, a number with commas, a day as written", () => {
      const p = withOwn({ Club: "red", "Bus pass": "  BP 12 ", "Fee paid": "haan", Height: "1,200", "Hostel from": "01-04-2026" });
      expect(p.problems).toEqual([]);
      expect(p.input.student.custom).toEqual({ c_house1: "Red", c_bus001: "BP 12", c_fee001: true, c_hgt001: 1200, c_join01: "2026-04-01" });
    });

    it("a value that does not fit is a problem in its own cell, named by the field", () => {
      const p = withOwn({ Club: "Purple", "Fee paid": "maybe", Height: "tall", "Hostel from": "31-02-2026" });
      expect(problemFor(p, "c_house1")).toEqual([{ label: "Club", message: "Choose the Club from the list", fields: ["c_house1"] }]);
      expect(problemFor(p, "c_fee001")).toEqual([{ label: "Fee paid", message: "Write Yes or No", fields: ["c_fee001"] }]);
      expect(problemFor(p, "c_hgt001")).toEqual([{ label: "Height (cm)", message: "Enter a number for Height (cm)", fields: ["c_hgt001"] }]);
      expect(problemFor(p, "c_join01")).toEqual([{ label: "Hostel from", message: "Choose a valid date for Hostel from", fields: ["c_join01"] }]);
    });

    it("an empty one is never a problem here, even a mandatory one (as with the school's other needs)", () => {
      const p = withOwn({});
      expect(p.problems).toEqual([]);
      expect(p.input.student.custom).toBeUndefined();
    });
  });
});

describe("Class 11 and 12 are put in a stream, never in the class as a whole", () => {
  const STREAM_HEADERS = [...HEADERS, "Stream"];
  const STREAM_MAPPING = autoMap(STREAM_HEADERS);
  /** A row of the file: the class cell, the stream and the section as the file has them. */
  const senior = (klassName: string, stream = "", sec = "", structure: AcademicStructure = STRUCTURE) =>
    prepareRow(sheetRow(4, { ...AARAV, Class: klassName, Stream: stream, Sec: sec }, STREAM_HEADERS), STREAM_MAPPING, structure);

  it("the Stream column is found by its title", () => {
    for (const title of ["Stream", "Group", "Faculty", "Subject Group"]) {
      const headers = ["Name", "Class", title];
      expect(autoMap(headers).stream, title).toBe(2);
    }
  });

  it("Class 11 and a stream: the stream's class is the student's class, whatever the case or the spacing", () => {
    for (const stream of ["Science", "science", "  SCIENCE "]) {
      const p = senior("11", stream);
      expect(p.problems, stream).toEqual([]);
      expect(p.classId).toBe("c11s");
      expect(p.input.student.classId).toBe("c11s");
    }
    expect(senior("Class 11", "Commerce")).toMatchObject({ classId: "c11c", classLabel: "Class 11 Commerce", problems: [] });
    expect(senior("XII", "Science")).toMatchObject({ classId: "c12s", problems: [] });
    // The start of a stream's name is enough when it is clear which one it is.
    expect(senior("11", "Sci").classId).toBe("c11s");
    expect(senior("11", "Com").classId).toBe("c11c");
  });

  it("the stream's own sections work as for any class: a section of the file, or one to be placed", () => {
    expect(senior("11", "Science", "B")).toMatchObject({ classId: "c11s", sectionId: "c11s-B", autoSection: null, problems: [] });
    expect(senior("11", "Science")).toMatchObject({ classId: "c11s", sectionId: null, autoSection: { word: "" }, problems: [] });
    // Commerce has no sections.
    expect(senior("11", "Commerce")).toMatchObject({ classId: "c11c", sectionId: null, autoSection: null, problems: [] });
  });

  it("the stream written in the class cell is read too: 11 Science, XI-Commerce, Class 12 Science", () => {
    expect(senior("11 Science").classId).toBe("c11s");
    expect(senior("XI-Commerce").classId).toBe("c11c");
    expect(senior("Class 12 Science").classId).toBe("c12s");
    expect(senior("11 Science A")).toMatchObject({ classId: "c11s", sectionId: "c11s-A", problems: [] });
  });

  it("no stream is a problem in the Stream box that names the streams the school has, and no class is chosen", () => {
    for (const klassName of ["11", "Class 11", "XI", "11th"]) {
      const p = senior(klassName);
      expect(p.problems, klassName).toEqual([{ label: "Stream", message: "Class 11 is taught in streams: type one of Science, Commerce", fields: ["stream"] }]);
      // Never the school's Class 11 as a whole.
      expect(p.classId, klassName).toBe("");
      expect(p.input.student.classId).toBe("");
    }
    expect(senior("12").problems).toEqual([{ label: "Stream", message: "Class 12 is taught in streams: type one of Science", fields: ["stream"] }]);
  });

  it("a stream the school does not have says so, in the box the word is in", () => {
    expect(senior("11", "Arts").problems).toEqual([{ label: "Stream", message: 'Class 11 has no stream "Arts": Science, Commerce', fields: ["stream"] }]);
    expect(senior("XI Arts").problems).toEqual([{ label: "Stream", message: 'Class 11 has no stream "Arts": Science, Commerce', fields: ["className"] }]);
    expect(senior("11", "Arts").classId).toBe("");
  });

  it("a school with no stream of that class says where to add them, and there is no box to fix it in", () => {
    const none: AcademicStructure = { ...STRUCTURE, classes: CLASSES.filter((c) => !c.name.startsWith("Class 12")) };
    expect(senior("12", "Science", "", none).problems).toEqual([
      { label: "Stream", message: "Class 12 is taught in streams, and your school has none yet: add them on the Classes page", fields: [] },
    ]);
  });

  it("a file with no Stream column gets one, empty, when a row names Class 11 or 12 without its stream", () => {
    const headers = ["Name", "Class", "Gender", "DOB", "Father Name", "Mobile"];
    const mapping = autoMap(headers);
    const row = (klassName: string) => ({ cells: ["Asha Verma", klassName, "F", "14-05-2016", "Ravi Verma", "9876543210"] });
    expect(columnsToAdd(mapping, [row("11")], CLASSES)).toEqual(["stream"]);
    expect(columnsToAdd(mapping, [row("Class 10"), row("XII")], CLASSES)).toEqual(["stream"]);
    // The stream is in the class cell, or the class is another one: nothing to add.
    expect(columnsToAdd(mapping, [row("11 Science"), row("Class 12 Science"), row("Class 10"), row("Class 5")], CLASSES)).toEqual([]);
    // The file has the column already.
    expect(columnsToAdd(autoMap([...headers, "Stream"]), [row("11")], CLASSES)).toEqual([]);
  });

  it("the Stream column offers the school's streams", () => {
    const choice = columnChoices(["stream"], [], STRUCTURE)[0];
    expect(choice).toMatchObject({ value: "stream", label: "Stream" });
    expect(choice.list).toEqual(["Science", "Commerce"]);
  });
});

describe("a row with no section is placed in one of its class's sections (never an error)", () => {
  const ROLL_HEADERS = [...HEADERS, "Roll No"];
  const ROLL_MAPPING = autoMap(ROLL_HEADERS);
  /** A row of Class 5 (A, B) as the file has it: the section and the roll number as given (empty when the file has none). */
  const five = (row: number, sec = "", roll = "", klassName = "5") =>
    prepareRow(sheetRow(row, { ...AARAV, Class: klassName, Sec: sec, "Roll No": roll }, ROLL_HEADERS), ROLL_MAPPING, STRUCTURE);
  const where = (rows: ReturnType<typeof five>[]) => rows.map((r) => r.sectionId);
  const NONE: { sectionId: string; enrolled: number }[] = [];

  it("shares the students between the sections, one after the other, A first", () => {
    const placed = placeInSections([five(4), five(5), five(6), five(7)], CLASSES, NONE);
    expect(where(placed)).toEqual(["c5-A", "c5-B", "c5-A", "c5-B"]);
    expect(placed[0].classLabel).toBe("Class 5A");
    expect(placed[1].input.student.sectionId).toBe("c5-B");
    expect(placed[0].problems).toEqual([]);
  });

  it("counts the students a section already has, so the emptier one is filled first", () => {
    const loads = [{ sectionId: "c5-A", enrolled: 3 }, { sectionId: "c5-B", enrolled: 0 }];
    expect(where(placeInSections([five(4), five(5), five(6), five(7)], CLASSES, loads))).toEqual(["c5-B", "c5-B", "c5-B", "c5-A"]);
  });

  it("counts the rows of the same file that name their section", () => {
    const rows = [five(4, "A"), five(5, "A"), five(6), five(7), five(8)];
    expect(where(placeInSections(rows, CLASSES, NONE))).toEqual(["c5-A", "c5-A", "c5-B", "c5-B", "c5-A"]);
  });

  it("leaves a full section alone while another has seats", () => {
    const loads = [{ sectionId: "c5-A", enrolled: 40 }];
    expect(where(placeInSections([five(4), five(5), five(6)], CLASSES, loads))).toEqual(["c5-B", "c5-B", "c5-B"]);
  });

  it("when every section is full the students still get the emptiest one (the page then asks about the seats)", () => {
    const loads = [{ sectionId: "c5-A", enrolled: 40 }, { sectionId: "c5-B", enrolled: 41 }];
    expect(where(placeInSections([five(4)], CLASSES, loads))).toEqual(["c5-A"]);
  });

  it("puts a student in the section where the roll number is still free", () => {
    // A has two students (rolls 5, 6), B has one with roll 1: by numbers the next goes to B, but B has roll 1.
    const rows = [five(4, "A", "5"), five(5, "A", "6"), five(6, "B", "1"), five(7, "", "1")];
    expect(where(placeInSections(rows, CLASSES, NONE)).at(-1)).toBe("c5-A");
    // No roll number given: the emptier section as always.
    const plain = [five(4, "A", "5"), five(5, "A", "6"), five(6, "B", "1"), five(7)];
    expect(where(placeInSections(plain, CLASSES, NONE)).at(-1)).toBe("c5-B");
  });

  it("says in the row which section the file named that the class does not have", () => {
    const [odd, blank] = placeInSections([five(4, "C"), five(5, "", "", "5-D")], CLASSES, NONE);
    expect(odd.sectionId).toBe("c5-A");
    expect(odd.warnings).toEqual(['Class 5 has no section "C": the student goes to section A.']);
    expect(blank.sectionId).toBe("c5-B");
    expect(blank.warnings).toEqual(['Class 5 has no section "D": the student goes to section B.']);
    // A row with no section at all is not a problem and carries no note: the table shows where it goes.
    expect(placeInSections([five(6)], CLASSES, NONE)[0].warnings).toEqual([]);
  });

  it("does not touch a row that is skipped (blank, or a student the school already has) and gives it no seat", () => {
    const rows = [five(4), five(5), five(6)];
    const placed = placeInSections(rows, CLASSES, NONE, (row) => row === 4);
    expect(placed[0]).toBe(rows[0]);
    expect(where(placed)).toEqual([null, "c5-A", "c5-B"]);
  });

  it("does not touch a row that has its section, a class without sections, or a class the school does not have", () => {
    const rows = [five(4, "B"), five(5, "", "", "Class 1"), five(6, "", "", "Class 9")];
    const placed = placeInSections(rows, CLASSES, NONE);
    expect(placed).toEqual(rows);
  });
});

describe("the same child twice in one file: the same name and the same father", () => {
  const headers = [...HEADERS];
  const mapping = autoMap(headers);
  const make = (row: number, values: Record<string, string>) => prepareRow(sheetRow(row, { ...AARAV, "Adm No": "", ...values } as never, headers), mapping, STRUCTURE);

  it("says the later row is the same student, even with no birthday, another class or another mobile, and ignores spaces and capitals", () => {
    const found = crossCheck([
      make(4, { DOB: "" }),
      make(5, { DOB: "", Class: "IV", "Mobile No": "9000000000", "Father Name": "  ramesh   SHARMA " }),
    ]);
    expect(found.get(4)).toBeUndefined();
    expect(found.get(5)).toEqual([{ label: "Row", message: "The same student as row 4: the same name and the same father", fields: [] }]);
  });

  it("keeps two children of the same name apart when they have no birthday and no mobile but another father", () => {
    const bare = { DOB: "", "Mobile No": "" };
    expect(crossCheck([make(4, { ...bare }), make(5, { ...bare, "Father Name": "Anil Sharma" })]).size).toBe(0);
  });

  it("still takes two rows with the same name and nothing else to tell them by (no father, no birthday, no mobile) in the same class as one child", () => {
    const bare = { DOB: "", "Mobile No": "", "Father Name": "" };
    expect(crossCheck([make(4, { ...bare }), make(5, { ...bare })]).get(5)).toEqual([{ label: "Row", message: "The same student as row 4", fields: [] }]);
    expect(crossCheck([make(4, { ...bare }), make(5, { ...bare, Class: "IV" })]).size).toBe(0);
  });

  it("keeps two children of the same name apart when their fathers, or their birthdays, are not the same", () => {
    expect(crossCheck([make(4, { DOB: "" }), make(5, { DOB: "", "Father Name": "Anil Sharma", "Mobile No": "9000000000" })]).size).toBe(0);
    expect(crossCheck([make(4, {}), make(5, { DOB: "01-02-2019", Class: "II", "Mobile No": "9000000000" })]).size).toBe(0);
  });
});

describe("what only the whole file shows", () => {
  it("the same student twice, an admission number twice, a roll number twice in one section", () => {
    const headers = [...HEADERS, "Roll No"];
    const mapping = autoMap(headers);
    const make = (row: number, values: Record<string, string>) => prepareRow(sheetRow(row, { ...AARAV, ...values } as never, headers), mapping, STRUCTURE);
    const found = crossCheck([
      make(4, { "Roll No": "7" }),
      make(5, { "Roll No": "8" }),
      make(6, { "Student Name": "Kabir Verma", "Adm No": "2019/45", "Mobile No": "9811122233", "Roll No": "9" }),
      make(7, { "Student Name": "Neel Verma", "Adm No": "2019/47", "Mobile No": "9811122234", "Roll No": "7" }),
      make(8, { "Student Name": "Ira Verma", "Adm No": "2019/48", "Mobile No": "9811122235", Sec: "B", "Roll No": "7" }),
    ]);
    expect(found.get(5)).toEqual([{ label: "Row", message: "The same student as row 4", fields: [] }]);
    expect(found.get(6)).toEqual([{ label: "Admission no.", message: "Admission number 2019/45 is also on row 4", fields: ["admissionNumber"] }]);
    expect(found.get(7)).toEqual([{ label: "Roll no.", message: "Roll number 7 is also on row 4", fields: ["rollNumber"] }]);
    // Roll number 7 of another section is another seat.
    expect(found.has(8)).toBe(false);
    expect(found.has(4)).toBe(false);
  });

  it("the same Aadhaar number twice (one child, one number); the same student twice is said once, as the same student", () => {
    const headers = [...HEADERS, "Aadhaar No"];
    const mapping = autoMap(headers);
    const make = (row: number, values: Record<string, string>) => prepareRow(sheetRow(row, { ...AARAV, ...values } as never, headers), mapping, STRUCTURE);
    const other = { "Student Name": "Kabir Verma", "Adm No": "2019/46", "Mobile No": "9811122233" };
    const found = crossCheck([make(4, { "Aadhaar No": "2345 6789 0124" }), make(5, { ...other, "Aadhaar No": "234567890124" })]);
    expect(found.get(5)).toEqual([{ label: "Aadhaar no.", message: "Aadhaar number 234567890124 is also on row 4", fields: ["aadhaarNumber"] }]);
    const again = crossCheck([make(4, { "Aadhaar No": "234567890124" }), make(5, { "Aadhaar No": "234567890124" })]);
    expect(again.get(5)).toEqual([{ label: "Row", message: "The same student as row 4", fields: [] }]);
  });
});

describe("a file against the students the school already has", () => {
  const headers = [...HEADERS, "Aadhaar No"];
  const mapping = autoMap(headers);
  const make = (row: number, values: Record<string, string>) => prepareRow(sheetRow(row, { ...AARAV, ...values } as never, headers), mapping, STRUCTURE);
  const meets = (kind: ImportMatch["kind"], over: Partial<ImportMatch["student"]> = {}): ImportMatch => ({
    row: 4,
    kind,
    student: { id: "s1", name: "Aarav Sharma", admissionNumber: "2019/45", dateOfBirth: "2016-05-14", className: "Class 5", sectionName: "A", sectionCount: 1, inactive: false, ...over },
  });

  it("asks only about what tells one child from another: the name, the birthday, the parent's mobile, the school's number, the Aadhaar number", () => {
    const p = make(4, { "Aadhaar No": "2345 6789 0124" });
    expect(matchInputOf([p])).toEqual([
      { row: 4, firstName: "Aarav Kumar", lastName: "Sharma", dateOfBirth: "2016-05-14", fatherName: "Ramesh Sharma", mobile: "9876543210", admissionNumber: "2019/45", aadhaarNumber: "234567890124" },
    ]);
  });

  it("leaves out what a row does not have (no number, no Aadhaar, no mobile)", () => {
    const p = make(4, { "Adm No": "", "Mobile No": "", "Aadhaar No": "" });
    expect(matchInputOf([p])).toEqual([{ row: 4, firstName: "Aarav Kumar", lastName: "Sharma", dateOfBirth: "2016-05-14", fatherName: "Ramesh Sharma" }]);
  });

  it("does not ask about a row with no name, or with neither a real birthday nor a father's name: nobody can be matched on it", () => {
    const bare = { "Father Name": "", "Mobile No": "" };
    expect(matchInputOf([make(4, { "Student Name": "" }), make(5, { DOB: "31-02-2016", ...bare }), make(6, { DOB: "", ...bare }), make(7, { "Student Name": "Asha", DOB: "", ...bare })])).toEqual([]);
  });

  it("asks about a row with a name and a father but no birthday (and no last name): the same name and the same father is the same child", () => {
    expect(matchInputOf([make(4, { DOB: "" }), make(5, { "Student Name": "Asha", DOB: "" })])).toEqual([
      { row: 4, firstName: "Aarav Kumar", lastName: "Sharma", fatherName: "Ramesh Sharma", mobile: "9876543210", admissionNumber: "2019/45" },
      { row: 5, firstName: "Asha", lastName: "", fatherName: "Ramesh Sharma", mobile: "9876543210", admissionNumber: "2019/45" },
    ]);
  });

  it("says, for a student already in the school, who they are and where", () => {
    expect(alreadyOf(meets("same"))).toEqual({ label: "Already in your school", detail: "Aarav Sharma · 2019/45 · Class 5" });
    expect(alreadyOf(meets("same", { sectionName: null }))).toEqual({ label: "Already in your school", detail: "Aarav Sharma · 2019/45 · Class 5" });
    expect(alreadyOf(meets("same", { className: null, sectionName: null })).detail).toBe("Aarav Sharma · 2019/45 · No class this year");
    // An inactive student is made active again, never admitted twice.
    expect(alreadyOf(meets("same", { inactive: true }))).toEqual({
      label: "Already in your school, inactive",
      detail: "Aarav Sharma · 2019/45 · Class 5. Make them active again instead of admitting them twice",
    });
  });

  it("the number or the Aadhaar number of ANOTHER child is a problem in its own box, and says whose it is", () => {
    expect(matchProblemOf(meets("number"))).toEqual({ label: "Admission no.", message: "Admission number 2019/45 is already Aarav Sharma's (Class 5)", fields: ["admissionNumber"] });
    expect(matchProblemOf(meets("aadhaar"))).toEqual({ label: "Aadhaar no.", message: "This Aadhaar number is already Aarav Sharma's (2019/45, Class 5)", fields: ["aadhaarNumber"] });
    expect(matchProblemOf(meets("number", { inactive: true }))?.message).toBe("Admission number 2019/45 is already Aarav Sharma's (Class 5), who is inactive");
    expect(matchProblemOf(meets("same"))).toBeNull();
    expect(matchProblemOf(meets("maybe"))).toBeNull();
  });

  it("a maybe is a note and not a problem: the row is still uploaded unless the person changes it", () => {
    expect(matchNoteOf(meets("maybe"))).toBe(
      "Maybe the same student as Aarav Sharma (2019/45, Class 5): the same name and date of birth, but not the same parent's mobile number. Uploaded as a new student unless you change this row."
    );
    expect(matchNoteOf(meets("same"))).toBeNull();
    expect(matchNoteOf(meets("number"))).toBeNull();
  });

  it("the same name and birthday twice in the file with another parent's mobile: a maybe on the later row; twins and a different child are not", () => {
    const rows = [
      make(4, {}),
      make(5, { "Mobile No": "9811122233", "Adm No": "2019/46" }),
      // Twins: the same birthday and parent, another name.
      make(6, { "Student Name": "Esha Kumar Sharma", "Adm No": "2019/47" }),
      // The same name, another birthday.
      make(7, { DOB: "01-01-2014", "Adm No": "2019/48", "Mobile No": "9811122234" }),
    ];
    expect([...lookAlikes(rows)]).toEqual([[5, "Maybe the same student as row 4: the same name and date of birth, but not the same parent's mobile number"]]);
  });

  it("the same student twice (the same mobile too) is not a maybe: crossCheck says it is the same student", () => {
    expect([...lookAlikes([make(4, {}), make(5, { "Adm No": "2019/46" })])]).toEqual([]);
  });
});

describe("a problem named by the server's path is shown in the column the person fixes it in", () => {
  it("names the parent by the column it came from, the whole name, the section, the row", () => {
    expect(fieldsOf("guardians.1.mobile", ["father", "mother"], false)).toEqual(["motherMobile"]);
    expect(labelOf("guardians.1.mobile", ["father", "mother"], false)).toBe("Mother's mobile");
    expect(labelOf("guardians.0.name", ["guardian"], false)).toBe("Guardian's name");
    expect(fieldsOf("firstName", [], true)).toEqual(["fullName"]);
    expect(labelOf("lastName", [], true)).toBe("Student name");
    expect(labelOf("lastName", [], false)).toBe("Last name");
    expect(fieldsOf("sectionId", [], false)).toEqual(["sectionName"]);
    expect(labelOf("guardians", [], false)).toBe("Parents");
    expect(labelOf("", [], false)).toBe("Row");
    expect(problemOf("address.city", "Enter the city", [], false)).toEqual({ label: "City", message: "Enter the city", fields: ["city"] });
    expect(labelOf("something.else", [], false)).toBe("something.else");
  });
});

describe("what the table offers", () => {
  it('the "+" column: each detail with the box its one value needs, then the school\'s own fields', () => {
    const choices = columnChoices(["state", "gender", "className", "rteSeat", "dateOfBirth", "address"], [HOUSE, FEE, JOINED], STRUCTURE);
    const by = Object.fromEntries(choices.map((c) => [c.value, c]));
    expect(by.state.list).toEqual(STATES);
    expect(by.gender.list).toEqual(GENDERS);
    expect(by.className.list).toEqual(CLASSES.map((c) => c.name));
    expect(by.rteSeat.list).toEqual(["Yes", "No"]);
    expect(by.dateOfBirth).toMatchObject({ label: "Date of birth", date: true, list: undefined });
    expect(by.address).toMatchObject({ label: "Address", date: false, list: undefined });
    expect(by.c_house1).toMatchObject({ label: "Club (your own)", list: ["Red", "Blue"] });
    expect(by.c_fee001.list).toEqual(["Yes", "No"]);
    expect(by.c_join01.date).toBe(true);
    expect(choices.map((c) => c.value).slice(-3)).toEqual(["c_house1", "c_fee001", "c_join01"]);
  });

  it("the typed table: the usual columns and every detail the school needs, never what it does not ask, never the whole name", () => {
    const keys = (rules: FieldRules) => typedTableFields(rules).map((f) => f.key);
    const usual = keys(DEFAULT_FIELD_RULES);
    expect(usual).not.toContain("fullName");
    expect(usual).toEqual(expect.arrayContaining(["firstName", "lastName", "gender", "dateOfBirth", "className", "sectionName", "fatherMobile"]));
    expect(usual).toContain("aadhaarNumber");
    expect(usual).not.toContain("religion");
    expect(keys({ ...DEFAULT_FIELD_RULES, religion: "required" })).toContain("religion");
    expect(keys({ ...DEFAULT_FIELD_RULES, bloodGroup: "hidden" })).not.toContain("bloodGroup");
  });
});

describe("files", () => {
  it("the rows to fix as a CSV Excel opens as UTF-8: the file's columns plus Problem, quoted where needed", async () => {
    const blob = problemsCsv(["Name", "Address"], [{ cells: ['Asha "Ashu" Verma', "12, MG Road"], problem: "Class: no such class" }]);
    expect(blob.type).toBe("text/csv;charset=utf-8");
    // Read as bytes and decoded keeping the byte-order mark (readAsText would drop it).
    const bytes = await new Promise<ArrayBuffer>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.readAsArrayBuffer(blob);
    });
    const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
    expect(text).toBe('﻿Name,Address,Problem\r\n"Asha ""Ashu"" Verma","12, MG Road",Class: no such class');
  });

  it("a picked file is refused on screen for its type, emptiness and size, with what to do", () => {
    const file = (name: string, content = "a,b,c") => new File([content], name);
    expect(fileProblem(file("old.xls"), 5)).toContain("Save As > Excel Workbook (.xlsx)");
    expect(fileProblem(file("notes.txt"), 5)).toBe("Upload an Excel file (.xlsx) or a CSV file (.csv).");
    expect(fileProblem(file("empty.csv", ""), 5)).toBe("This file is empty.");
    expect(fileProblem(file("big.csv", "x".repeat(2 * 1024 * 1024)), 1)).toBe("The file is bigger than 1 MB. Split it into smaller files.");
    expect(fileProblem(file("Students.XLSX"), 5)).toBeNull();
    expect(fileProblem(file("list.csv"), 5)).toBeNull();
  });
});

describe("the seats an upload raised", () => {
  const raised = (sectionId: string, from: number, to: number, classFrom: number | null = null, classTo: number | null = null): SeatsRaised => ({
    classId: "c6",
    className: "Class 6",
    sectionId,
    sectionName: sectionId.slice(-1),
    sectionCount: 2,
    from,
    to,
    classFrom,
    classTo,
  });

  it("joins the parts of one upload: a section once, from the seats it had at first to the seats it has now", () => {
    const first = [raised("c6-A", 30, 32), raised("c6-B", 30, 31)];
    const next = [raised("c6-A", 32, 35, 70, 75)];
    expect(mergeSeatsRaised(first, next)).toEqual([raised("c6-A", 30, 35, 70, 75), raised("c6-B", 30, 31)]);
    // The class's seats too: from the first time the class grew to the last.
    expect(mergeSeatsRaised([raised("c6-A", 30, 32, 60, 62)], [raised("c6-A", 32, 35, 62, 65)])).toEqual([raised("c6-A", 30, 35, 60, 65)]);
    expect(mergeSeatsRaised([], [])).toEqual([]);
    // Nothing is changed in what was given.
    expect(first[0].to).toBe(32);
  });

  it("names classes in a sentence: each once, with 'and' before the last", () => {
    expect(joinNames(["Class 6"])).toBe("Class 6");
    expect(joinNames(["Class 6", "Class 6"])).toBe("Class 6");
    expect(joinNames(["Class 6", "Class 7"])).toBe("Class 6 and Class 7");
    expect(joinNames(["Class 6", "Class 7", "UKG", "Class 6"])).toBe("Class 6, Class 7 and UKG");
    expect(joinNames([])).toBe("");
  });
});

describe("a file made for one class (and maybe one section)", () => {
  const FIVE = { classId: "c5", sectionId: null };
  const FIVE_B = { classId: "c5", sectionId: "c5-B" };
  const SCIENCE = { classId: "c11s", sectionId: null };
  /** A row as the file has it, read for a file made for `target`. */
  const forTarget = (values: Partial<Record<Title, string>>, target: { classId: string; sectionId: string | null } | null) =>
    prepareRow(sheetRow(4, { ...AARAV, ...values }), MAPPING, STRUCTURE, [], target);
  /** The same, from a file with no Class and no Sec column at all. */
  const NO_CLASS_HEADERS = HEADERS.filter((h) => h !== "Class" && h !== "Sec");
  const noClassColumn = (target: { classId: string; sectionId: string | null } | null) =>
    prepareRow(sheetRow(4, AARAV, NO_CLASS_HEADERS), autoMap(NO_CLASS_HEADERS), STRUCTURE, [], target);

  it("without a target nothing changes: a row with no class still says so", () => {
    expect(forTarget({ Class: "", Sec: "" }, null).problems.map((p) => p.label)).toContain("Class");
    expect(prepareRow(sheetRow(4, { ...AARAV, Class: "", Sec: "" }), MAPPING, STRUCTURE).problems.map((p) => p.label)).toContain("Class");
  });

  it("a file with no class column at all: every row is of the target class, with nothing to fix", () => {
    const p = noClassColumn(FIVE);
    expect(p.problems).toEqual([]);
    expect(p).toMatchObject({ classId: "c5", classLabel: "Class 5", sectionId: null, autoSection: { word: "" } });
    expect(p.input.student.classId).toBe("c5");
  });

  it("an empty class box is the target class too, and the class is a Class 1 with no sections as well", () => {
    expect(forTarget({ Class: "", Sec: "" }, FIVE)).toMatchObject({ classId: "c5", problems: [] });
    expect(forTarget({ Class: "", Sec: "" }, { classId: "c1", sectionId: null })).toMatchObject({ classId: "c1", sectionId: null, autoSection: null, problems: [] });
  });

  it("a row that names the class of the file is fine, however it is written", () => {
    for (const written of ["5", "V", "5th", "Class 5", "class-5", "Std 5"]) {
      expect(forTarget({ Class: written, Sec: "" }, FIVE), written).toMatchObject({ classId: "c5", problems: [] });
    }
  });

  it("a row that names another class is a problem in the Class box, which says what the file is for", () => {
    const p = forTarget({ Class: "Class 6", Sec: "" }, FIVE);
    expect(p.problems).toEqual([{ label: "Class", message: 'This file is for Class 5, but this row says "Class 6"', fields: ["className"] }]);
  });

  it("a class the school does not have stays the old problem (not the file's)", () => {
    expect(forTarget({ Class: "Class 9", Sec: "" }, FIVE).problems).toEqual([{ label: "Class", message: 'Your school has no "Class 9": type one of your classes', fields: ["className"] }]);
  });

  it("the class of the file is placed in its sections as always (the target names the class, not the section)", () => {
    expect(forTarget({ Class: "5", Sec: "" }, FIVE)).toMatchObject({ sectionId: null, autoSection: { word: "" } });
    // A section the file names is kept.
    expect(forTarget({ Class: "5", Sec: "B" }, FIVE)).toMatchObject({ sectionId: "c5-B", autoSection: null, problems: [] });
  });

  it("one section: every row is in it, with nothing left to place", () => {
    expect(forTarget({ Class: "", Sec: "" }, FIVE_B)).toMatchObject({ classId: "c5", sectionId: "c5-B", classLabel: "Class 5B", autoSection: null, problems: [] });
    expect(forTarget({ Class: "5", Sec: "b" }, FIVE_B)).toMatchObject({ sectionId: "c5-B", problems: [] });
    expect(noClassColumn(FIVE_B)).toMatchObject({ classId: "c5", sectionId: "c5-B", classLabel: "Class 5B", problems: [] });
    expect(forTarget({ Class: "", Sec: "" }, FIVE_B).input.student).toMatchObject({ classId: "c5", sectionId: "c5-B" });
  });

  it("one section: a row of another section is a problem in the Section box, whether the box or the class cell says it", () => {
    const boxed = forTarget({ Class: "5", Sec: "A" }, FIVE_B);
    expect(boxed.problems).toEqual([{ label: "Section", message: "This file is for Class 5B, but this row says section A", fields: ["sectionName"] }]);
    const inClass = forTarget({ Class: "5-A", Sec: "" }, FIVE_B);
    expect(inClass.problems).toEqual([{ label: "Section", message: "This file is for Class 5B, but this row says section A", fields: ["className"] }]);
    // A section the class does not have is not the file's section either.
    expect(forTarget({ Class: "5", Sec: "C" }, FIVE_B).problems.map((p) => p.label)).toEqual(["Section"]);
  });

  it("a stream's class: a row that names only 11 or XI is of the stream, another stream is a problem", () => {
    for (const written of ["", "11", "XI", "Class 11"]) {
      expect(forTarget({ Class: written, Sec: "" }, SCIENCE), written).toMatchObject({ classId: "c11s", problems: [] });
    }
    expect(forTarget({ Class: "11 Science", Sec: "" }, SCIENCE)).toMatchObject({ classId: "c11s", problems: [] });
    expect(forTarget({ Class: "11 Commerce", Sec: "" }, SCIENCE).problems).toEqual([
      { label: "Class", message: 'This file is for Class 11 Science, but this row says "11 Commerce"', fields: ["className"] },
    ]);
    // The Stream column says a stream: it is read as always.
    const headers = [...HEADERS, "Stream"];
    const streamed = prepareRow(sheetRow(4, { ...AARAV, Class: "11", Stream: "Commerce" }, headers), autoMap(headers), STRUCTURE, [], SCIENCE);
    expect(streamed.problems.map((p) => p.label)).toEqual(["Class"]);
  });

  it("a target the school no longer has is ignored (the file is read as a whole-school file)", () => {
    expect(forTarget({ Class: "", Sec: "" }, { classId: "gone", sectionId: null }).problems.map((p) => p.label)).toContain("Class");
  });

  it("the table adds no Class or Stream column to a file made for one class", () => {
    const headers = ["Name", "Gender", "DOB", "Father Name", "Mobile"];
    expect(columnsToAdd(autoMap(headers), [], CLASSES)).toEqual(["className"]);
    expect(columnsToAdd(autoMap(headers), [], CLASSES, true)).toEqual([]);
    const withClass = ["Name", "Class", "Gender", "DOB", "Father Name", "Mobile"];
    const elevens = [{ cells: ["Asha", "11", "F", "14-05-2016", "Ravi", "9876543210"] }];
    expect(columnsToAdd(autoMap(withClass), elevens, CLASSES)).toEqual(["stream"]);
    expect(columnsToAdd(autoMap(withClass), elevens, CLASSES, true)).toEqual([]);
  });

  it("the typed table has no Class or Section column for one class (the class is chosen already)", () => {
    const all = typedTableFields(undefined).map((f) => f.key);
    expect(all).toContain("className");
    const one = typedTableFields(undefined, true).map((f) => f.key);
    expect(one).not.toContain("className");
    expect(one).not.toContain("sectionName");
    expect(one).toContain("firstName");
  });
});

describe("who a file is for, in words", () => {
  it("a class, a section of it, or nobody in particular (the whole school)", () => {
    expect(targetLabel(null, CLASSES)).toBeNull();
    expect(targetLabel({ classId: "c5", sectionId: null }, CLASSES)).toBe("Class 5");
    expect(targetLabel({ classId: "c5", sectionId: "c5-B" }, CLASSES)).toBe("Class 5B");
    expect(targetLabel({ classId: "c11s", sectionId: null }, CLASSES)).toBe("Class 11 Science");
  });

  it("a class the school no longer has is no target, and a section it no longer has is dropped", () => {
    expect(usableTarget({ classId: "gone", sectionId: null }, CLASSES)).toBeNull();
    expect(targetLabel({ classId: "gone", sectionId: null }, CLASSES)).toBeNull();
    expect(usableTarget({ classId: "c5", sectionId: "c5-Z" }, CLASSES)).toEqual({ classId: "c5", sectionId: null });
    expect(usableTarget({ classId: "c5", sectionId: "c5-A" }, CLASSES)).toEqual({ classId: "c5", sectionId: "c5-A" });
  });
});

describe("the many ways a real register writes things (2026-11-30)", () => {
  it("knows the usual column titles, English, Hindi and bilingual", () => {
    const mapped = (headers: string[]) => {
      const mapping = autoMap(headers);
      return headers.map((_, i) => Object.entries(mapping).find(([, column]) => column === i)?.[0] ?? null);
    };
    expect(mapped(["Pupil Name", "Class/Sec", "Boy/Girl", "Mob. No.", "Aadhar Card No"])).toEqual(["fullName", "className", "gender", "fatherMobile", "aadhaarNumber"]);
    expect(mapped(["Candidate Name", "Parent Name", "Parent Mobile No.", "Gender (M/F)", "Present Address"])).toEqual(["fullName", "fatherName", "fatherMobile", "gender", "address"]);
    expect(mapped(["First", "Last", "D O B", "M/F", "Contact Number"])).toEqual(["firstName", "lastName", "dateOfBirth", "gender", "fatherMobile"]);
    expect(mapped(["Name (in capital letters)", "Phone Number"])).toEqual(["fullName", "fatherMobile"]);
    expect(mapped(["छात्र का नाम", "पिता का नाम", "माता का नाम", "जन्म तिथि", "कक्षा", "सेक्शन", "लिंग", "मोबाइल नंबर", "पता"])).toEqual([
      "fullName", "fatherName", "motherName", "dateOfBirth", "className", "sectionName", "gender", "fatherMobile", "address",
    ]);
    expect(mapped(["Student Name / छात्र का नाम", "Class (कक्षा)"])).toEqual(["fullName", "className"]);
  });

  it("reads a day however it is written", () => {
    for (const day of ["14-May-16", "14th May 2016", "May 14, 2016", "14052016", "20160514", "14/05/2016 00:00", "2016-05-14T00:00:00.000Z", "14 - 05 - 2016", "14-May-2016"]) {
      expect(normaliseDay(day), day).toBe("2016-05-14");
    }
    expect(normaliseDay("4052016")).toBe("2016-05-04");
    // Not a day: passed on as typed, for the row to say so.
    expect(normaliseDay("31-02-2016")).toBe("31-02-2016");
    expect(normaliseDay("14th Maybe")).toBe("14th Maybe");
  });

  it("reads gender words in Hindi and with a full stop", () => {
    for (const word of ["F.", "Ladki", "Balika", "महिला", "लड़की"]) expect(normaliseGender(word), word).toBe("Female");
    for (const word of ["M.", "Ladka", "Balak", "पुरुष", "लड़का"]) expect(normaliseGender(word), word).toBe("Male");
  });

  it("finds the class and section however they are written", () => {
    const found = (value: string) => {
      const match = matchClass(value, CLASSES);
      const klass = CLASSES.find((c) => c.id === match?.classId);
      return klass ? [klass.name, klass.sections.find((s) => s.id === match!.sectionId)?.name ?? null] : null;
    };
    for (const value of ["5A", "VA", "05 A", "Fifth A", "five-a", "5 A"]) expect(found(value), value).toEqual(["Class 5", "A"]);
    expect(found("05")).toEqual(["Class 5", null]);
    expect(found("K.G.1")).toEqual(["LKG", null]);
    expect(found("KG-I")).toEqual(["LKG", null]);
    expect(found("VI")).toEqual(["Class 6", null]);
    expect(found("5Z")).toEqual(["Class 5", null]);
  });

  it("takes the first of two mobile numbers and keeps the second as the other number", () => {
    expect(normaliseMobile("9876543210 / 9812345678")).toBe("9876543210");
    expect(normaliseMobile("0091 9876543210")).toBe("9876543210");
    expect(normaliseMobile("12345")).toBe("12345");
    const p = prepare({ ...AARAV, "Mobile No": "9876543210, 9812345678" });
    expect(p.problems).toEqual([]);
    expect(p.input.student.guardians[0]).toMatchObject({ mobile: "9876543210", alternateMobile: "9812345678" });
    expect(p.warnings.join(" ")).toContain("9812345678");
  });
});

describe("seats the file would fill past (2026-11-30)", () => {
  const rows = (count: number, classValue: string) =>
    Array.from({ length: count }, (_, i) => prepare({ ...AARAV, "Student Name": `Child ${i}`, Class: classValue, Section: "" }, i + 2));
  const load = (sectionId: string, capacity: number | null, enrolled: number) => ({ sectionId, capacity, enrolled, seatsLeft: capacity === null ? null : capacity - enrolled });

  it("says how many seats a full section will have, and offers the room another section of the class has", () => {
    const going = rows(12, "5-A");
    const [place, ...rest] = overSeats(going, CLASSES, [load("c5-A", 40, 35), load("c5-B", 40, 36)], []);
    expect(rest).toEqual([]);
    expect(place).toMatchObject({ label: "Class 5A", seats: 40, coming: 12, seatsLeft: 5, raisedTo: 47 });
    expect(place.elsewhere).toEqual([{ sectionId: "c5-B", name: "B", free: 4 }]);
    // The last rows go, as many as the other section has room for.
    const moved = rowsToMove(place, 4);
    expect(moved).toEqual(going.slice(-4).map((r) => r.row));
    const after = going.map((r) => inSection(r, moved.includes(r.row) ? "c5-B" : undefined, CLASSES));
    expect(after.filter((r) => r.sectionId === "c5-B")).toHaveLength(4);
    expect(after.at(-1)).toMatchObject({ classLabel: "Class 5B", input: { student: { sectionId: "c5-B" } } });
    // What is left over is still said, and B has no room left to offer.
    expect(overSeats(after, CLASSES, [load("c5-A", 40, 35), load("c5-B", 40, 36)], [])[0]).toMatchObject({ coming: 8, raisedTo: 43, elsewhere: [] });
  });

  it("moves only what does not fit into a section with room to spare, and says a class without sections too", () => {
    const [place] = overSeats(rows(7, "5-A"), CLASSES, [load("c5-A", 40, 35), load("c5-B", null, 10)], []);
    expect(place.elsewhere).toEqual([{ sectionId: "c5-B", name: "B", free: null }]);
    expect(rowsToMove(place, null)).toHaveLength(2);
    const one = CLASSES.map((c) => (c.id === "c1" ? { ...c, capacity: 40 } : c));
    expect(overSeats(rows(50, "1"), one, [], [{ classId: "c1", enrolled: 0 }])).toEqual([expect.objectContaining({ label: "Class 1", seats: 40, coming: 50, raisedTo: 50, elsewhere: [] })]);
    expect(overSeats(rows(40, "1"), one, [], [])).toEqual([]);
  });
});
