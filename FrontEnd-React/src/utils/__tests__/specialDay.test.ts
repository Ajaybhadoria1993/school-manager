import { describe, expect, it } from "vitest";
import type { SpecialDay } from "../../types";
import { specialDetails, specialEntries, specialSummary } from "../specialDay";

const day: SpecialDay = {
  id: "s1",
  date: "2026-11-28",
  endDate: "2026-11-28",
  title: "Annual day",
  classIds: [],
  classNames: [],
  slots: [],
  activity: { name: "Annual function", start: "09:00", end: "12:00" },
  note: "Come in white dress",
  payment: { amount: 1500, purpose: "Dance costume", dueDate: "2026-11-20" },
};

describe("a special day in words", () => {
  it("says for whom, the classes, the program, the money and the note", () => {
    expect(specialDetails(day)).toEqual(["Whole school · No classes", "Annual function 09:00 to 12:00", "Pay ₹1,500 for Dance costume by 20 Nov", "Come in white dress"]);
  });

  it("says only what there is", () => {
    const plain = { ...day, classIds: ["c5"], classNames: ["Class 5"], slots: [{ kind: "period" as const, label: "", start: "08:30", end: "11:00" }], activity: null, note: null, payment: null };
    expect(specialDetails(plain)).toEqual(["Class 5 · Classes 08:30 to 11:00"]);
    expect(specialSummary(plain)).toBe("Classes 08:30 to 11:00");
  });

  it("has money with no day to pay by", () => {
    expect(specialDetails({ ...day, note: null, payment: { amount: 100, purpose: "Photo", dueDate: null } })[2]).toBe("Pay ₹100 for Photo");
  });

  it("goes on the calendar as an entry of its own kind", () => {
    expect(specialEntries([{ ...day, endDate: "2026-11-30" }])).toEqual([expect.objectContaining({ id: "s1", title: "Annual day", kind: "special", startDate: "2026-11-28", endDate: "2026-11-30" })]);
  });
});
