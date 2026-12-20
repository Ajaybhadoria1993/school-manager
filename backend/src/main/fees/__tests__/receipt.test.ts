import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { account, addFee, admit, auth, day, feeSchool, NEW_TOTAL, pay } from "../../../test/fees";
import { parentOf } from "../../../test/parents";
import { pdfText } from "../../../test/pdfText";
import { rs } from "../../../utils/pdf/pdfKit";
import { Notification } from "../../notifications/models/Notification";
import { Enrolment } from "../../students/models/Enrolment";
import { dueNext } from "../services/accountCalc";
import { FeeReminderJob } from "../services/feeReminders.job";

/** What a fee receipt tells a family (docs/fees.md): what is paid, what is still asked over every session, and by when. */
beforeEach(async () => {
  await seedSuperAdmin();
});

const receiptPdf = async (token: string, paymentId: string) => {
  const res = await request(app).get(`/api/v1/accounts/papers/fee-receipt/${paymentId}`).set(auth(token)).buffer(true);
  expect(res.status).toBe(200);
  return { text: pdfText(res.body as Buffer), name: res.headers["content-disposition"] as string };
};

async function withStudent(firstName = "Asha") {
  const s = await feeSchool();
  const asha = await admit(s.token, s.c1, firstName);
  await account(s.token, asha.id);
  return { ...s, asha };
}

/** The same child a year on: last session's fees unpaid, the new session asks one exam fee of 600. */
async function nextYear() {
  const s = await withStudent();
  const next = (await request(app).post("/api/v1/academics/academic-years").set(auth(s.token)).send({ name: "2027-2028", startDate: day(201), endDate: day(560) })).body.data.id as string;
  await Enrolment.create({ tenantId: s.tenantId, studentId: s.asha.id, academicYearId: next, classId: s.c2, sectionId: null, enrolledAt: new Date() });
  expect((await request(app).post(`/api/v1/academics/academic-years/${next}/activate`).set(auth(s.token))).status).toBe(200);
  await addFee(s.token, s.c2, { name: "Exam fee", group: "separate", amount: 600, dueDate: day(230) });
  return s;
}

describe("what is asked for next", () => {
  const line = (name: string, dueDate: string, due: number, status: "paid" | "due" | "late" | "upcoming") => ({ name, dueDate, due, status });

  it("adds what is due already, and takes the earliest date to come with everything on it", () => {
    expect(
      dueNext([
        line("Late", "2026-01-10", 100.1, "late"),
        line("Today", "2026-02-10", 200.2, "due"),
        line("Later", "2026-05-10", 900, "upcoming"),
        line("Soon", "2026-03-10", 300, "upcoming"),
        line("Soon too", "2026-03-10", 50, "upcoming"),
        line("Paid", "2026-03-01", 0, "paid"),
      ])
    ).toEqual({ now: 300.3, next: { date: "2026-03-10", amount: 350, names: ["Soon", "Soon too"] } });
  });

  it("asks nothing when everything is paid", () => {
    expect(dueNext([line("Paid", "2026-03-01", 0, "paid")])).toEqual({ now: 0, next: null });
    expect(dueNext([])).toEqual({ now: 0, next: null });
  });
});

