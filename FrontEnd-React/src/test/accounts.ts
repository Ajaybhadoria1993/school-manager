import type { DayBook, Expense, ExpenseList, MoneySummary, PayMonth, PayPeople, Payslip, Vendor } from "../types";

/** What the accountant's pages are shown in their tests. */
export const EXPENSE: Expense = {
  id: "e1",
  number: "EXP/2026-27/0001",
  date: "2026-12-03",
  head: "Electricity",
  title: "November electricity bill",
  vendorId: "v1",
  vendorName: "City Power",
  amount: 8450,
  mode: "bank_transfer",
  reference: "TXN9981",
  billNumber: "B-77",
  note: null,
  createdBy: "Meena Accountant",
  status: "valid",
  cancelled: null,
};

export const expenseList = (items: Expense[] = [EXPENSE]): ExpenseList => ({
  year: { id: "y1", name: "2026-27" },
  items,
  total: items.length,
  page: 1,
  hasMore: false,
  spent: items.filter((i) => i.status === "valid").reduce((s, i) => s + i.amount, 0),
  count: items.filter((i) => i.status === "valid").length,
  byHead: [{ head: "Electricity", amount: 8450, count: 1 }],
});

export const OPTIONS = { heads: ["Electricity", "Water", "Other"], modes: ["cash", "upi", "cheque", "bank_transfer", "card", "online"], vendors: [{ id: "v1", name: "City Power" }] };

export const VENDOR: Vendor = { id: "v1", name: "City Power", mobile: "9876500011", address: "Civil Lines", gstin: null, note: null, active: true, paid: 8450, bills: 1 };

export const SLIP: Payslip = {
  id: "s1",
  number: "SAL/2026-27/0001",
  month: "2026-12",
  person: { type: "teacher", id: "t1", name: "Kavita Rao", post: "Teacher", employeeCode: "T-01" },
  daysInMonth: 31,
  presentDays: 20,
  absentDays: 2,
  leaveDays: 0,
  notEmployedDays: 0,
  paidLeaves: 1,
  unpaidDaysOverride: null,
  unpaidDays: 1,
  basic: 30000,
  allowances: [{ name: "House rent", amount: 5000 }],
  gross: 35000,
  lossOfPay: 1129.03,
  deductions: [{ name: "Provident fund", amount: 3600 }],
  deducted: 3600,
  adjustments: [],
  net: 30270.97,
  note: null,
  status: "draft",
  paid: null,
  reopened: [],
};

export const payMonth = (items: Payslip[] = [SLIP]): PayMonth => {
  const paid = items.filter((s) => s.status === "paid");
  const sum = (l: Payslip[]) => l.reduce((t, s) => t + s.net, 0);
  return { month: "2026-12", items, totals: { slips: items.length, gross: items.reduce((t, s) => t + s.gross, 0), net: sum(items), paid: sum(paid), toPay: sum(items.filter((s) => s.status === "draft")), paidCount: paid.length, draftCount: items.length - paid.length } };
};

export const PEOPLE: PayPeople = {
  items: [
    { type: "teacher", id: "t1", name: "Kavita Rao", post: "Teacher", employeeCode: "T-01", working: true, salary: { basic: 30000, allowances: [{ name: "House rent", amount: 5000 }], deductions: [{ name: "Provident fund", kind: "percent", value: 12 }], paidLeaves: 1, gross: 35000, updatedBy: "Meena", updatedAt: "2026-12-01T00:00:00.000Z" } },
    { type: "staff", id: "f1", name: "Ramesh Peon", post: "Peon", employeeCode: null, working: true, salary: null },
  ],
  withSalary: 1,
  without: 1,
  totals: { teachers: { people: 1, monthly: 35000 }, staff: { people: 0, monthly: 0 }, all: { people: 1, monthly: 35000 } },
};

export const DAY_BOOK: DayBook = {
  from: "2026-12-07",
  to: "2026-12-07",
  totals: { fees: 5000, events: 0, refunds: 0, expenses: 1200, salary: 0, in: 5000, out: 1200, net: 3800 },
  byMode: [
    { mode: "cash", label: "Cash", in: 5000, out: 1200 },
  ],
  cashInHand: 3800,
  entries: [
    { date: "2026-12-07", type: "fee", number: "REC/2026-27/0001", title: "Asha Verma", detail: "Tuition fee", mode: "cash", in: 5000, out: 0, paper: { kind: "fee-receipt", id: "p1" }, by: "Meena" },
    { date: "2026-12-07", type: "expense", number: "EXP/2026-27/0002", title: "Stationer", detail: "Chalk", mode: "cash", in: 0, out: 1200, paper: { kind: "expense-voucher", id: "e2" }, by: "Meena" },
  ],
  truncated: false,
  count: 2,
};

export const SUMMARY: MoneySummary = {
  from: "2026-12-07",
  to: "2026-12-07",
  totals: DAY_BOOK.totals,
  collectedBy: [{ name: "Meena", amount: 5000 }],
  expensesByHead: [{ head: "Stationery and printing", amount: 1200, count: 1 }],
  byMode: DAY_BOOK.byMode,
  months: [{ month: "2026-12", in: 5000, out: 1200, net: 3800 }],
};
