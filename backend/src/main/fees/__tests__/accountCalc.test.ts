import { describe, expect, it } from "vitest";
import {
  allocate,
  allocateOnce,
  customLines,
  figure,
  leavingFee,
  mergeLines,
  monthsOfLeaving,
  onceOffer,
  settleLines,
  wantedLines,
  type Joining,
  type Line,
  type Money,
  type StructureCalc,
} from "../services/accountCalc";

/**
 * The sums of a student's fee account (docs/fees.md), without a database: what the class asks of a student, how that changes when the class
 * changes, what is locked, the discounts, and where a payment goes. The old module's money mistakes are each a case here.
 */
const SESSION = { startDate: "2026-04-01", endDate: "2027-03-31" };
const QUARTERS = ["2026-04-10", "2026-07-10", "2026-10-10", "2027-01-10"];
const items = (over: { tuition?: number } = {}): StructureCalc["items"] => [
  { id: "t", name: "Tuition fee", group: "yearly", amount: over.tuition ?? 18000, oldAmount: over.tuition ?? 18000, dueDate: null, optional: false },
  { id: "a", name: "Annual charges", group: "yearly", amount: 2000, oldAmount: 2000, dueDate: null, optional: false },
  { id: "e", name: "Exam fee", group: "separate", amount: 600, oldAmount: 600, dueDate: "2026-09-15", optional: false },
  { id: "u", name: "Uniform", group: "separate", amount: 1500, oldAmount: 1500, dueDate: "2026-04-10", optional: true },
  { id: "j", name: "Admission fee", group: "admission", amount: 5000, oldAmount: 0, dueDate: null, optional: false },
];
const plan = (amounts: number[], dates = QUARTERS): StructureCalc["plan"] => ({ instalments: dates.map((dueDate, i) => ({ dueDate, amount: amounts[i] })) });
const CLASS: StructureCalc = { items: items(), plan: plan([5000, 5000, 5000, 5000]) };
const NEW: Joining = { type: "new", ...SESSION, admissionDate: "2026-04-01" };

let n = 0;
const ids = () => `line${++n}`;
/** The student's lines the first time the class's fees reach them, in force since `since`. */
const first = (structure = CLASS, who = NEW, since = "2026-04-01", chosen: { itemId: string; name: string }[] = []): Line[] =>
  mergeLines([], wantedLines(structure, who, chosen), { money: new Map(), today: since, since, newId: ids });
const paid = (rows: [Line, number, number?][]): Money => new Map(rows.map(([l, amount, off]) => [l.id, { paid: amount, off: off ?? 0 }]));
const yearly = (lines: Line[]) => lines.filter((l) => l.kind === "yearly");
const total = (lines: Line[]) => lines.reduce((s, l) => s + l.amount, 0);
const of = (lines: Line[], name: string) => lines.filter((l) => l.name === name);
const i1 = (lines: Line[]) => of(lines, "Instalment 1 of 4")[0];
const brief = (lines: Line[]) => lines.map((l) => [l.name, l.dueDate, l.amount]);

describe("what a class asks of a student", () => {
  it("is the yearly fee in its instalments, the separate fees on their dates and, for a new student, the admission fees on the day of admission", () => {
    expect(brief(first(CLASS, { ...NEW, admissionDate: "2026-06-20" }))).toEqual([
      ["Instalment 1 of 4", "2026-04-10", 5000],
      ["Admission fee", "2026-06-20", 5000],
      ["Instalment 2 of 4", "2026-07-10", 5000],
      ["Exam fee", "2026-09-15", 600],
      ["Instalment 3 of 4", "2026-10-10", 5000],
      ["Instalment 4 of 4", "2027-01-10", 5000],
    ]);
    expect(of(first(CLASS, { ...NEW, type: "old" }), "Admission fee")).toEqual([]);
  });

  it("takes an optional fee only when it is chosen", () => {
    expect(of(first(), "Uniform")).toEqual([]);
    expect(brief(of(first(CLASS, NEW, "2026-04-01", [{ itemId: "u", name: "Uniform" }]), "Uniform"))).toEqual([["Uniform", "2026-04-10", 1500]]);
  });

  it("with no way of paying chosen is one yearly fee, due in the first month; instalments that do not add up are split again equally", () => {
    expect(brief(yearly(first({ items: items(), plan: null })))).toEqual([["Yearly fee", "2026-04-10", 20000]]);
    expect(yearly(first({ items: items({ tuition: 19001 }), plan: plan([5000, 5000, 5000, 5000]) })).map((l) => l.amount)).toEqual([5250, 5250, 5250, 5251]);
  });

  it("keeps an admission date outside the session inside it", () => {
    expect(of(first(CLASS, { ...NEW, admissionDate: "2025-01-01" }), "Admission fee")[0].dueDate).toBe("2026-04-01");
  });
});

