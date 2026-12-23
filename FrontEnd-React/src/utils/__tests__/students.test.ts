import { describe, expect, it } from "vitest";
import { DEFAULT_FIELD_RULES } from "../../constants/studentFields";
import type { CustomFieldDef } from "../../constants/studentFields";
import type { Relation } from "../../types";
import { checkStudentForm, profileChanges, toAdmission, emptyGuardian, emptyStudentForm, admitLink, importLink, manageStudentsLink, formatMoment, istDay, freeRelation, isBlankGuardian, withMissingParents, pathsToFill, namesPreview, takenRelations, type StudentFormValues } from "../students";

/** An admission with every detail a new school needs by default, and these parents. */
function admission(parents: { relation: Relation | ""; mobile?: string; name?: string; isPrimary?: boolean }[]): StudentFormValues {
  const v = emptyStudentForm(DEFAULT_FIELD_RULES);
  return {
    ...v,
    firstName: "Asha",
    lastName: "Verma",
    gender: "Female",
    dateOfBirth: "2016-05-14",
    classId: "c1",
    guardians: parents.map((p, i) => ({
      ...emptyGuardian(p.isPrimary ?? i === 0, p.relation),
      mobile: p.mobile ?? `98765432${10 + i}`,
      name: p.name ?? `Parent ${i + 1}`,
      occupation: "Farmer",
    })),
  };
}
const check = (v: StudentFormValues, saved?: StudentFormValues) =>
  checkStudentForm(v, { classHasSections: false, admissionDateRequired: false, today: "2026-10-24", rules: { ...DEFAULT_FIELD_RULES, secondParent: "optional" }, saved });
const relationProblems = (errors: Record<string, string>) => Object.fromEntries(Object.entries(errors).filter(([path]) => path.endsWith(".relation")));

describe("a child's parents on the admission form", () => {
  it("one father and one mother at most: a second Father or a second Mother says so in its Relation box, wherever it stands", () => {
    expect(relationProblems(check(admission([{ relation: "Father" }, { relation: "Father" }])))).toEqual({
      "guardians.1.relation": "A child has only one father: choose Guardian or Other for this one",
    });
    expect(relationProblems(check(admission([{ relation: "Mother" }, { relation: "Father" }, { relation: "Mother" }])))).toEqual({
      "guardians.2.relation": "A child has only one mother: choose Guardian or Other for this one",
    });
    expect(Object.keys(relationProblems(check(admission([{ relation: "Father" }, { relation: "Father" }, { relation: "Mother" }, { relation: "Mother" }]))))).toEqual([
      "guardians.1.relation",
      "guardians.3.relation",
    ]);
  });

  it("a real family is fine: the father, the mother, and as many guardians and others as the limit allows", () => {
    expect(relationProblems(check(admission([{ relation: "Father" }, { relation: "Mother" }, { relation: "Guardian" }, { relation: "Other" }])))).toEqual({});
    expect(relationProblems(check(admission([{ relation: "Guardian" }, { relation: "Guardian" }, { relation: "Other" }, { relation: "Other" }])))).toEqual({});
  });

  it("a guardian whose relation is not chosen yet is asked for it, not called a second father", () => {
    expect(relationProblems(check(admission([{ relation: "Father" }, { relation: "" }])))).toEqual({ "guardians.1.relation": "Choose the relation" });
  });

  it("a saved student's page is not blocked by what an older record has (two fathers saved before this rule): only an admission is checked", () => {
    const saved = admission([{ relation: "Father" }, { relation: "Father" }]);
    expect(relationProblems(check(saved, saved))).toEqual({});
  });

  it("which relations are taken by the other guardians, and the first that is free for a new one (the father, the mother, then a guardian)", () => {
    const parents = admission([{ relation: "Father" }, { relation: "Guardian" }]).guardians;
    expect([...takenRelations(parents, 1)]).toEqual(["Father"]);
    expect([...takenRelations(parents, 0)]).toEqual([]);
    expect(freeRelation([])).toBe("Father");
    expect(freeRelation(parents)).toBe("Mother");
    expect(freeRelation(admission([{ relation: "Mother" }]).guardians)).toBe("Father");
    expect(freeRelation(admission([{ relation: "Father" }, { relation: "Mother" }]).guardians)).toBe("Guardian");
    expect(freeRelation(admission([{ relation: "Mother" }, { relation: "Father" }, { relation: "Guardian" }]).guardians)).toBe("Guardian");
  });

  it("a new school's form starts with the father as the primary contact; a school that needs both parents starts with the father and the mother", () => {
    const one = emptyStudentForm({ ...DEFAULT_FIELD_RULES, secondParent: "optional" });
    expect(one.guardians.map((g) => [g.relation, g.isPrimary])).toEqual([["Father", true]]);
    const both = emptyStudentForm({ ...DEFAULT_FIELD_RULES, secondParent: "required" });
    expect(both.guardians.map((g) => [g.relation, g.isPrimary])).toEqual([["Father", true], ["Mother", false]]);
  });
});

