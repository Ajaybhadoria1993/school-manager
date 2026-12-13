import { describe, expect, it } from "vitest";
import { createExpenseSchema } from "../../main/expenses/schemas/expenses.schemas";
import { createInquirySchema } from "../../main/inquiries/schemas/inquiries.schemas";
import { editSlipSchema, paySchema, structureSchema } from "../../main/payroll/schemas/payroll.schemas";
import { createStaffMemberSchema, createTeacherSchema } from "../../main/staff/schemas/staff.schemas";
import { updateStudentSchema } from "../../main/students/schemas/students.schemas";

/** What a person can mistype (QA 2026-12-11): money with paise, a day that does not exist, and a name that is not a name. */
describe("money with paise", () => {
  const expense = { date: "2026-12-01", head: "Electricity", title: "Bill", mode: "cash" };
  it.each([0.29, 1.15, 8.2, 19.99, 1000.55])("takes %s", (amount) => {
    expect(createExpenseSchema.safeParse({ ...expense, amount }).success).toBe(true);
    expect(structureSchema.safeParse({ basic: amount, allowances: [{ name: "HRA", amount }] }).success).toBe(true);
    expect(editSlipSchema.safeParse({ adjustments: [{ name: "Bonus", amount }] }).success).toBe(true);
  });
  it("still refuses a third decimal", () => {
    expect(createExpenseSchema.safeParse({ ...expense, amount: 10.005 }).success).toBe(false);
    expect(structureSchema.safeParse({ basic: 10.005 }).success).toBe(false);
  });
});

describe("a day that does not exist is refused, never a crash", () => {
  it.each(["2026-13-01", "2026-01-45", "0000-00-00"])("%s", (day) => {
    expect(createExpenseSchema.safeParse({ date: day, head: "Electricity", title: "x", amount: 1, mode: "cash" }).success).toBe(false);
    expect(paySchema.safeParse({ paidOn: day, mode: "cash" }).success).toBe(false);
    expect(createInquirySchema.safeParse({ parentName: "Ravi", mobile: "9876543210", childName: "Anu", childDob: day }).success).toBe(false);
    expect(createInquirySchema.safeParse({ parentName: "Ravi", mobile: "9876543210", childName: "Anu", nextFollowUp: day }).success).toBe(false);
  });
});

describe("a person's name is letters", () => {
  const bad = ["Ria123", "12345", "Ria 😀", "Ria@home", "A_B"];
  const good = ["Ria", "R", "D'Souza", "Anne-Marie", "Mohd. Ali", "Ram (Ramu)", "रिया शर्मा", "O’Brien"];
  it.each(bad)("refuses %s", (name) => {
    expect(createTeacherSchema.safeParse({ name, mobile: "9876543210" }).success).toBe(false);
    expect(createStaffMemberSchema.safeParse({ name, role: "receptionist", mobile: "9876543210" }).success).toBe(false);
    expect(createInquirySchema.safeParse({ parentName: name, mobile: "9876543210", childName: name }).success).toBe(false);
    expect(updateStudentSchema.safeParse({ firstName: name }).success).toBe(false);
  });
  it.each(good)("takes %s", (name) => {
    expect(createTeacherSchema.safeParse({ name: name.length < 2 ? `${name}a` : name, mobile: "9876543210" }).success).toBe(true);
    expect(updateStudentSchema.safeParse({ firstName: name }).success).toBe(true);
  });
});