describe("a class whose old students pay differently", () => {
  /** Old students: tuition 14,000, no exam fee, 1,000 at admission, and a fee of their own that new students do not pay. */
  const old = (): StructureCalc["items"] => [
    ...items().map((i) => (i.id === "t" ? { ...i, oldAmount: 14000 } : i.id === "e" ? { ...i, oldAmount: 0 } : i.id === "j" ? { ...i, oldAmount: 1000 } : i)),
    { id: "r", name: "Re-registration", group: "separate", amount: 0, oldAmount: 300, dueDate: "2026-04-20", optional: false },
  ];
  const OLD: Joining = { ...NEW, type: "old" };

  it("asks each kind of student their own amounts, and no fee that is nothing for them", () => {
    const structure = { items: old(), plan: plan([5000, 5000, 5000, 5000]) };
    expect(brief(first(structure, OLD))).toEqual([
      ["Admission fee", "2026-04-01", 1000],
      ["Instalment 1 of 4", "2026-04-10", 4000],
      ["Re-registration", "2026-04-20", 300],
      ["Instalment 2 of 4", "2026-07-10", 4000],
      ["Instalment 3 of 4", "2026-10-10", 4000],
      ["Instalment 4 of 4", "2027-01-10", 4000],
    ]);
    expect(brief(first(structure))).toEqual(brief(first(CLASS)));
  });

  it("splits an old student's yearly fee equally where the instalments are equal, and in the same shares where the school wrote them", () => {
    const equal = { items: old().map((i) => (i.id === "t" ? { ...i, amount: 19001, oldAmount: 18000 } : i)), plan: plan([5250, 5250, 5250, 5251]) };
    expect(yearly(first(equal, OLD)).map((l) => l.amount)).toEqual([5000, 5000, 5000, 5000]);
    const own = { items: old(), plan: plan([8000, 4000, 4000, 4000]) };
    expect(yearly(first(own, OLD)).map((l) => l.amount)).toEqual([6400, 3200, 3200, 3200]);
    expect(yearly(first(own)).map((l) => l.amount)).toEqual([8000, 4000, 4000, 4000]);
  });

  it("keeps the school's instalment amounts for old students when only they pay a yearly fee", () => {
    const structure = { items: [{ id: "t", name: "Tuition fee", group: "yearly" as const, amount: 0, oldAmount: 20000, dueDate: null, optional: false }], plan: plan([8000, 4000, 4000, 4000]) };
    expect(yearly(first(structure, OLD)).map((l) => l.amount)).toEqual([8000, 4000, 4000, 4000]);
    expect(first(structure)).toEqual([]);
  });
});