describe("a moment in Indian time", () => {
  it("is the day and the time in India, whatever the computer's own zone", () => {
    expect(formatMoment("2026-10-25T10:30:00.000Z")).toMatch(/^25 Oct 2026, 4:00 pm$/i);
    // Late evening in London is already the next day in India.
    expect(formatMoment("2026-10-25T20:00:00.000Z")).toMatch(/^26 Oct 2026, 1:30 am$/i);
  });
});

describe("naming the students a dialog is about", () => {
  it("lists a few by name and counts the rest", () => {
    expect(namesPreview(["Asha Verma"])).toBe("Asha Verma");
    expect(namesPreview(["Asha Verma", "Kabir Rao"])).toBe("Asha Verma and Kabir Rao");
    expect(namesPreview(["A", "B", "C", "D", "E"])).toBe("A, B, C, D and E");
    expect(namesPreview(["A", "B", "C", "D", "E", "F", "G"])).toBe("A, B, C, D, E and 2 more");
    expect(namesPreview([])).toBe("");
  });
});

describe("the admission form opened for a class", () => {
  it("carries the class, and the section only with a class", () => {
    expect(admitLink()).toBe("/school/students/new");
    expect(admitLink({ classId: "c5" })).toBe("/school/students/new?class=c5");
    expect(admitLink({ classId: "c5", sectionId: "c5-A" })).toBe("/school/students/new?class=c5&section=c5-A");
    expect(admitLink({ sectionId: "c5-A" })).toBe("/school/students/new");
    expect(admitLink({ classId: "", sectionId: "" })).toBe("/school/students/new");
  });
});

describe("the Manage Students page opened for a class", () => {
  it("carries the class, and the section only with a class", () => {
    expect(manageStudentsLink()).toBe("/school/students");
    expect(manageStudentsLink({ classId: "c5" })).toBe("/school/students?class=c5");
    expect(manageStudentsLink({ classId: "c5", sectionId: "c5-A" })).toBe("/school/students?class=c5&section=c5-A");
    expect(manageStudentsLink({ sectionId: "c5-A" })).toBe("/school/students");
    expect(manageStudentsLink({ classId: "", sectionId: "" })).toBe("/school/students");
  });
});

describe("the day in India of a moment", () => {
  it("is the calendar day there, not in the computer's own zone", () => {
    expect(istDay("2026-09-02T04:00:00.000Z")).toBe("2026-09-02");
    expect(istDay("2026-10-25T20:00:00.000Z")).toBe("2026-10-26");
  });
});

describe("an Aadhaar number is 12 digits, and nothing else is checked", () => {
  const aadhaarOf = (value: string) => check({ ...admission([{ relation: "Father" }]), admissionDate: "2026-06-01", aadhaarNumber: value }).aadhaarNumber;

  it("any 12 digits are fine (a school types what is on the card, and a test file has made-up numbers): no first-digit rule, no check digit", () => {
    for (const any of ["234567890124", "999900000003", "123456789012", "023456789012", "000000000000", "234567890120", "596001338908"]) {
      expect(aadhaarOf(any), any).toBeUndefined();
    }
  });

  it("spaces and dashes between the digits do not matter", () => {
    expect(aadhaarOf("2345 6789 0124")).toBeUndefined();
    expect(aadhaarOf("2345-6789-0124")).toBeUndefined();
  });

  it("only the number of digits is wrong", () => {
    for (const bad of ["12345", "23456789012", "2345678901234", "abcdefghijkl"]) expect(aadhaarOf(bad), bad).toBe("The Aadhaar number has 12 digits");
  });

  it("a new school does not need it: the Aadhaar number is asked, and may be left empty", () => {
    expect(DEFAULT_FIELD_RULES.aadhaarNumber).toBe("optional");
    expect(aadhaarOf("")).toBeUndefined();
  });
});

