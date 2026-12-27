import { describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { Enrolment } from "../../students/models/Enrolment";
import { Student } from "../../students/models/Student";
import { StudentStatusLog } from "../../students/models/StudentStatusLog";
import { account, admit, auth, day, feeSchool, get, NEW_TOTAL, pay, YEAR, type Account } from "../../../test/fees";
import { addColleague } from "../../../test/schools";

/**
 * A student who leaves in the middle of the session (docs/fees.md > A student who leaves): the fee for the months they studied, the final fee
 * the school decides, and nobody leaves with fees due unless the school admin says so, with the reason.
 */
const students = "/api/v1/students";
const leave = (token: string, ids: string[], over: object = {}) => request(app).post(`${students}/deactivate`).set(auth(token)).send({ ids, reason: "Moved away", ...over });
const transfer = (token: string, id: string, over: object = {}) => request(app).post(`${students}/${id}/transfer-out`).set(auth(token)).send({ schoolName: "City School", ...over });
const preview = (token: string, id: string, query = "") => request(app).get(`${students}/${id}/leaving${query}`).set(auth(token));
const statusOf = async (tenantId: string, id: string) => (await Student.findOne({ _id: id, tenantId }).lean())!.status;

const monthOf = (d: string) => d.slice(0, 7);
/** How many calendar months from one month to another, both counted. */
const months = (from: string, to: string) => (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5)) - Number(from.slice(5)) + 1;
const SESSION = months(monthOf(YEAR.startDate), monthOf(YEAR.endDate));
/** Class 1 asks a new student 20,000 a year, 7,000 at admission and an exam fee of 600 due in 30 days. */
const asked = (upTo: string, joined = day(-140)) => {
  const charged = months(monthOf(joined), upTo);
  const yearly = charged === SESSION ? 20000 : Math.round((20000 * charged) / SESSION);
  const exam = monthOf(day(30)) <= upTo ? 600 : 0;
  return { charged, yearly, total: yearly + 7000 + exam };
};

describe("the fee of a student who is leaving", () => {
  it("counts the months studied, the leaving month in full, with the admission fees and what had fallen due", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const upTo = monthOf(day(-10));
    const res = await preview(s.token, asha.id, `?upTo=${upTo}`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const want = asked(upTo);
    expect(res.body.data).toMatchObject({ hasFees: true, upTo, monthsCharged: want.charged, sessionMonths: SESSION, suggested: want.total, paid: 0, refunded: 0, earlierDue: 0, currentDue: NEW_TOTAL });
    expect(res.body.data.parts).toEqual(
      expect.arrayContaining([
        { name: `Yearly fee (${want.charged} of ${SESSION} months)`, amount: want.yearly },
        { name: "Admission fee", amount: 5000 },
        { name: "Caution money", amount: 2000 },
      ])
    );
    // From the month they joined, to the end of the session.
    expect(res.body.data.months[0]).toBe(monthOf(day(-140)));
    expect(res.body.data.months.at(-1)).toBe(monthOf(YEAR.endDate));
  });

  it("starts at this month, counts a mid-year student from their own month, and refuses a month outside", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha", day(-40));
    const now = (await preview(s.token, asha.id)).body.data;
    expect(now.upTo).toBe(monthOf(day(0)));
    expect(now.monthsCharged).toBe(asked(monthOf(day(0)), day(-40)).charged);
    expect(now.months[0]).toBe(monthOf(day(-40)));
    const outside = await preview(s.token, asha.id, `?upTo=${monthOf(day(-140))}`);
    expect(outside.status).toBe(400);
    expect(outside.body.details[0].path).toBe("upTo");
  });

  it("is nothing for a student whose class has no fees, who leaves at once", async () => {
    const s = await feeSchool();
    const bina = await admit(s.token, s.c2, "Bina");
    expect((await preview(s.token, bina.id)).body.data).toMatchObject({ hasFees: false, earlierDue: 0 });
    expect((await leave(s.token, [bina.id])).status).toBe(200);
    expect(await statusOf(s.tenantId, bina.id)).toBe("inactive");
  });
});

