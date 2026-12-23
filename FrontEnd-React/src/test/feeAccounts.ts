import type { FeeAccount, FeeLine, FeePayment, StudentFeeList, StudentFeeRow } from "../types";

/** One student's account and the school's student fee list, as the server sends them (docs/fees.md), for the fee pages' tests. */
export const line = (id: string, name: string, dueDate: string, amount: number, over: Partial<FeeLine> = {}): FeeLine => ({
  id,
  kind: "yearly",
  name,
  dueDate,
  amount,
  discount: 0,
  off: 0,
  net: amount,
  paid: 0,
  due: amount,
  status: "upcoming",
  optional: false,
  addedBy: null,
  ...over,
});

export const payment = (id: string, number: string, amount: number, over: Partial<FeePayment> = {}): FeePayment => ({
  id,
  number,
  paidOn: "2026-11-02",
  mode: "cash",
  reference: null,
  amount,
  off: 0,
  note: null,
  status: "valid",
  clearance: null,
  source: "entry",
  advance: 0,
  receivedBy: "Asha Verma",
  createdAt: "2026-11-02T05:00:00.000Z",
  lines: [{ name: "Admission fee", amount, off: 0, left: 0 }],
  after: { paid: amount, due: 15000, advance: 0, now: 10000, next: { date: "2027-01-10", amount: 5000, names: ["Instalment 2 of 2"] } },
  cancelled: null,
  ...over,
});

export const ACCOUNT: FeeAccount = {
  student: {
    id: "s1",
    name: "Ravi Kumar",
    admissionNumber: "ADM-2026-0001",
    classLabel: "Class 5",
    status: "active",
    admissionDate: "2026-04-05",
    guardians: [{ name: "Suresh Kumar", relation: "Father", mobile: "9876543210" }],
  },
  school: { name: "Sunrise Public School", address: "12 MG Road, Bhopal", phone: "0755 400000", email: null, board: "CBSE", affiliationNumber: "1030123", logoUrl: "" },
  year: { id: "y1", name: "2026-2027", status: "active", startDate: "2026-04-01", endDate: "2027-03-31" },
  years: [{ id: "y1", name: "2026-2027", due: 15000 }],
  coming: { due: 15000, now: 10000, next: { date: "2027-01-10", amount: 5000, names: ["Instalment 2 of 2"] }, cheques: [] },
  today: "2026-11-28",
  classId: "c5",
  type: "new",
  custom: false,
  lateFine: null,
  discount: null,
  optional: [{ itemId: "u", name: "Uniform", amount: 1500, dueDate: "2026-12-10", chosen: false, locked: false }],
  lines: [
    line("l1", "Admission fee", "2026-04-05", 5000, { kind: "admission", paid: 5000, due: 0, status: "paid" }),
    line("l2", "Instalment 1 of 2", "2026-04-10", 10000, { status: "late" }),
    line("l3", "Instalment 2 of 2", "2027-01-10", 5000, { status: "upcoming" }),
  ],
  totals: { total: 20000, discount: 0, paid: 5000, due: 15000, dueNow: 10000, late: 10000, refunded: 0, received: 5000, advance: 0, pending: 0 },
  onceOffer: null,
  payments: [payment("p1", "2026-2027/0001", 5000)],
  refunds: [],
  settlement: null,
  waivedFines: [],
  bus: null,
  busStop: null,
};

export const row = (studentId: string, name: string, over: Partial<StudentFeeRow> = {}): StudentFeeRow => ({
  studentId,
  name,
  admissionNumber: `ADM-${studentId}`,
  classId: "c5",
  classLabel: "Class 5",
  type: "new",
  custom: false,
  total: 20000,
  paid: 5000,
  due: 15000,
  dueNow: 10000,
  late: 10000,
  previousDue: 0,
  left: false,
  guardian: { name: "Suresh Kumar", mobile: "9876543210" },
  ...over,
});

export const LIST: StudentFeeList = {
  year: { id: "y1", name: "2026-2027", status: "active", startDate: "2026-04-01", endDate: "2027-03-31" },
  today: "2026-11-28",
  summary: { total: 40000, paid: 25000, due: 15000, dueNow: 10000, late: 10000, today: 2500, students: 2, previousDue: 700 },
  classes: [
    { id: "c5", name: "Class 5", students: 2, total: 40000, paid: 25000, due: 15000, dueNow: 10000 },
    { id: "c6", name: "Class 6", students: 0, total: 0, paid: 0, due: 0, dueNow: 0 },
  ],
  items: null,
  count: 0,
  page: 1,
  pageSize: 50,
};

export const CLASS_LIST: StudentFeeList = {
  ...LIST,
  items: [row("s1", "Ravi Kumar", { previousDue: 700 }), row("s2", "Sita Rao", { type: "old", paid: 20000, due: 0, dueNow: 0, late: 0 })],
  count: 2,
};