describe("the age message says how old the student was on which day", () => {
  const RULE = "a student must be 2 to 25 years old then. Fix the date of birth or the admission date";
  const dobProblem = (dateOfBirth: string, admissionDate: string) => check({ ...admission([{ relation: "Father" }]), dateOfBirth, admissionDate }).dateOfBirth;

  it("names the age and the admission date, so the person knows which of the two dates to fix", () => {
    expect(dobProblem("2020-06-18", "2022-04-03")).toBe(`The student was 1 year old on the admission date (03-04-2022); ${RULE}`);
    expect(dobProblem("2022-10-18", "2023-04-10")).toBe(`The student was less than a year old on the admission date (10-04-2023); ${RULE}`);
    expect(dobProblem("1990-01-01", "2026-06-01")).toBe(`The student was 36 years old on the admission date (01-06-2026); ${RULE}`);
  });

  it("an empty admission date is today (the server takes today), and the message names that day", () => {
    expect(dobProblem("2025-06-01", "")).toBe(`The student was 1 year old on the admission date (24-10-2026); ${RULE}`);
  });

  it("a student of a right age has nothing said", () => {
    expect(dobProblem("2016-05-14", "2026-06-01")).toBeUndefined();
    expect(dobProblem("2020-06-18", "2022-06-18")).toBeUndefined();
  });
});

describe("the bulk upload opened for a class", () => {
  it("carries the class, and the section only with a class", () => {
    expect(importLink()).toBe("/school/students/import");
    expect(importLink({ classId: "c5" })).toBe("/school/students/import?class=c5");
    expect(importLink({ classId: "c5", sectionId: "c5-A" })).toBe("/school/students/import?class=c5&section=c5-A");
    expect(importLink({ sectionId: "c5-A" })).toBe("/school/students/import");
    expect(importLink({ classId: "", sectionId: "" })).toBe("/school/students/import");
  });
});

describe("a name has a letter in it", () => {
  it("a student's or a parent's name of digits or marks only is told so, in the server's words; an initial, a dot and another script are fine", () => {
    const base = admission([{ relation: "Father" }, { relation: "Mother" }]);
    const problems = (over: Partial<StudentFormValues>, parentName?: string) =>
      check({ ...base, ...over, guardians: base.guardians.map((g, i) => (i === 0 && parentName !== undefined ? { ...g, name: parentName } : g)) });
    expect(problems({ firstName: "12345" }).firstName).toBe("The first name must have at least one letter");
    expect(problems({ lastName: "- -" }).lastName).toBe("The last name must have at least one letter");
    expect(problems({}, "1234")["guardians.0.name"]).toBe("The guardian's name must have at least one letter");
    for (const ok of ["R", "K.", "आशा", "O'Neil"]) expect(problems({ firstName: ok }).firstName, ok).toBeUndefined();
  });
});

describe("a child or relative of the school's staff (2026-12-07, owner)", () => {
  const filled = (over: Partial<StudentFormValues> = {}): StudentFormValues => ({ ...emptyStudentForm(), firstName: "Asha", lastName: "Verma", gender: "Female", dateOfBirth: "2016-05-14", classId: "c1", ...over });

  it("is sent only when switched on and someone is chosen; switched on with nobody chosen is asked for", () => {
    expect(toAdmission(filled(), { allowOverCapacity: false, confirmNotDuplicate: false }).staffWard).toBeUndefined();
    const on = filled({ staffWard: { on: true, person: "teacher:t1", relation: "relative" } });
    expect(toAdmission(on, { allowOverCapacity: false, confirmNotDuplicate: false }).staffWard).toEqual({ personId: "t1", kind: "teacher", relation: "relative" });
    const nobody = filled({ staffWard: { on: true, person: "", relation: "child" } });
    expect(checkStudentForm(nobody, { classHasSections: false, admissionDateRequired: false, rules: DEFAULT_FIELD_RULES })["staffWard.person"]).toBe("Choose the teacher or staff member");
  });

  it("a change sends the new link, or null when switched off; no change sends nothing", () => {
    const saved = filled({ staffWard: { on: true, person: "staff:m1", relation: "child" } });
    expect(profileChanges(saved, saved).staffWard).toBeUndefined();
    expect(profileChanges(filled({ staffWard: { on: true, person: "teacher:t2", relation: "child" } }), saved).staffWard).toEqual({ personId: "t2", kind: "teacher", relation: "child" });
    expect(profileChanges(filled({ staffWard: { on: false, person: "staff:m1", relation: "child" } }), saved).staffWard).toBeNull();
  });
});

