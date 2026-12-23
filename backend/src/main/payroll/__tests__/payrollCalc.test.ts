import { describe, expect, it } from "vitest";
import { daysIn, daysNotEmployed, slipFigures, tallyMonth, type SlipInput } from "../services/payrollCalc";

const BASE: SlipInput = { basic: 20000, allowances: [{ name: "HRA", amount: 8000 }, { name: "Travel", amount: 2000 }], deductions: [], daysInMonth: 30, notEmployedDays: 0, absentDays: 0, leaveDays: 0, paidLeaves: 1, unpaidDaysOverride: null, adjustments: [] };

describe("a salary slip", () => {
  it("pays the whole of it when nothing is missed", () => {
    expect(slipFigures(BASE)).toMatchObject({ gross: 30000, unpaidDays: 0, lossOfPay: 0, deducted: 0, net: 30000, perDay: 1000 });
  });

  it("takes a day's pay for each day absent, by the 30 days of the month", () => {
    const f = slipFigures({ ...BASE, absentDays: 3 });
    expect(f).toMatchObject({ unpaidDays: 3, lossOfPay: 3000, net: 27000 });
  });

  it("pays leave up to the paid leaves, and takes the rest", () => {
    expect(slipFigures({ ...BASE, leaveDays: 1 }).unpaidDays).toBe(0);
    expect(slipFigures({ ...BASE, leaveDays: 3 }).unpaidDays).toBe(2);
    expect(slipFigures({ ...BASE, leaveDays: 3, paidLeaves: 0 }).lossOfPay).toBe(3000);
  });

  it("takes the school's share of a day for each half day no paid leave covered, and nothing when the school takes nothing", () => {
    expect(slipFigures({ ...BASE, halfDaysUncovered: 2, halfDayCut: 0.5 })).toMatchObject({ unpaidDays: 1, lossOfPay: 1000 });
    expect(slipFigures({ ...BASE, halfDaysUncovered: 2, halfDayCut: 1 }).unpaidDays).toBe(2);
    expect(slipFigures({ ...BASE, halfDaysUncovered: 2, halfDayCut: 0 }).unpaidDays).toBe(0);
    expect(slipFigures({ ...BASE, halfDaysUncovered: 3 }).unpaidDays).toBe(0);
  });

  it("works a percentage deduction out of the basic pay, and a fixed one as it is", () => {
    const f = slipFigures({ ...BASE, deductions: [{ name: "Provident fund", kind: "percent", value: 12 }, { name: "Professional tax", kind: "amount", value: 200 }] });
    expect(f.deductions).toEqual([{ name: "Provident fund", amount: 2400 }, { name: "Professional tax", amount: 200 }]);
    expect(f.deducted).toBe(2600);
    expect(f.net).toBe(27400);
  });

  it("adds a bonus and takes an advance back, and never goes below nothing", () => {
    expect(slipFigures({ ...BASE, adjustments: [{ name: "Diwali bonus", amount: 3000 }, { name: "Advance", amount: -1000 }] })).toMatchObject({ adjusted: 2000, net: 32000 });
    expect(slipFigures({ ...BASE, adjustments: [{ name: "Advance", amount: -999999 }] }).net).toBe(0);
  });

  it("is what the accountant says when she writes the unpaid days herself", () => {
    expect(slipFigures({ ...BASE, absentDays: 5, unpaidDaysOverride: 1 })).toMatchObject({ unpaidDays: 1, lossOfPay: 1000 });
    expect(slipFigures({ ...BASE, unpaidDaysOverride: 99 }).unpaidDays).toBe(30);
    expect(slipFigures({ ...BASE, unpaidDaysOverride: 30 }).net).toBe(0);
  });

  it("does not pay the days before a person joined", () => {
    expect(slipFigures({ ...BASE, notEmployedDays: 10 })).toMatchObject({ unpaidDays: 10, lossOfPay: 10000, net: 20000 });
  });

  it("keeps paise exact", () => {
    const f = slipFigures({ ...BASE, basic: 10001, allowances: [], daysInMonth: 31, absentDays: 1 });
    expect(f.lossOfPay).toBe(322.61);
    expect(f.net).toBe(9678.39);
    expect(Math.round((f.gross - f.lossOfPay) * 100)).toBe(Math.round(f.net * 100));
  });
});

describe("a month of attendance", () => {
  it("counts present (late too), absent and leave, and nothing else", () => {
    const statuses = ["present", "late", "absent", "leave", "holiday", "off", "before", "no_login", "pending", "upcoming", "added_late", "absent"];
    expect(tallyMonth(statuses)).toEqual({ present: 2, absent: 2, leave: 1 });
    expect(tallyMonth([])).toEqual({ present: 0, absent: 0, leave: 0 });
  });
});

describe("the days of a month a person was not here", () => {
  it("counts the days before the joining day and after the last", () => {
    expect(daysNotEmployed("2026-11", 30, null, null)).toBe(0);
    expect(daysNotEmployed("2026-11", 30, "2026-11-11", null)).toBe(10);
    expect(daysNotEmployed("2026-11", 30, "2026-10-01", null)).toBe(0);
    expect(daysNotEmployed("2026-11", 30, null, "2026-11-20")).toBe(10);
    expect(daysNotEmployed("2026-11", 30, "2026-11-11", "2026-11-20")).toBe(20);
    expect(daysNotEmployed("2026-11", 30, "2026-12-05", null)).toBe(30);
    expect(daysNotEmployed("2026-11", 30, null, "2026-10-20")).toBe(30);
  });

  it("knows the days of a month", () => {
    expect(daysIn("2026-02")).toBe(28);
    expect(daysIn("2028-02")).toBe(29);
    expect(daysIn("2026-12")).toBe(31);
  });
});
