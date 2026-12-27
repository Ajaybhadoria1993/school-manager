import { describe, expect, it } from "vitest";
import type { ClassFees, FeeItem } from "../../types";
import { busMonthName, monthsOf, countWords, dayInIndia, daysLate, discountPlan, dueNowLines, equalSplit, feeNameChoices, fieldErrorsOf, fitsRupees, lateFeeFor, newPaymentKey, perDayRate, nextFee, ordinal, payNowRows, planDates, studentPlan, rupees, rupeesInWords, sumOf, whatsappLink, whereMoneyGoes } from "../fees";

describe("fee words and sums", () => {
  it("writes an amount in words, the Indian way, as a receipt does", () => {
    expect(rupeesInWords(0)).toBe("Rupees Zero Only");
    expect(rupeesInWords(7)).toBe("Rupees Seven Only");
    expect(rupeesInWords(115)).toBe("Rupees One Hundred Fifteen Only");
    expect(rupeesInWords(27600)).toBe("Rupees Twenty Seven Thousand Six Hundred Only");
    expect(rupeesInWords(1250000)).toBe("Rupees Twelve Lakh Fifty Thousand Only");
    expect(rupeesInWords(10000001)).toBe("Rupees One Crore One Only");
    expect(rupeesInWords(100.5)).toBe("Rupees One Hundred and Fifty Paise Only");
  });

  it("offers a fee the names known here first, then the usual ones, each once, without instalments or names other rows have", () => {
    const choices = feeNameChoices(["Abacus", "Instalment 1 of 4", "tuition fee", "Abacus"], ["Exam Fee"]);
    expect(choices.slice(0, 2)).toEqual(["Abacus", "tuition fee"]);
    expect(choices).toContain("Library fee");
    expect(choices.filter((n) => n.toLowerCase() === "tuition fee")).toHaveLength(1);
    expect(choices.some((n) => /^instalment/i.test(n))).toBe(false);
    expect(choices.some((n) => n.toLowerCase() === "exam fee")).toBe(false);
  });

  it("makes a WhatsApp link to a parent's number with the message written", () => {
    expect(whatsappLink("9876543210", "Fee ₹100 due & pending")).toBe("https://wa.me/919876543210?text=Fee%20%E2%82%B9100%20due%20%26%20pending");
  });

  it("writes rupees the Indian way, with paise only when there are some", () => {
    expect(rupees(1234567)).toBe("₹12,34,567");
    expect(rupees(33.3)).toBe("₹33.30");
  });

  it("splits an amount into equal whole rupees, the last taking what is left over (as the server does)", () => {
    expect(equalSplit(20000, 4)).toEqual([5000, 5000, 5000, 5000]);
    expect(equalSplit(21001, 4)).toEqual([5250, 5250, 5250, 5251]);
    expect(equalSplit(100.5, 4)).toEqual([25, 25, 25, 25.5]);
    expect(equalSplit(1, 3)).toEqual([0.33, 0.33, 0.34]);
  });

  it("gives the due dates of a way of paying: the 10th of the first month of each period of the session", () => {
    const dates = (type: "monthly" | "quarterly" | "half_yearly" | "once") => planDates(type, "2026-04-01", "2027-03-31");
    expect(dates("monthly")).toHaveLength(12);
    expect(dates("monthly")[11]).toBe("2027-03-10");
    expect(dates("quarterly")).toEqual(["2026-04-10", "2026-07-10", "2026-10-10", "2027-01-10"]);
    expect(dates("half_yearly")).toEqual(["2026-04-10", "2026-10-10"]);
    expect(dates("once")).toEqual(["2026-04-10"]);
    // A session that starts after the 10th, or is shorter than a year, keeps every date inside it.
    expect(planDates("quarterly", "2026-06-15", "2027-02-28")).toEqual(["2026-06-15", "2026-09-10", "2026-12-10"]);
  });

  it("counts, numbers and reads the server's word about each box", () => {
    expect([1, 2, 3, 4, 11, 12].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th"]);
    expect(countWords(1, "class", "classes")).toBe("1 class");
    expect(countWords(2, "student")).toBe("2 students");
    expect(fieldErrorsOf("x", () => ({ details: [{ path: "name", message: "A" }, { path: "name", message: "B" }] }))).toEqual({ name: "A" });
  });
});

describe("rupees with a minus", () => {
  it("puts the minus before the rupee sign", () => {
    expect(rupees(-45545.16)).toBe("-₹45,545.16");
    expect(rupees(-500)).toBe("-₹500");
    expect(rupees(500)).toBe("₹500");
  });
});

describe("the fee structure cards (2026-12-07)", () => {
  const fee = (group: FeeItem["group"], amount: number, oldAmount: number, optional = false) => ({ id: String(amount), name: "Fee", group, amount, oldAmount, dueDate: null, optional, refundable: false, sectionId: group }) as FeeItem;
  const klass = { items: [fee("admission", 5000, 0), fee("yearly", 17000, 14000), fee("separate", 600, 600), fee("separate", 1500, 1500, true)] } as ClassFees;

  it("sums a kind of fee as new or old students pay it, leaving out the fees paid only if wanted", () => {
    expect(sumOf(klass, "admission", "new")).toBe(5000);
    expect(sumOf(klass, "admission", "old")).toBe(0);
    expect(sumOf(klass, "yearly", "old")).toBe(14000);
    expect(sumOf(klass, "separate", "new")).toBe(600);
  });

  it("writes when the fees changed as its day in India", () => {
    expect(dayInIndia("2026-11-28T08:30:00.000Z")).toBe("28 Nov 2026");
    // 11 pm in London on 30 Nov is already 1 Dec in India.
    expect(dayInIndia("2026-11-30T23:00:00.000Z")).toBe("1 Dec 2026");
  });
});

describe("where a payment goes (2026-12-07, owner: a part payment stays on record and the rest joins the next)", () => {
  const l = (id: string, due: number, status: "paid" | "due" | "late" | "upcoming" = "upcoming", paid = 0) => ({ id, name: `Fee ${id}`, due, paid, amount: due + paid, status });

  it("fills the oldest fee first, as the server does", () => {
    const lines = [l("a", 0, "paid", 5000), l("b", 2500, "late"), l("c", 2500, "due"), l("d", 2500)];
    expect(whereMoneyGoes(lines, 1500)).toEqual([{ id: "b", name: "Fee b", before: 2500, amount: 1500, after: 1000 }]);
    expect(whereMoneyGoes(lines, 4000)).toEqual([
      { id: "b", name: "Fee b", before: 2500, amount: 2500, after: 0 },
      { id: "c", name: "Fee c", before: 2500, amount: 1500, after: 1000 },
    ]);
  });

  it("works in paise, and gives nothing for no amount", () => {
    expect(whereMoneyGoes([l("a", 100.5), l("b", 50)], 100.75)).toEqual([
      { id: "a", name: "Fee a", before: 100.5, amount: 100.5, after: 0 },
      { id: "b", name: "Fee b", before: 50, amount: 0.25, after: 49.75 },
    ]);
    expect(whereMoneyGoes([l("a", 100)], 0)).toEqual([]);
    expect(whereMoneyGoes([l("a", 100)], Number.NaN)).toEqual([]);
  });

  it("lists what is to be paid now: the fees due today or gone by, unpaid or part paid", () => {
    const lines = [l("a", 0, "paid", 5000), l("b", 1000, "late", 1500), l("c", 2500, "due"), l("d", 2500)];
    expect(dueNowLines(lines).map((x) => x.id)).toEqual(["b", "c"]);
  });
});

describe("to pay now, a line for instalments together (2026-12-07, owner)", () => {
  const l = (id: string, name: string, kind: "admission" | "yearly" | "separate", due: number, status: "due" | "late" | "upcoming" | "paid" = "late") => ({ id, name, kind, due, status });

  it("puts instalments one after another on one line, with what is paid up to it", () => {
    const rows = payNowRows([l("a", "Admission fee", "admission", 5000), l("b", "Instalment 3 of 4", "yearly", 1000), l("c", "Instalment 4 of 4", "yearly", 2500, "due"), l("d", "Exam fee", "separate", 600, "due"), l("e", "Later", "yearly", 9, "upcoming")]);
    expect(rows.map((r) => [r.label, r.amount, r.upTo, r.lines.map((x) => x.id)])).toEqual([
      ["Admission fee", 5000, 5000, ["a"]],
      ["Instalments 3 + 4 of 4", 3500, 8500, ["b", "c"]],
      ["Exam fee", 600, 9100, ["d"]],
    ]);
  });

  it("keeps instalments apart when another fee falls between them, and names others with a plus", () => {
    const rows = payNowRows([l("a", "Instalment 1 of 4", "yearly", 100), l("b", "Exam fee", "separate", 50), l("c", "Instalment 2 of 4", "yearly", 100), l("d", "Term 1", "yearly", 10), l("e", "Term 2", "yearly", 10)]);
    expect(rows.map((r) => r.label)).toEqual(["Instalment 1 of 4", "Exam fee", "Instalment 2 of 4 + Term 1 + Term 2"]);
  });
});

describe("how one student pays the yearly fee (2026-12-07, owner)", () => {
  const year = { startDate: "2026-04-01", endDate: "2027-03-31" };
  const y = (name: string, dueDate: string, amount: number, paid = 0) => ({ kind: "yearly", name, dueDate, amount, paid, off: 0 });
  const quarters = [y("Instalment 1 of 4", "2026-04-10", 5000, 5000), y("Instalment 2 of 4", "2026-07-10", 5000, 2000), y("Instalment 3 of 4", "2026-10-10", 5000), y("Instalment 4 of 4", "2027-01-10", 5000)];

  // 2026-12-27 (owner): one paid in part keeps only what is on it; its rest is placed again with the unpaid ones.
  it("keeps the instalments with money on them, a part paid only for what is on it; the rest is what is placed again", () => {
    const plan = studentPlan([...quarters, { kind: "admission", name: "Admission fee", dueDate: "2026-04-01", amount: 5000, paid: 0, off: 0 }], year, "2026-08-01");
    expect(plan.kept.map((l) => l.name)).toEqual(["Instalment 1 of 4", "Instalment 2 of 4"]);
    expect(plan.kept.map((l) => l.amount)).toEqual([5000, 2000]);
    expect(plan.rest).toBe(13000);
    // What is left of the part paid stands on its own day: no way of the list, so Custom.
    expect(plan.type).toBe("custom");
    expect(plan.rows).toEqual([{ dueDate: "2026-07-10", amount: 3000 }, { dueDate: "2026-10-10", amount: 5000 }, { dueDate: "2027-01-10", amount: 5000 }]);
  });

  it("a way of paying gives the days after the last kept one, the rest split equally", () => {
    const plan = studentPlan(quarters, year, "2026-08-01");
    expect(plan.rowsOf("monthly").map((r) => r.dueDate)).toEqual(["2026-08-10", "2026-09-10", "2026-10-10", "2026-11-10", "2026-12-10", "2027-01-10", "2027-02-10", "2027-03-10"]);
    expect(plan.rowsOf("monthly")[0].amount).toBe(1625);
    // Once: its day passed with the kept ones, so the rest is asked today.
    expect(plan.rowsOf("once")).toEqual([{ dueDate: "2026-08-01", amount: 13000 }]);
  });

  it("with nothing paid, every way starts from the session's first days; days of the school's own are Custom", () => {
    const fresh = quarters.map((l) => ({ ...l, paid: 0 }));
    expect(studentPlan(fresh, year, "2026-04-05")).toMatchObject({ kept: [], rest: 20000, type: "quarterly" });
    expect(studentPlan(fresh, year, "2026-04-05").rowsOf("once")).toEqual([{ dueDate: "2026-04-10", amount: 20000 }]);
    expect(studentPlan([y("Yearly fee", "2026-05-03", 20000)], year, "2026-04-05").type).toBe("custom");
  });
});

describe("a rupee box (2026-12-07, owner: not more than 6 digits)", () => {
  it("takes up to six digits before the point, paise after it", () => {
    for (const ok of ["", "0", "999999", "999999.50", "12.5"]) expect(fitsRupees(ok), ok).toBe(true);
    for (const no of ["1000000", "1234567.5"]) expect(fitsRupees(no), no).toBe(false);
  });
});

describe("what a discount does (2026-12-07, owner: on what is left or on the whole fee, shown fee by fee)", () => {
  const l = (id: string, kind: string, name: string, dueDate: string, amount: number, paid = 0) => ({ id, kind, name, dueDate, amount, paid, off: 0 });
  const lines = [l("a", "admission", "Admission fee", "2026-04-01", 5000, 5000), l("1", "yearly", "Instalment 1 of 4", "2026-04-10", 5000, 5000), l("2", "yearly", "Instalment 2 of 4", "2026-07-10", 5000, 2000), l("3", "yearly", "Instalment 3 of 4", "2026-10-10", 5000), l("4", "yearly", "Instalment 4 of 4", "2027-01-10", 5000)];

  it("10% of what is left: on every instalment left, never on what is paid", () => {
    const plan = discountPlan(lines, { mode: "percent", value: 10, on: "left" });
    expect(plan).toMatchObject({ whole: 20000, paid: 7000, left: 13000, off: 1300, after: 11700, tooMuch: false });
    expect(plan.rows.map((r) => [r.name, r.left, r.off, r.after])).toEqual([
      ["Instalment 2 of 4", 3000, 433, 2567],
      ["Instalment 3 of 4", 5000, 433, 4567],
      ["Instalment 4 of 4", 5000, 434, 4566],
    ]);
  });

  it("10% of the whole yearly fee comes off what is left; an amount the same way; more than is left is too much", () => {
    expect(discountPlan(lines, { mode: "percent", value: 10, on: "total" })).toMatchObject({ off: 2000, after: 11000 });
    expect(discountPlan(lines, { mode: "amount", value: 3000, on: "left" })).toMatchObject({ off: 3000, after: 10000 });
    expect(discountPlan(lines, { mode: "amount", value: 14000, on: "left" })).toMatchObject({ off: 13000, tooMuch: true });
    expect(discountPlan(lines, { mode: "amount", value: Number(""), on: "left" })).toMatchObject({ off: 0, after: 13000 });
  });
});

describe("monthsOf and busMonthName", () => {
  it("lists every month of a session, across the new year, as the server names the bus fee", () => {
    expect(monthsOf("2026-04-01", "2027-03-31")).toEqual(["2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02", "2027-03"]);
    expect(monthsOf("2026-06-15", "2026-08-01")).toEqual(["2026-06", "2026-07", "2026-08"]);
    expect(busMonthName("2027-01")).toBe("Bus fee: January 2027");
  });
});

describe("newPaymentKey", () => {
  it("is a random UUID the server accepts, new each time", () => {
    const keys = Array.from({ length: 500 }, newPaymentKey);
    for (const k of keys) expect(k).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(new Set(keys).size).toBe(500);
  });
});

describe("nextFee", () => {
  it("is the earliest day a fee is still owed after today, with all that falls due that day, in paise", () => {
    const l = (dueDate: string, due: number, status = "upcoming") => ({ dueDate, due, status });
    expect(nextFee([l("2026-04-10", 500, "late"), l("2027-02-10", 100), l("2027-01-10", 0.1), l("2027-01-10", 0.2), l("2026-12-10", 0, "paid")])).toEqual({ dueDate: "2027-01-10", amount: 0.3 });
    expect(nextFee([l("2026-04-10", 500, "late"), l("2027-01-10", 0)])).toBeNull();
  });
});

describe("the late fee of a payment (2026-12-22)", () => {
  it("counts the days from the due date to the day paid, never below 0", () => {
    expect(daysLate("2026-04-10", "2026-11-28")).toBe(232);
    expect(daysLate("2026-11-28", "2026-11-28")).toBe(0);
    expect(daysLate("2027-01-10", "2026-11-28")).toBe(0);
    expect(daysLate("", "2026-11-28")).toBe(0);
  });

  it("is the days times the amount for a day, in paise, or nothing when no amount for a day is typed", () => {
    expect(lateFeeFor(232, 1)).toBe(232);
    expect(lateFeeFor(3, 0.1)).toBe(0.3);
    expect(lateFeeFor(10, 12.5)).toBe(125);
    expect(lateFeeFor(0, 5)).toBe(0);
    expect(lateFeeFor(5, Number.NaN)).toBe(0);
    expect(lateFeeFor(5, -2)).toBe(0);
  });
});

describe("the amount for a day a late fee starts from", () => {
  it("is the school's rule as an amount for each day, or nothing without a rule", () => {
    expect(perDayRate(null)).toBe("");
    expect(perDayRate({ per: "day", amount: 10 })).toBe("10");
    expect(perDayRate({ per: "month", amount: 300 })).toBe("10");
    expect(perDayRate({ per: "month", amount: 100 })).toBe("3.33");
    expect(perDayRate({ per: "year", amount: 365 })).toBe("1");
  });
});
