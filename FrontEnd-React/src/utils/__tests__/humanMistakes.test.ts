import { describe, expect, it } from "vitest";
import { atMostTwoDecimals } from "../money";
import { isPersonName } from "../personName";
import { emptyStaffForm, staffProblems } from "../staffMembers";
import { emptyTeacherForm, teacherProblems } from "../teachers";

// The same slips the server refuses or accepts (QA 2026-12-11), said on the screen before anything is sent.
describe("typing slips", () => {
  it.each([0.29, 1.15, 8.2, 19.99])("%s is a real amount with paise", (amount) => {
    expect(atMostTwoDecimals(amount)).toBe(true);
  });
  it("a third decimal is not", () => {
    expect(atMostTwoDecimals(10.005)).toBe(false);
  });
  it.each(["Ria123", "12345", "Ria 😀"])("%s is not a name", (name) => {
    expect(isPersonName(name)).toBe(false);
    expect(teacherProblems({ ...emptyTeacherForm(), name }, { login: false }).name).toContain("only letters");
    expect(staffProblems({ ...emptyStaffForm(), name }).name).toContain("only letters");
  });
  it.each(["D'Souza", "Mohd. Ali", "रिया शर्मा"])("%s is a name", (name) => {
    expect(isPersonName(name)).toBe(true);
    expect(teacherProblems({ ...emptyTeacherForm(), name }, { login: false }).name).toBeUndefined();
  });
});