describe("the receipt", () => {
  it("shows the session's fees, what is due now, the next date and who made it", async () => {
    const s = await withStudent();
    const paid = await pay(s.token, s.asha.id, 5000);
    const { text } = await receiptPdf(s.token, paid.body.data.receiptId);
    const a = await account(s.token, s.asha.id);
    expect(text).toContain("Sunrise Public School");
    expect(text).toContain(`Fees of 2026-2027 as on`);
    expect(text).toContain(`Due now: ${rs(a.coming.now)}`);
    expect(text).toContain(`Next payment: ${rs(a.coming.next!.amount)}`);
    expect(text).toContain("Powered by EduCentrex");
    expect(text).not.toContain("Also to pay");
  });

  it("says no further amount is due only when nothing at all is", async () => {
    const s = await withStudent();
    const paid = await pay(s.token, s.asha.id, NEW_TOTAL);
    expect((await receiptPdf(s.token, paid.body.data.receiptId)).text).toContain("No further amount is due");
  });

  it("counts what an earlier session still owes, though this one is paid in full", async () => {
    const s = await nextYear();
    const paid = await pay(s.token, s.asha.id, 600);
    expect(paid.status, JSON.stringify(paid.body)).toBeLessThan(300);
    const a = await account(s.token, s.asha.id);
    // The payment went to the oldest fee, so last session still owes all but 600.
    expect(a.coming.due).toBe(NEW_TOTAL + 600 - 600);
    const { text } = await receiptPdf(s.token, paid.body.data.receiptId);
    expect(text).not.toContain("No further amount is due");
    expect(text).toContain(`Due now: ${rs(a.coming.now)}`);
    for (const other of a.years.filter((y) => y.id !== a.year.id && y.due > 0)) expect(text).toContain(`Also to pay for ${other.name}: ${rs(other.due)}`);
  });

  it("notes a cheque not cleared yet beside what is due", async () => {
    const s = await withStudent();
    await pay(s.token, s.asha.id, 5000, { mode: "cheque", reference: "000123" });
    const cash = await pay(s.token, s.asha.id, 1000);
    const { text } = await receiptPdf(s.token, cash.body.data.receiptId);
    expect(text).toContain("Cheques not cleared yet (not counted as paid)");
    expect(text).toContain(rs(5000));
  });

  it("calls a demand draft not cleared yet a demand draft, never a cheque", async () => {
    const s = await withStudent();
    const draft = await pay(s.token, s.asha.id, 5000, { mode: "dd", reference: "000456" });
    const { text } = await receiptPdf(s.token, draft.body.data.receiptId);
    expect(text).toContain("Goes on the fees when the demand draft is cleared");
    expect(text).toContain("Demand drafts not cleared yet (not counted as paid)");
    expect(text).not.toMatch(/cheque/i);
  });

  it("names the file after the admission number when the name has no English letters", async () => {
    const s = await feeSchool();
    const child = await admit(s.token, s.c1, "आशा", day(-140), { lastName: "वर्मा" });
    await account(s.token, child.id);
    const paid = await pay(s.token, child.id, 500);
    const { name } = await receiptPdf(s.token, paid.body.data.receiptId);
    expect(name).not.toContain("-.pdf");
    expect(name).toContain(`${child.admissionNumber.replace(/[^A-Za-z0-9]+/g, "-")}.pdf`);
  });

  it("does not tell a parent in the app that nothing is due while an earlier session owes", async () => {
    const s = await nextYear();
    await parentOf(s.asha.guardians[0].id);
    const paid = await pay(s.token, s.asha.id, 600);
    const shared = await request(app).post(`/api/v1/accounts/papers/fee-receipt/${paid.body.data.receiptId}/share`).set(auth(s.token)).send({ notify: true });
    expect(shared.status, JSON.stringify(shared.body)).toBe(200);
    const told = await Notification.findOne({ tenantId: s.tenantId, kind: "fees.receipt" }).sort({ _id: -1 }).lean();
    expect(told!.body).toContain("Still to pay");
  });
});

describe("a reminder about an earlier session", () => {
  it("says which session an old fee is of, so two of one name are told apart", async () => {
    const s = await nextYear();
    await parentOf(s.asha.guardians[0].id);
    // A week after this session's fee fell due.
    await FeeReminderJob.send(s.tenantId, day(237));
    const [reminder] = await Notification.find({ tenantId: s.tenantId, kind: "fees.pending" }).lean();
    expect(reminder.body).toContain("Exam fee (2026-2027)");
    // This session's own fee stands without one.
    expect(reminder.body).toMatch(/Exam fee ₹/);
  });
});
