import { describe, expect, it } from "vitest";
import { fieldLabel, historyScopeOf } from "../historyScope";

const ID = "64b7f0c2a1b2c3d4e5f60718";

describe("historyScopeOf: what the History panel shows on the open page", () => {
  it("a page about one record shows that record, whatever the module", () => {
    expect(historyScopeOf(`/school/students/${ID}`)).toEqual({ label: "This student", record: ID });
    expect(historyScopeOf(`/fees/students/${ID}`)).toEqual({ label: "This student", record: ID });
    expect(historyScopeOf(`/teachers/${ID}/edit`)).toEqual({ label: "This teacher", record: ID });
    expect(historyScopeOf(`/school-class/${ID}`)).toEqual({ label: "This class", record: ID });
  });

  it("a list page shows its modules; the longer address wins", () => {
    expect(historyScopeOf("/school/students")).toEqual({ label: "Students", areas: ["students", "documents"] });
    expect(historyScopeOf("/accounts/payroll")).toEqual({ label: "Payroll", areas: ["payroll"] });
    expect(historyScopeOf("/school/timetable/timings")).toEqual({ label: "Timetable", areas: ["timetable", "subjects"] });
    expect(historyScopeOf("/fees/structure/")).toEqual({ label: "Fees", areas: ["fees"] });
  });

  it("any other page shows the whole school", () => {
    expect(historyScopeOf("/dashboard")).toEqual({ label: "Whole school" });
    expect(historyScopeOf("/settings")).toEqual({ label: "Whole school" });
    // "/staffroom" is not "/staff".
    expect(historyScopeOf("/staffroom")).toEqual({ label: "Whole school" });
  });
});

describe("fieldLabel", () => {
  it("reads a key as words", () => {
    expect(fieldLabel("firstName")).toBe("First name");
    expect(fieldLabel("address › city")).toBe("Address › city");
    expect(fieldLabel("roll_number")).toBe("Roll number");
  });
});