describe("leaving with fees due", () => {
  it("is refused, saying who owes how much, and changes nothing", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const bina = await admit(s.token, s.c2, "Bina");
    const res = await leave(s.token, [asha.id, bina.id]);
    expect(res.status, JSON.stringify(res.body)).toBe(409);
    expect(res.body.code).toBe("FEES_DUE");
    expect(res.body.details).toEqual([expect.objectContaining({ studentId: asha.id, name: "Asha Verma", due: NEW_TOTAL })]);
    expect(await statusOf(s.tenantId, asha.id)).toBe("active");
    expect(await statusOf(s.tenantId, bina.id)).toBe("active");
    expect((await transfer(s.token, asha.id)).body.code).toBe("FEES_DUE");
    expect(await statusOf(s.tenantId, asha.id)).toBe("active");
  });

  it("is allowed to the school admin with a reason, which stays with the student; the dues stay too", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    expect((await leave(s.token, [asha.id], { duesReason: "ok" })).status).toBe(400);
    const res = await leave(s.token, [asha.id], { duesReason: "Family moved, will pay later" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await account(s.token, asha.id)).totals.due).toBe(NEW_TOTAL);
    const inactive = (await request(app).get(`${students}/inactive`).set(auth(s.token))).body.data.items[0];
    expect(inactive).toMatchObject({ reason: "Moved away", dues: { amount: NEW_TOTAL, reason: "Family moved, will pay later" } });
    const log = await StudentStatusLog.findOne({ tenantId: s.tenantId, studentId: asha.id, action: "deactivated" }).lean();
    expect(log!.reason).toContain("Family moved, will pay later");
  });

  it("is not allowed to anyone else, who may not set the final fee either", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    await request(app).put("/api/v1/permissions/receptionist").set(auth(s.token)).send({ permissions: ["students.view", "students.status", "fees.view", "fees.collect"] });
    const desk = await addColleague(s.tenantId, "receptionist");
    expect((await leave(desk, [asha.id])).body.code).toBe("FEES_DUE");
    const forced = await leave(desk, [asha.id], { duesReason: "Will pay later" });
    expect(forced.status).toBe(403);
    expect(forced.body.code).toBe("DUES_NEED_ADMIN");
    expect((await leave(desk, [asha.id], { finalFee: 0 })).status).toBe(403);
    expect(await statusOf(s.tenantId, asha.id)).toBe("active");
    // With everything paid, they may.
    expect((await pay(desk, asha.id, NEW_TOTAL)).status).toBe(201);
    expect((await leave(desk, [asha.id])).status).toBe(200);
  });

  it("counts what earlier years still owe", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    await account(s.token, asha.id);
    const next = (await request(app).post("/api/v1/academics/academic-years").set(auth(s.token)).send({ name: "2027-2028", startDate: day(201), endDate: day(560) })).body.data.id as string;
    await Enrolment.create({ tenantId: s.tenantId, studentId: asha.id, academicYearId: next, classId: s.c2, sectionId: null, enrolledAt: new Date() });
    expect((await request(app).post(`/api/v1/academics/academic-years/${next}/activate`).set(auth(s.token))).status).toBe(200);
    // Moved into this year as "Previous year's due" (2026-12-27, owner): still asked apart from this year's final fee, in full.
    expect((await preview(s.token, asha.id)).body.data).toMatchObject({ earlierDue: NEW_TOTAL, currentDue: 0 });
    const res = await leave(s.token, [asha.id], { finalFee: 0 });
    expect(res.body.code).toBe("FEES_DUE");
    expect(res.body.details[0].due).toBe(NEW_TOTAL);
  });
});