describe("what a student who leaves is asked", () => {
  /** The class's fees as they stand on a student, without a discount. */
  const standing = (lines = first(CLASS, NEW, "2026-04-01", [{ itemId: "u", name: "Uniform" }]), money: Money = new Map()) => figure(lines, money, null, "2026-11-28", "2026-04-01").lines;

  it("is the yearly fee for the months studied (the leaving month in full), the admission fees and every other fee fallen due by then", () => {
    const fee = leavingFee(standing(), SESSION, "2026-04-01", "2026-11");
    expect(fee).toMatchObject({ monthsCharged: 8, sessionMonths: 12, total: 13333 + 5000 + 1500 + 600 });
    expect(fee.parts).toEqual([
      { name: "Yearly fee (8 of 12 months)", amount: 13333 },
      { name: "Admission fee", amount: 5000 },
      { name: "Uniform", amount: 1500 },
      { name: "Exam fee", amount: 600 },
    ]);
    // Before September the exam fee had not fallen due.
    expect(leavingFee(standing(), SESSION, "2026-04-01", "2026-08").total).toBe(8333 + 5000 + 1500);
  });

  it("is the whole yearly fee for the whole session, to the paisa", () => {
    const lines = standing(first({ items: items({ tuition: 18000.5 }), plan: null }));
    expect(leavingFee(lines, SESSION, "2026-04-01", "2027-03").parts[0]).toEqual({ name: "Yearly fee (12 of 12 months)", amount: 20000.5 });
  });

  it("counts a student who joined in the middle from their own month", () => {
    expect(leavingFee(standing(), SESSION, "2026-09-20", "2026-11")).toMatchObject({ monthsCharged: 3, sessionMonths: 12 });
    expect(leavingFee(standing(), SESSION, "2026-09-20", "2026-11").parts[0]).toEqual({ name: "Yearly fee (3 of 12 months)", amount: 5000 });
    expect(monthsOfLeaving(SESSION, "2026-09-20")).toEqual(["2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02", "2027-03"]);
  });

  it("works from what is asked after the discount", () => {
    const lines = figure(first(), new Map(), { mode: "percent", value: 10 }, "2026-11-28", "2026-04-01").lines;
    expect(leavingFee(lines, SESSION, "2026-04-01", "2026-09").parts[0]).toEqual({ name: "Yearly fee (6 of 12 months)", amount: 9000 });
  });
});

describe("where each fee stands", () => {
  const stand = (lines: Line[], today: string, joined = "2026-04-01", money: Money = new Map()) => figure(lines, money, null, today, joined);

  it("is upcoming before its date, due on it, late after it; one dated before the student joined is due, never late", () => {
    const lines = first();
    expect(stand(lines, "2026-07-10").lines.map((l) => l.status).slice(0, 4)).toEqual(["late", "late", "due", "upcoming"]);
    const joinedLate = stand(lines, "2026-11-28", "2026-11-20");
    expect(joinedLate.lines.filter((l) => l.status === "late")).toEqual([]);
    expect(joinedLate.totals).toMatchObject({ total: 25600, paid: 0, due: 25600, dueNow: 20600, late: 0 });
  });

  it("adds up what is paid and what is left", () => {
    const lines = first();
    const f = stand(lines, "2026-05-01", "2026-04-01", paid([[lines[0], 5000], [lines[1], 2000]]));
    expect(f.totals).toMatchObject({ total: 25600, paid: 7000, due: 18600, dueNow: 3000, late: 3000 });
    expect(f.lines[0]).toMatchObject({ status: "paid", due: 0 });
  });
});

