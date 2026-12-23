import { describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { account, admit, auth, day, feeSchool, NEW_TOTAL, pay } from "../../../test/fees";
import { Enrolment } from "../../students/models/Enrolment";

/**
 * The year changes while a fee is still unpaid (2026-12-23, owner points 7 and 14): the last instalment was paid short, the next year starts,
 * and the earlier year's rest is still asked, on its own account and as a note on the new year's account; paying it is a payment of the earlier
 * year with its own receipt, and the new year's account is not touched by it.
 */
describe("last instalment short, then the next year", () => {
  it("keeps the earlier year's rest, shows it on the new account, and takes it as the earlier year's payment", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    // All but 3,000 paid: the last fee of the year is short.
    const first = await pay(s.token, asha.id, NEW_TOTAL - 3000);
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    const before = await account(s.token, asha.id);
    expect(before.totals).toMatchObject({ paid: NEW_TOTAL - 3000, due: 3000 });

    // The next year starts and Asha is in it.
    const next = await request(app).post("/api/v1/academics/academic-years").set(auth(s.token)).send({ name: "2027-2028", startDate: day(201), endDate: day(560) });
    expect(next.status, JSON.stringify(next.body)).toBe(201);
    await Enrolment.create({ tenantId: s.tenantId, studentId: asha.id, academicYearId: next.body.data.id, classId: s.c1, sectionId: null, enrolledAt: new Date() });
    expect((await request(app).post(`/api/v1/academics/academic-years/${next.body.data.id}/activate`).set(auth(s.token))).status).toBe(200);

    // The new year's account carries the note: the earlier year owes 3,000; the new year owes nothing of its own yet.
    const now = await account(s.token, asha.id);
    expect(now.year.name).toBe("2027-2028");
    expect(now.years).toEqual(expect.arrayContaining([expect.objectContaining({ id: s.yearId, name: "2026-2027", due: 3000 })]));
    expect(now.totals.due).toBe(0);

    // The earlier year's rest is paid on the earlier year: its own receipt number, the earlier year's account closes its books, the new one is unmoved.
    const rest = await pay(s.token, asha.id, 3000, { yearId: s.yearId });
    expect(rest.status, JSON.stringify(rest.body)).toBe(201);
    const old = await account(s.token, asha.id, `?yearId=${s.yearId}`);
    expect(old.totals).toMatchObject({ paid: NEW_TOTAL, due: 0 });
    expect(old.payments.find((p) => p.amount === 3000)?.number).toMatch(/^2026-2027\//);
    const after = await account(s.token, asha.id);
    expect(after.years.find((y) => y.id === s.yearId)?.due).toBe(0);
    expect(after.payments).toHaveLength(0);
    expect(after.totals).toMatchObject({ paid: 0, due: 0 });
  });

  it("an advance and a short last fee never mix: the advance goes on the new year's first fee, the short fee stays with the old year", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const bina = await admit(s.token, s.c1, "Bina");
    await pay(s.token, asha.id, NEW_TOTAL + 2000, { advance: true });
    await pay(s.token, bina.id, NEW_TOTAL - 1000);
    const next = await request(app).post("/api/v1/academics/academic-years").set(auth(s.token)).send({ name: "2027-2028", startDate: day(201), endDate: day(560) });
    for (const st of [asha, bina]) await Enrolment.create({ tenantId: s.tenantId, studentId: st.id, academicYearId: next.body.data.id, classId: s.c1, sectionId: null, enrolledAt: new Date() });
    await request(app).post(`/api/v1/academics/academic-years/${next.body.data.id}/activate`).set(auth(s.token));

    const a = await account(s.token, asha.id);
    expect(a.totals).toMatchObject({ advance: 2000, due: 0 });
    expect(a.years.find((y) => y.id === s.yearId)?.due ?? 0).toBe(0);
    const b = await account(s.token, bina.id);
    expect(b.totals.advance).toBe(0);
    expect(b.years.find((y) => y.id === s.yearId)?.due).toBe(1000);
  });
});