describe("the final fee, set while leaving", () => {
  const settled = async (token: string, id: string): Promise<Account> => account(token, id);

  it("lets a student go once it is paid, keeping what was decided and up to which month", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    await pay(s.token, asha.id, 12000);
    const upTo = monthOf(day(-10));
    const res = await leave(s.token, [asha.id], { finalFee: 12000, upTo });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const a = await settled(s.token, asha.id);
    expect(a.student.status).toBe("inactive");
    expect(a.totals).toMatchObject({ total: 12000, paid: 12000, due: 0 });
    expect(a.settlement).toMatchObject({ total: 12000 });
    expect(a.settlement!.note).toMatch(/^Left school: fee up to [A-Z][a-z]+ \d{4}$/);
  });

  it("asks for the rest of it before the student goes", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    await pay(s.token, asha.id, 10000);
    const refused = await leave(s.token, [asha.id], { finalFee: 15000 });
    expect(refused.body.code).toBe("FEES_DUE");
    expect(refused.body.details[0].due).toBe(5000);
    expect((await settled(s.token, asha.id)).settlement).toBeNull();
    expect((await leave(s.token, [asha.id], { finalFee: 15000, duesReason: "Pays next week" })).status).toBe(200);
    expect((await settled(s.token, asha.id)).totals).toMatchObject({ total: 15000, paid: 10000, due: 5000 });
  });

  it("writes down money given back where more was paid than it", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    await pay(s.token, asha.id, NEW_TOTAL);
    const none = await leave(s.token, [asha.id], { finalFee: NEW_TOTAL, refund: { mode: "cash" } });
    expect(none.status).toBe(400);
    expect(none.body.details[0].path).toBe("refund");
    const res = await leave(s.token, [asha.id], { finalFee: 20000, refund: { mode: "upi", reference: "U123" } });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const a = await settled(s.token, asha.id);
    expect(a.totals).toMatchObject({ paid: NEW_TOTAL, due: 0, refunded: NEW_TOTAL - 20000 });
    expect(a.refunds).toEqual([expect.objectContaining({ amount: NEW_TOTAL - 20000, note: "Given back on leaving" })]);
    expect(a.settlement).toMatchObject({ total: 20000 });
  });

  it("is for one student at a time, and goes with a transfer too", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const bina = await admit(s.token, s.c1, "Bina");
    const both = await leave(s.token, [asha.id, bina.id], { finalFee: 0 });
    expect(both.status).toBe(400);
    expect(both.body.details[0].path).toBe("finalFee");
    expect((await transfer(s.token, asha.id, { finalFee: 0 })).status).toBe(200);
    expect(await statusOf(s.tenantId, asha.id)).toBe("inactive");
  });

  it("gives way to the class's fees when the student comes back, keeping what was paid", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    await pay(s.token, asha.id, 7000);
    await leave(s.token, [asha.id], { finalFee: 9000, duesReason: "Will pay" });
    await pay(s.token, asha.id, 2000);
    expect((await request(app).post(`${students}/reactivate`).set(auth(s.token)).send({ ids: [asha.id] })).status).toBe(200);
    const a = await settled(s.token, asha.id);
    expect(a.settlement).toBeNull();
    expect(a.custom).toBe(false);
    expect(a.totals).toMatchObject({ total: NEW_TOTAL, paid: 9000, due: NEW_TOTAL - 9000 });
  });

  it("asks again, on coming back, for money that was given back", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    await pay(s.token, asha.id, NEW_TOTAL);
    await leave(s.token, [asha.id], { finalFee: 20000, refund: { mode: "cash" } });
    await request(app).post(`${students}/reactivate`).set(auth(s.token)).send({ ids: [asha.id] });
    const a = await settled(s.token, asha.id);
    expect(a.totals).toMatchObject({ paid: NEW_TOTAL, due: NEW_TOTAL - 20000 });
    expect(a.lines.map((l) => l.name)).toContain("Money given back earlier");
    // Reading it again keeps the fee.
    expect((await get(s.token, `/students/${asha.id}`)).body.data.totals.due).toBe(NEW_TOTAL - 20000);
  });
});