describe("the school bus of a student (2026-12-15, owner)", () => {
  const filled = (over: Partial<StudentFormValues> = {}): StudentFormValues => ({ ...emptyStudentForm(), firstName: "Asha", lastName: "Verma", gender: "Female", dateOfBirth: "2016-05-14", classId: "c1", ...over });
  const flags = { allowOverCapacity: false, confirmNotDuplicate: false };
  const check = (v: StudentFormValues) => checkStudentForm(v, { classHasSections: false, admissionDateRequired: false, rules: DEFAULT_FIELD_RULES });

  it("is sent as the route only when switched on; only the route is asked for (no boarding stop), and a stop the child already has is kept", () => {
    expect(toAdmission(filled(), flags).busRouteId).toBeUndefined();
    const on = filled({ schoolBus: { on: true, routeId: "r1", stop: "Shahpura" } });
    expect(toAdmission(on, flags)).toMatchObject({ busRouteId: "r1", busStop: "Shahpura" });
    const routeOnly = toAdmission(filled({ schoolBus: { on: true, routeId: "r1", stop: "" } }), flags);
    expect(routeOnly.busRouteId).toBe("r1");
    expect(routeOnly.busStop).toBeUndefined();
    expect(check(filled({ schoolBus: { on: true, routeId: "", stop: "" } }))["schoolBus.routeId"]).toBe("Choose the route");
    expect(check(filled({ schoolBus: { on: true, routeId: "r1", stop: "" } }))["schoolBus.stop"]).toBeUndefined();
    expect(check(on)["schoolBus.routeId"]).toBeUndefined();
  });

  it("a change sends the new bus, nulls when it is switched off, and nothing when it did not change", () => {
    const saved = filled({ schoolBus: { on: true, routeId: "r1", stop: "Shahpura" } });
    expect(profileChanges(saved, saved).busRouteId).toBeUndefined();
    expect(profileChanges(filled({ schoolBus: { on: true, routeId: "r2", stop: "Kolar" } }), saved)).toMatchObject({ busRouteId: "r2", busStop: "Kolar" });
    expect(profileChanges(filled(), saved)).toMatchObject({ busRouteId: null, busStop: null });
    // A route with no stop given to a child with no bus: the route only.
    const given = profileChanges(filled({ schoolBus: { on: true, routeId: "r2", stop: "" } }), filled());
    expect(given.busRouteId).toBe("r2");
    expect(given.busStop).toBeUndefined();
    // A child with no bus given one.
    expect(profileChanges(saved, filled())).toMatchObject({ busRouteId: "r1", busStop: "Shahpura" });
  });
});

describe("the parents a student's edit form asks for (a bulk upload brings students without them)", () => {
  const SAVED = (relations: Relation[]) => ({
    ...emptyStudentForm(),
    guardians: relations.map((r, i) => ({ ...emptyGuardian(i === 0, r), id: `g${i}`, key: `g${i}`, name: `${r} Verma`, mobile: "9876543210", occupation: "x" })),
  });
  const REQUIRED = { ...DEFAULT_FIELD_RULES, secondParent: "required" as const };
  const OPTIONAL = { ...DEFAULT_FIELD_RULES, secondParent: "optional" as const };

  it("adds a blank place for the mother under the father, when the school needs both and the student has only the father", () => {
    const form = withMissingParents(SAVED(["Father"]), REQUIRED);
    expect(form.guardians.map((g) => [g.relation, g.id, g.isPrimary])).toEqual([["Father", "g0", true], ["Mother", null, false]]);
  });

  it("adds the father when only the mother is there, and nobody when both are", () => {
    expect(withMissingParents(SAVED(["Mother"]), REQUIRED).guardians.map((g) => g.relation)).toEqual(["Mother", "Father"]);
    expect(withMissingParents(SAVED(["Father", "Mother"]), REQUIRED).guardians).toHaveLength(2);
  });

  it("asks for a first parent (and the second when the school needs both) for a student who has none", () => {
    const none = { ...emptyStudentForm(), guardians: [] };
    expect(withMissingParents(none, OPTIONAL).guardians.map((g) => [g.relation, g.isPrimary])).toEqual([["Father", true]]);
    expect(withMissingParents(none, REQUIRED).guardians.map((g) => [g.relation, g.isPrimary])).toEqual([["Father", true], ["Mother", false]]);
  });

  it("leaves a school that does not need both parents alone when the student has one", () => {
    expect(withMissingParents(SAVED(["Father"]), OPTIONAL).guardians).toHaveLength(1);
  });

  it("does not hold the form back for a place left blank, but checks it once something is typed in it", () => {
    const form = withMissingParents(SAVED(["Father"]), REQUIRED);
    const options = { classHasSections: false, admissionDateRequired: true, rules: REQUIRED, saved: form };
    const filled = { ...form, firstName: "Asha", lastName: "Verma", gender: "Female" as const, dateOfBirth: "2016-05-14", admissionDate: "2026-06-01", classId: "c1" };
    const blank = checkStudentForm(filled, options);
    expect(Object.keys(blank).filter((k) => k.startsWith("guardians"))).toEqual([]);
    const typed = { ...filled, guardians: [form.guardians[0], { ...form.guardians[1], mobile: "12345" }] };
    expect(checkStudentForm(typed, options)["guardians.1.mobile"]).toBeDefined();
    expect(checkStudentForm(typed, options)["guardians.1.name"]).toBeDefined();
  });

  it("knows a blank guardian", () => {
    expect(isBlankGuardian(emptyGuardian(false, "Mother"))).toBe(true);
    expect(isBlankGuardian({ ...emptyGuardian(false, "Mother"), occupation: "Teacher" })).toBe(false);
  });
});