describe("when the class's fees change", () => {
  const change = (lines: Line[], structure: StructureCalc, today: string, money: Money = new Map(), who = NEW) =>
    mergeLines(lines, wantedLines(structure, who, []), { money, today, since: today, newId: ids });

  it("a fee already in force on its date stays; the rest of the new yearly fee is spread over the dates ahead", () => {
    const lines = first();
    const raised = change(lines, { items: items({ tuition: 22000 }), plan: plan([6000, 6000, 6000, 6000]) }, "2026-06-01");
    expect(yearly(raised).map((l) => l.amount)).toEqual([5000, 6333, 6333, 6334]);
    expect(total(yearly(raised))).toBe(24000);
    expect(raised.find((l) => l.id === lines[0].id)).toBeTruthy();
  });

  it("a mistake made while setting the fees late can be corrected: back-dated and unpaid is not locked", () => {
    const lines = first(CLASS, NEW, "2026-11-28");
    const fixed = change(lines, { items: items({ tuition: 6000 }), plan: plan([2000, 2000, 2000, 2000]) }, "2026-11-28");
    expect(yearly(fixed).map((l) => l.amount)).toEqual([2000, 2000, 2000, 2000]);
  });

  it("money paid locks a fee even when it was set late", () => {
    const lines = first(CLASS, NEW, "2026-11-28");
    const raised = change(lines, { items: items({ tuition: 22000 }), plan: plan([6000, 6000, 6000, 6000]) }, "2026-11-29", paid([[i1(lines), 100]]));
    expect(yearly(raised).map((l) => l.amount)).toEqual([5000, 6333, 6333, 6334]);
  });

  it("another way of paying never bills the same money twice", () => {
    const monthly = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2026, 3 + i, 10)).toISOString().slice(0, 10));
    const lines = first();
    const next = change(lines, { items: items(), plan: { instalments: monthly.map((dueDate, i) => ({ dueDate, amount: i === 11 ? 1674 : 1666 })) } }, "2026-05-01", paid([[i1(lines), 5000]]));
    expect(total(yearly(next))).toBe(20000);
    expect(yearly(next)[0]).toMatchObject({ amount: 5000, dueDate: "2026-04-10" });
    expect(yearly(next)[1].dueDate).toBe("2026-05-10");
  });

  it("another class: what was paid is not asked again, the yearly fee becomes the new class's, a fee of the same name is not billed twice", () => {
    const lines = first();
    const money = paid([[i1(lines), 5000], [of(lines, "Admission fee")[0], 5000]]);
    const other: StructureCalc = {
      items: [
        { id: "x1", name: "School fee", group: "yearly", amount: 30000, oldAmount: 30000, dueDate: null, optional: false },
        { id: "x2", name: "admission FEE", group: "admission", amount: 8000, oldAmount: 0, dueDate: null, optional: false },
        { id: "x3", name: "Lab fee", group: "separate", amount: 900, oldAmount: 900, dueDate: "2026-12-01", optional: false },
      ],
      plan: plan([7500, 7500, 7500, 7500]),
    };
    const moved = change(lines, other, "2026-05-01", money);
    expect(total(yearly(moved))).toBe(30000);
    expect(of(moved, "Admission fee")).toHaveLength(1);
    expect(of(moved, "Admission fee")[0].amount).toBe(5000);
    expect(of(moved, "Exam fee")).toEqual([]);
    expect(of(moved, "Lab fee")).toHaveLength(1);
  });

  it("a fee taken off the class goes, unless it is locked", () => {
    const lines = first();
    const without: StructureCalc = { items: items().filter((i) => i.id !== "e" && i.id !== "j"), plan: CLASS.plan };
    expect(of(change(lines, without, "2026-05-01"), "Exam fee")).toEqual([]);
    expect(of(change(lines, without, "2026-05-01"), "Admission fee")).toHaveLength(1);
    expect(of(change(lines, without, "2026-10-01"), "Exam fee")).toHaveLength(1);
  });

  it("when every date ahead is gone, what a raise adds is one balance to pay", () => {
    const lines = first();
    const raised = change(lines, { items: items({ tuition: 19000 }), plan: plan([5250, 5250, 5250, 5250]) }, "2027-02-01");
    expect(yearly(raised).at(-1)).toMatchObject({ name: "Balance of yearly fee", dueDate: "2027-02-01", amount: 1000 });
    expect(total(yearly(raised))).toBe(21000);
  });
});

describe("a student's discount", () => {
  const lines = first();
  const off = (discount: { mode: "amount" | "percent"; value: number }, money: Money = new Map()) => figure(lines, money, discount, "2026-05-01", "2026-04-01");

  it("is spread over the yearly fee's instalments: an amount once, not on every instalment", () => {
    const f = off({ mode: "amount", value: 5000 });
    expect(f.totals.total).toBe(20600);
    expect(f.lines.filter((l) => l.kind === "yearly").map((l) => l.discount)).toEqual([1250, 1250, 1250, 1250]);
    expect(f.lines.find((l) => l.name === "Admission fee")!.discount).toBe(0);
    expect(off({ mode: "percent", value: 10 }).totals.total).toBe(23600);
  });

  it("stays where it was after the discounted amount is paid", () => {
    const f = off({ mode: "amount", value: 1000 }, paid([[i1(lines), 4750]]));
    expect(f.lines.find((l) => l.id === i1(lines).id)).toMatchObject({ discount: 250, due: 0, status: "paid" });
    expect(f.totals.due).toBe(24600 - 4750);
  });

  it("only takes off what is still unpaid", () => {
    const f = off({ mode: "amount", value: 20000 }, paid([[i1(lines), 5000]]));
    expect(f.totals.discount).toBe(15000);
    expect(f.lines.find((l) => l.id === i1(lines).id)).toMatchObject({ discount: 0, paid: 5000 });
  });
});

