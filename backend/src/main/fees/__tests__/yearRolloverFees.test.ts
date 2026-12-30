import { describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { account, admit, auth, day, feeSchool, NEW_TOTAL, OLD_TOTAL, pay } from "../../../test/fees";
import { Enrolment } from "../../students/models/Enrolment";

/**
 * The year changes while a fee is still unpaid (2026-12-23, owner points 7 and 14; 2026-12-27, owner choice A): the last instalment was paid
 * short, the next year starts, and the earlier year's rest moves into the new year as "Previous year's due (2026-2027)". The earlier year keeps
 * the record that it was not paid there ("moved"), and the new year takes it like any of its fees, first of all, on its own receipt. The class's
 * own fees go along too (2026-12-30, owner): the new year asks Asha and Bina, who were here before, for `OLD_TOTAL` as well.
 */
describe("last instalment short, then the next year", () => {
  it("moves the earlier year's rest into the new year, keeps it on record as moved, and takes it as the new year's payment", async () => {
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

    // The new year's account asks the 3,000 as its own fee, due now; the earlier year owes nothing more.
    const now = await account(s.token, asha.id);
    expect(now.year.name).toBe("2027-2028");
    const previous = now.lines.filter((l) => l.kind === "previous");
    expect(previous).toEqual([expect.objectContaining({ name: "Previous year's due (2026-2027)", amount: 3000, due: 3000 })]);
    expect(now.lines[0].kind).toBe("previous");
    // The test year starts in days to come, so it is asked from that first day (in a real school the year has begun).
    expect(now.totals).toMatchObject({ due: 3000 + OLD_TOTAL });
    expect(previous[0].dueDate).toBe(day(201));
    expect(now.years.find((y) => y.id === s.yearId)?.due).toBe(0);

    // The earlier year says it was not paid there: moved, not paid.
    const old = await account(s.token, asha.id, `?yearId=${s.yearId}`);
    expect(old.totals).toMatchObject({ paid: NEW_TOTAL - 3000, moved: 3000, due: 0 });
    expect(old.moves).toEqual([expect.objectContaining({ to: "2027-2028", amount: 3000 })]);
    expect(old.lines.some((l) => l.status === "moved")).toBe(true);
    expect(old.payments).toHaveLength(1);

    // Paid on the new year: its own receipt; the earlier year's record stays as it was. Reading again moves nothing twice.
    const rest = await pay(s.token, asha.id, 3000);
    expect(rest.status, JSON.stringify(rest.body)).toBe(201);
    const after = await account(s.token, asha.id);
    expect(after.payments.find((p) => p.amount === 3000)?.number).toMatch(/^2027-2028\//);
    expect(after.lines.filter((l) => l.kind === "previous")).toEqual([expect.objectContaining({ paid: 3000, due: 0, status: "paid" })]);
    expect(after.totals).toMatchObject({ paid: 3000, due: OLD_TOTAL });
    const oldAfter = await account(s.token, asha.id, `?yearId=${s.yearId}`);
    expect(oldAfter.totals).toMatchObject({ paid: NEW_TOTAL - 3000, moved: 3000, due: 0 });
    expect(oldAfter.moves).toHaveLength(1);
  });

  it("an advance and a short last fee never mix: the advance goes on the new year's first fee, the short fee moves in as its own fee", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const bina = await admit(s.token, s.c1, "Bina");
    await pay(s.token, asha.id, NEW_TOTAL + 2000, { advance: true });
    await pay(s.token, bina.id, NEW_TOTAL - 1000);
    const next = await request(app).post("/api/v1/academics/academic-years").set(auth(s.token)).send({ name: "2027-2028", startDate: day(201), endDate: day(560) });
    for (const st of [asha, bina]) await Enrolment.create({ tenantId: s.tenantId, studentId: st.id, academicYearId: next.body.data.id, classId: s.c1, sectionId: null, enrolledAt: new Date() });
    await request(app).post(`/api/v1/academics/academic-years/${next.body.data.id}/activate`).set(auth(s.token));

    const a = await account(s.token, asha.id);
    expect(a.totals).toMatchObject({ advance: 0, paid: 2000, due: OLD_TOTAL - 2000 });
    expect(a.lines.filter((l) => l.paid > 0)).toEqual([expect.objectContaining({ dueDate: a.lines[0].dueDate, paid: 2000 })]);
    expect(a.lines.some((l) => l.kind === "previous")).toBe(false);
    expect(a.years.find((y) => y.id === s.yearId)?.due ?? 0).toBe(0);
    const b = await account(s.token, bina.id);
    expect(b.totals).toMatchObject({ advance: 0, due: 1000 + OLD_TOTAL });
    expect(b.lines.filter((l) => l.kind === "previous")).toEqual([expect.objectContaining({ amount: 1000 })]);
    expect(b.years.find((y) => y.id === s.yearId)?.due).toBe(0);
  });
});