describe("a student's edit form takes what is filled and does not ask for the rest (2026-12-17)", () => {
  /** A student that came from a bulk upload with only a name, a class and a father's name. */
  const bare = (): StudentFormValues => {
    const v = admission([{ relation: "Father", name: "Ravi Verma", mobile: "" }]);
    return { ...v, admissionDate: "2026-04-01", lastName: "", gender: "", dateOfBirth: "", guardians: v.guardians.map((g) => ({ ...g, id: "g1", occupation: "" })) };
  };

  it("one detail typed is enough: the gender, birthday, last name and mobile that were never given do not stop the Save", () => {
    const saved = bare();
    expect(check({ ...saved, bloodGroup: "B+" }, saved)).toEqual({});
  });

  it("a mother with only her name typed is taken (her mobile and work can come later)", () => {
    const saved = bare();
    const mother = { ...emptyGuardian(false, "Mother"), name: "Sita Verma" };
    expect(check({ ...saved, guardians: [...saved.guardians, mother] }, saved)).toEqual({});
  });

  it("what is typed is still checked: a birthday in the future, or a mobile that cannot be one, says so", () => {
    const saved = bare();
    expect(check({ ...saved, dateOfBirth: "2030-01-01" }, saved).dateOfBirth).toBeTruthy();
    expect(check({ ...saved, guardians: [{ ...saved.guardians[0], mobile: "12345" }] }, saved)["guardians.0.mobile"]).toBeTruthy();
  });

  it("a detail that WAS given still cannot be emptied", () => {
    const full = { ...admission([{ relation: "Father", name: "Ravi Verma" }]), admissionDate: "2026-04-01" };
    const saved = { ...full, guardians: full.guardians.map((g) => ({ ...g, id: "g1" })) };
    expect(check({ ...saved, lastName: "" }, saved).lastName).toBeTruthy();
    expect(check({ ...saved, dateOfBirth: "" }, saved).dateOfBirth).toBeTruthy();
    expect(check({ ...saved, guardians: [{ ...saved.guardians[0], mobile: "" }] }, saved)["guardians.0.mobile"]).toBeTruthy();
  });

  it("an admission is as strict as before", () => {
    const v = bare();
    const errors = check({ ...v, guardians: v.guardians.map((g) => ({ ...g, id: null })) });
    expect(errors.lastName).toBeTruthy();
    expect(errors.gender).toBeTruthy();
    expect(errors.dateOfBirth).toBeTruthy();
    expect(errors["guardians.0.mobile"]).toBeTruthy();
  });
});