describe("where a payment goes", () => {
  it("to the oldest fee first, in parts when it is not enough", () => {
    const f = figure(first(), new Map(), null, "2026-11-28", "2026-04-01");
    expect(allocate(f.lines, 11000).map((a) => [a.name, a.amount])).toEqual([
      ["Admission fee", 5000],
      ["Instalment 1 of 4", 5000],
      ["Instalment 2 of 4", 1000],
    ]);
  });

  it("the whole yearly fee at once takes the discount, only while nothing of it is paid", () => {
    const lines = first();
    const f = figure(lines, new Map(), null, "2026-04-05", "2026-04-01");
    const offer = onceOffer({ percent: 5, lastDay: "2026-04-30", itemIds: [] }, CLASS.items, f.lines)!;
    expect(offer).toEqual({ percent: 5, lastDay: "2026-04-30", yearly: 20000, off: 1000, pay: 19000 });
    const rows = allocateOnce(f.lines, offer, 24000);
    expect(rows.filter((r) => r.off > 0).reduce((s, r) => s + r.off, 0)).toBe(1000);
    expect(rows.reduce((s, r) => s + r.amount, 0)).toBe(24000);
    const after = figure(lines, new Map(rows.map((r) => [r.lineId, { paid: r.amount, off: r.off }])), null, "2026-04-05", "2026-04-01");
    expect(after.lines.filter((l) => l.kind === "yearly").every((l) => l.status === "paid")).toBe(true);
    expect(after.totals.due).toBe(25600 - 1000 - 24000);
    expect(onceOffer({ percent: 5, lastDay: "2026-04-30", itemIds: [] }, CLASS.items, after.lines)).toBeNull();
  });

  it("the discount at once may be only on some yearly fees", () => {
    const f = figure(first(), new Map(), null, "2026-04-05", "2026-04-01");
    expect(onceOffer({ percent: 10, lastDay: "2026-04-30", itemIds: ["t"] }, CLASS.items, f.lines)).toMatchObject({ off: 1800, pay: 18200 });
  });
});

describe("a student's own fees", () => {
  const lines = first();

  it("change, add and remove fees; one with money on it stays and never drops below it", () => {
    const money = paid([[i1(lines), 3000]]);
    const rows = [
      { id: i1(lines).id, name: "Instalment 1 of 4", dueDate: "2026-04-10", amount: 4000 },
      { name: "Special coaching", dueDate: "2026-08-01", amount: 700 },
    ];
    const made = customLines(lines, money, rows, "2026-05-01", ids);
    expect(made.problems).toEqual([]);
    expect(brief(made.lines)).toEqual([
      ["Instalment 1 of 4", "2026-04-10", 4000],
      ["Special coaching", "2026-08-01", 700],
    ]);
    expect(customLines(lines, money, [{ ...rows[0], amount: 2000 }], "2026-05-01", ids).problems).toEqual([{ path: "lines.0.amount", message: "₹3,000 is already paid on this fee" }]);
    expect(customLines(lines, money, [rows[1]], "2026-05-01", ids).problems).toEqual([{ path: "lines", message: "Instalment 1 of 4 has money paid on it, so it stays" }]);
  });

  it("settling a student who leaves keeps what was paid and asks only for the total the school decides", () => {
    const money = paid([[lines[0], 5000], [lines[1], 5000]]);
    const settled = settleLines(lines, money, 12000, "2026-11-28", ids);
    expect(brief(settled)).toEqual([
      ["Admission fee", "2026-04-01", 5000],
      ["Instalment 1 of 4", "2026-04-10", 5000],
      ["Final settlement", "2026-11-28", 2000],
    ]);
    expect(figure(settled, money, null, "2026-11-28", "2026-04-01").totals).toMatchObject({ total: 12000, paid: 10000, due: 2000 });
    expect(total(settleLines(lines, money, 10000, "2026-11-28", ids))).toBe(10000);
  });
});
