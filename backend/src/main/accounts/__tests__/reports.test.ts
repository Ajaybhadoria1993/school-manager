import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { Types } from "mongoose";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { admit, auth, day, feeSchool, fromTheStart, pay, post as feePost } from "../../../test/fees";
import { addColleague } from "../../../test/schools";
import { Payslip } from "../../payroll/models/Payslip";

const api = "/api/v1/accounts";
const get = (token: string, path: string) => request(app).get(`${api}${path}`).set(auth(token));
const RANGE = (from = day(-1), to = day(0)) => `?from=${from}&to=${to}`;

let school: Awaited<ReturnType<typeof feeSchool>>;
let student: string;

beforeEach(async () => {
  await seedSuperAdmin();
  school = await feeSchool();
  student = (await admit(school.token, school.c1, "Asha")).id;
  await fromTheStart(school.tenantId);
  await pay(school.token, student, 5000); // cash, today
  await pay(school.token, student, 2000, { mode: "upi", reference: "UPI1" });
  const wrong = (await pay(school.token, student, 700)).body.data.receiptId as string;
  await feePost(school.token, `/students/${student}/payments/${wrong}/cancel`, { reason: "Wrong" });
  await feePost(school.token, `/students/${student}/refunds`, { amount: 300, paidOn: day(0), mode: "cash", note: "Caution money" });
  await request(app).post("/api/v1/expenses").set(auth(school.token)).send({ date: day(0), head: "Electricity", title: "November bill", amount: 1200, mode: "cash" });
  await Payslip.create({
    tenantId: school.tenantId, academicYearId: school.yearId, seq: 1, number: "SAL/2026-2027/0001", month: "2026-11", personType: "teacher", personId: new Types.ObjectId(), name: "Meena Singh", post: "Teacher",
    daysInMonth: 30, basic: 10000, gross: 10000, lossOfPay: 0, net: 10000, status: "paid", paid: { on: new Date(`${day(0)}T00:00:00.000Z`), mode: "bank_transfer", reference: "UTR", by: { userId: new Types.ObjectId(), name: "Accountant" }, at: new Date() },
  });
});