describe("the boxes Fill in points at (2026-12-17)", () => {
  const person = (): StudentFormValues => {
    const v = admission([{ relation: "Father", name: "Ravi Verma", mobile: "" }]);
    return { ...v, lastName: "", gender: "", dateOfBirth: "", guardians: v.guardians.map((g) => ({ ...g, id: "g1", occupation: "" })) };
  };

  it("names the box of each thing the student lacks", () => {
    const paths = pathsToFill(["Last name", "Gender", "Date of birth", "Parent's mobile number"], person(), []);
    expect(paths).toEqual(["lastName", "gender", "dateOfBirth", "guardians.0.mobile"]);
  });

  it("a parent the student lacks: the name box of the place offered; the occupation the school needs: that box", () => {
    const v = person();
    const mother = emptyGuardian(false, "Mother");
    expect(pathsToFill(["Father and mother"], { ...v, guardians: [...v.guardians, mother] }, [])).toEqual(["guardians.1.name"]);
    expect(pathsToFill(["Parent's occupation"], v, [])).toEqual(["guardians.0.occupation"]);
  });

  it("a detail the school needs (by its label on Manage fields) and the school's own field", () => {
    const own = [{ key: "house", label: "Club", type: "text", mode: "required", options: [] }] as unknown as CustomFieldDef[];
    expect(pathsToFill(["Aadhaar number", "City or village", "Club"], person(), own)).toEqual(["aadhaarNumber", "address.city", "custom.house"]);
  });

  it("a box that is filled is not pointed at any more", () => {
    const v = { ...person(), gender: "Male" as const };
    expect(pathsToFill(["Last name", "Gender"], v, [])).toEqual(["lastName"]);
  });
});

describe("the roll number (2026-12-17)", () => {
  const given = (): StudentFormValues => ({ ...admission([{ relation: "Father", name: "Ravi Verma" }]), admissionDate: "2026-04-01", rollNumber: "7" });

  it("a student that has one cannot have it emptied (every student needs one); an admission may leave it for the student's page", () => {
    const saved = given();
    expect(check({ ...saved, rollNumber: "" }, saved).rollNumber).toBe("Enter the roll number: every student needs one");
    expect(check({ ...saved, rollNumber: "12" }, saved).rollNumber).toBeUndefined();
    expect(check({ ...given(), rollNumber: "" }).rollNumber).toBeUndefined();
  });

  it("a student who never had one is not stopped from saving something else", () => {
    const saved = { ...given(), rollNumber: "" };
    expect(check({ ...saved, bloodGroup: "B+" }, saved).rollNumber).toBeUndefined();
  });
});

describe("only the first name and the class are always needed (2026-12-22, owner)", () => {
  const OPTIONAL = Object.fromEntries(Object.keys(DEFAULT_FIELD_RULES).map((key) => [key, "optional"])) as typeof DEFAULT_FIELD_RULES;
  const only = () => ({ ...emptyStudentForm(OPTIONAL), firstName: "Asha", classId: "c5" });
  const options = { classHasSections: false, admissionDateRequired: false, rules: OPTIONAL };

  it("a school that leaves the rest optional admits a student with just those: no error, no parent sent", () => {
    expect(checkStudentForm(only(), options)).toEqual({});
    const sent = toAdmission(only(), { allowOverCapacity: false, confirmNotDuplicate: false });
    expect(sent.guardians).toEqual([]);
    expect(sent.dateOfBirth).toBeFalsy();
    expect(sent.gender).toBeFalsy();
  });

  it("a school that needs them hears about each, in the server's words", () => {
    const errors = checkStudentForm(only(), { ...options, rules: { ...OPTIONAL, lastName: "required", gender: "required", dateOfBirth: "required", guardianName: "required", guardianMobile: "required" } });
    expect(errors).toMatchObject({ lastName: "Enter the last name", gender: "Choose the gender", dateOfBirth: "Choose the date of birth", "guardians.0.name": expect.any(String), "guardians.0.mobile": "Enter the mobile number" });
  });

  it("a parent whose number is typed needs a name, and is the primary one when the empty first place is dropped", () => {
    const base = only();
    const typed = { ...base, guardians: [base.guardians[0], { ...emptyGuardian(false, "Mother"), mobile: "9876543210" }] };
    expect(checkStudentForm(typed, options)["guardians.1.name"]).toBeTruthy();
    const named = { ...typed, guardians: [typed.guardians[0], { ...typed.guardians[1], name: "Sita Verma" }] };
    expect(checkStudentForm(named, options)).toEqual({});
    expect(toAdmission(named, { allowOverCapacity: false, confirmNotDuplicate: false }).guardians).toMatchObject([{ name: "Sita Verma", isPrimary: true, relation: "Mother" }]);
  });
});
