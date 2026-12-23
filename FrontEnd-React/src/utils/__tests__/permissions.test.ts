import { describe, expect, it } from "vitest";
import type { AuthUser, UserRole } from "../../types";
import { can, canOnSchool, mayApprovePromotion, sameList, toggled, canWriteInquiries } from "../permissions";

const person = (role: UserRole, permissions?: string[]): AuthUser => ({ id: "u1", name: "A", email: null, username: null, role, tenantId: "t1", emailVerifiedAt: null, ...(permissions ? { permissions } : {}) });

describe("can: what the school allowed a person", () => {
  it("the school admin and the principal can do everything, whatever list they carry", () => {
    for (const role of ["school_admin", "principal"] as const) {
      expect(can(person(role, []), "students.add")).toBe(true);
      expect(can(person(role), "anything.at.all")).toBe(true);
    }
  });

  it("anyone else can when their list has ANY of the permissions asked", () => {
    const reception = person("receptionist", ["students.view", "attendance.view"]);
    expect(can(reception, "students.view")).toBe(true);
    expect(can(reception, "students.add", "attendance.view")).toBe(true);
    expect(can(reception, "students.add")).toBe(false);
    expect(can(reception)).toBe(false);
    expect(can(person("receptionist", []), "calendar.view")).toBe(false);
  });

  it("nobody is allowed anything when nobody is signed in, and the platform team has no school permissions", () => {
    expect(can(null, "calendar.view")).toBe(false);
    expect(can(undefined, "calendar.view")).toBe(false);
    expect(can(person("super_admin", ["students.view"]), "students.view")).toBe(true);
    expect(can(person("super_admin"), "students.view")).toBe(false);
  });

  it("a session without its own list (an older server) has the usual list of the kind, so nobody loses a page", () => {
    expect(can(person("teacher"), "attendance.mark")).toBe(true);
    expect(can(person("teacher"), "students.add")).toBe(false);
    expect(can(person("parent"), "child.leave")).toBe(true);
    expect(can(person("accountant"), "students.view", "dashboard.view")).toBe(true);
    expect(can(person("receptionist"), "calendar.view")).toBe(true);
    expect(can(person("receptionist"), "students.add", "inquiries.manage")).toBe(true);
    expect(can(person("receptionist"), "fees.manage")).toBe(false);
  });
});

describe("canOnSchool: what works on the whole school's pages (2026-11-26)", () => {
  it("the school admin and the principal always; a staff login by its list", () => {
    expect(canOnSchool(person("principal", []), "students.view")).toBe(true);
    expect(canOnSchool(person("receptionist", ["students.view"]), "students.view")).toBe(true);
    expect(canOnSchool(person("receptionist", ["students.view"]), "students.add")).toBe(false);
  });

  it("a teacher or a parent only by what their staff role gives (a Coordinator who takes a class), never by their teacher's or parent's list", () => {
    expect(canOnSchool(person("teacher", ["attendance.view"]), "attendance.view")).toBe(false);
    expect(canOnSchool({ ...person("teacher", ["attendance.view", "students.view"]), schoolPermissions: ["students.view"] }, "students.view")).toBe(true);
    expect(canOnSchool({ ...person("teacher", ["attendance.view", "students.view"]), schoolPermissions: ["students.view"] }, "attendance.view")).toBe(false);
    expect(canOnSchool(person("parent", ["child.leave"]), "child.leave")).toBe(false);
    expect(canOnSchool(null, "students.view")).toBe(false);
  });
});

describe("mayApprovePromotion: the school admin, and whoever they ticked (2026-12-22)", () => {
  it("is the school admin's always, and not the principal's by full access", () => {
    expect(mayApprovePromotion(person("school_admin", []))).toBe(true);
    expect(mayApprovePromotion(person("principal", ["promotion.approve"]))).toBe(false);
    expect(mayApprovePromotion(null)).toBe(false);
  });

  it("is a staff login's only when ticked for it, and a teacher's only through their staff role", () => {
    expect(mayApprovePromotion(person("receptionist", ["students.view"]))).toBe(false);
    expect(mayApprovePromotion(person("receptionist", ["promotion.manage", "promotion.approve"]))).toBe(true);
    expect(mayApprovePromotion(person("teacher", ["promotion.approve"]))).toBe(false);
    expect(mayApprovePromotion({ ...person("teacher", []), schoolPermissions: ["promotion.approve"] })).toBe(true);
  });
});

describe("ticking and clearing a box", () => {
  it("ticking brings what it needs; clearing takes away what needed it", () => {
    expect(toggled([], "students.add", true).sort()).toEqual(["students.add", "students.view"]);
    expect(toggled(["students.view", "students.add", "students.edit"], "students.view", false)).toEqual([]);
    expect(toggled(["students.view", "students.add"], "students.add", false)).toEqual(["students.view"]);
    expect(toggled([], "staff.status", true).sort()).toEqual(["staff.edit", "staff.status", "staff.view"]);
    expect(toggled([], "staff.teaching", true).sort()).toEqual(["staff.edit", "staff.teaching", "staff.view"]);
    expect(toggled(["calendar.view"], "calendar.manage", true).sort()).toEqual(["calendar.manage", "calendar.view"]);
    expect(toggled(["attendance.view", "attendance.mark"], "attendance.view", false)).toEqual([]);
  });

  it("two lists are the same whatever their order", () => {
    expect(sameList(["a", "b"], ["b", "a"])).toBe(true);
    expect(sameList(["a"], ["a", "b"])).toBe(false);
    expect(sameList([], [])).toBe(true);
  });

  it("inquiries are written by the desk only: the school admin and the principal read them whatever the list says", () => {
    expect(canWriteInquiries(person("receptionist"))).toBe(true);
    expect(canWriteInquiries(person("receptionist", ["inquiries.view"]))).toBe(false);
    expect(canWriteInquiries(person("school_admin"))).toBe(false);
    expect(canWriteInquiries(person("principal", ["inquiries.manage"]))).toBe(false);
    expect(canWriteInquiries(null)).toBe(false);
  });
});

describe("a box that needs another that needs another (2026-12-20)", () => {
  it("ticks them all, and clearing the first clears what stood on it", () => {
    expect(toggled([], "promotion.approve", true).sort()).toEqual(["promotion.approve", "promotion.manage", "students.view"]);
    expect(toggled(["promotion.approve", "promotion.manage", "students.view", "fees.view"], "students.view", false)).toEqual(["fees.view"]);
  });
});