describe("the day book", () => {
  it("adds up what came in and what went out, and leaves a cancelled receipt out", async () => {
    const book = (await get(school.token, `/day-book${RANGE()}`)).body.data;
    expect(book.totals).toEqual({ fees: 7000, events: 0, refunds: 300, expenses: 1200, salary: 10000, in: 7000, out: 11500, net: -4500 });
    expect(book.count).toBe(5);
    expect(book.entries.map((e: { type: string }) => e.type).sort()).toEqual(["expense", "fee", "fee", "refund", "salary"]);
    expect(book.entries.find((e: { type: string; mode: string }) => e.type === "fee" && e.mode === "upi")).toMatchObject({ title: "Asha Verma", number: expect.stringContaining("2026-2027/"), in: 2000, paper: { kind: "fee-receipt" } });
    expect(book.entries.find((e: { type: string }) => e.type === "salary")).toMatchObject({ title: "Meena Singh", out: 10000, paper: { kind: "salary-slip" } });
  });

  it("gives money given back its number and its voucher", async () => {
    const book = (await get(school.token, `/day-book${RANGE()}`)).body.data;
    const back = book.entries.find((e: { type: string }) => e.type === "refund");
    expect(back).toMatchObject({ number: expect.stringMatching(/^RF\/2026-2027\/.+\/1$/), out: 300, paper: { kind: "refund-voucher" } });
    expect((await get(school.token, `/papers/refund-voucher/${back.paper.id}`)).status).toBe(200);
  });

  it("says each way of paying, and the cash in hand", async () => {
    const book = (await get(school.token, `/day-book${RANGE()}`)).body.data;
    expect(book.byMode).toEqual(expect.arrayContaining([{ mode: "cash", label: "Cash", in: 5000, out: 1500 }, { mode: "upi", label: "UPI", in: 2000, out: 0 }, { mode: "bank_transfer", label: "Bank transfer", in: 0, out: 10000 }]));
    expect(book.cashInHand).toBe(3500);
  });

  it("names a demand draft in words once it is cleared", async () => {
    const draft = (await pay(school.token, student, 1000, { mode: "dd", reference: "DD1" })).body.data.receiptId as string;
    await feePost(school.token, `/students/${student}/payments/${draft}/clear`);
    const book = (await get(school.token, `/day-book${RANGE()}`)).body.data;
    expect(book.byMode).toContainEqual({ mode: "dd", label: "Demand draft", in: 1000, out: 0 });
  });

  it("reads only the days asked", async () => {
    expect((await get(school.token, `/day-book${RANGE(day(-10), day(-5))}`)).body.data).toMatchObject({ count: 0, totals: { in: 0, out: 0 } });
  });

  it("says what is wrong with the days", async () => {
    expect((await get(school.token, `/day-book${RANGE(day(0), day(-3))}`)).body.details[0].path).toBe("from");
    expect((await get(school.token, `/day-book${RANGE(day(-400), day(0))}`)).body.details[0].path).toBe("to");
    expect((await get(school.token, "/day-book")).status).toBe(400);
    expect((await get(school.token, "/day-book?from=x&to=y")).status).toBe(400);
  });

  it("is a PDF too", async () => {
    const res = await request(app).get(`${api}/day-book.pdf${RANGE()}`).set(auth(school.token)).buffer(true).parse((r, done) => {
      const parts: Buffer[] = [];
      r.on("data", (c: Buffer) => parts.push(c));
      r.on("end", () => done(null, Buffer.concat(parts)));
    });
    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toContain(`Day-book-${day(-1)}-to-${day(0)}.pdf`);
    expect((res.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");
  });
});

describe("a link to the day book (the phone app opens the PDF with it)", () => {
  const share = (token: string, body: object) => request(app).post(`${api}/day-book/share`).set(auth(token)).send(body);

  it("opens the PDF of those days without signing in, for this school", async () => {
    const made = await share(school.token, { from: day(-1), to: day(0) });
    expect(made.status).toBe(200);
    expect(Date.parse(made.body.data.expiresAt) - Date.now()).toBeLessThanOrEqual(86_400_000);
    const res = await request(app).get(new URL(made.body.data.url).pathname);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("application/pdf");
    expect(res.headers["content-disposition"]).toContain(`Day-book-${day(-1)}-to-${day(0)}.pdf`);
  });

  it("is only for whoever may see the reports, and only for good days", async () => {
    expect((await share(await addColleague(school.tenantId, "accountant"), { from: day(0), to: day(0) })).status).toBe(200);
    expect((await share(await addColleague(school.tenantId, "receptionist"), { from: day(0), to: day(0) })).status).toBe(403);
    expect((await share(school.token, { from: day(0), to: day(-3) })).status).toBe(400);
    expect((await share(school.token, {})).status).toBe(400);
  });
});

describe("the summary", () => {
  it("says who took the fees, what the expenses were for, and the months", async () => {
    const s = (await get(school.token, `/summary${RANGE()}`)).body.data;
    expect(s.totals.in).toBe(7000);
    expect(s.collectedBy).toEqual([{ name: expect.any(String), amount: 7000 }]);
    expect(s.expensesByHead).toEqual([{ head: "Electricity", amount: 1200, count: 1 }]);
    expect(s.months).toEqual([{ month: day(0).slice(0, 7), in: 7000, out: 11500, net: -4500 }]);
  });
});

describe("who may", () => {
  it("the accountant reads it, a receptionist and a teacher do not", async () => {
    expect((await get(await addColleague(school.tenantId, "accountant"), `/day-book${RANGE()}`)).status).toBe(200);
    expect((await get(await addColleague(school.tenantId, "receptionist"), `/day-book${RANGE()}`)).status).toBe(403);
    expect((await get(await addColleague(school.tenantId, "teacher"), `/summary${RANGE()}`)).status).toBe(403);
    expect((await request(app).get(`${api}/day-book${RANGE()}`)).status).toBe(401);
  });

  it("shows another school nothing of it", async () => {
    const other = await feeSchool("Moonrise Public School");
    expect((await get(other.token, `/day-book${RANGE()}`)).body.data).toMatchObject({ count: 0, totals: { in: 0, out: 0 } });
  });
});
