import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { addColleague } from "../../../test/schools";
import { account, admit, auth, day, del, feeSchool, NEW_TOTAL, pay, put, type Account } from "../../../test/fees";

/**
 * The bus fee (2026-12-07, owner: "bus fee ka option do; on karna ho to kuch maheene, ya yearly pure saal"). Off for every student until the
 * school turns it on in their fees: so much a month for the months ticked (each due on the 10th), or one sum for the whole year. The stop's
 * monthly fee (Transport) is where it starts from. Class 1 (test/fees.ts): 27,600; the session runs from 150 days ago to 200 days ahead.
 */
const message = (res: request.Response) => (res.body.details?.[0]?.message ?? res.body.message) as string;
const P = (n: number) => Math.round(n * 100);
const bus = (a: Account) => a.lines.filter((l) => l.kind === "bus");
const month = (offset: number) => day(offset).slice(0, 7);
const NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const nameOf = (m: string) => `Bus fee: ${NAMES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const view = async (token: string, id: string) => (await request(app).get(`/api/v1/fees/students/${id}`).set(auth(token))).body.data;

function books(a: Account) {
  expect(P(a.totals.due)).toBe(P(a.totals.total) - P(a.totals.paid));
  expect(a.lines.reduce((s, l) => s + P(l.amount), 0)).toBe(P(a.totals.total) + P(a.totals.discount));
  for (const l of a.lines) expect(P(l.due)).toBe(P(l.net) - P(l.paid));
  return a;
}

async function riding(token: string, studentId: string) {
  const vehicle = (await request(app).post("/api/v1/transport/vehicles").set(auth(token)).send({ number: "Bus 1", registrationNumber: "MP09 AB 1234", seats: 30 })).body.data.id as string;
  const stops = [{ name: "Arera Colony", pickupTime: "07:10", dropTime: "14:40", fee: "900" }];
  const route = (await request(app).post("/api/v1/transport/routes").set(auth(token)).send({ name: "Route 1", vehicleId: vehicle, stops })).body.data.id as string;
  const added = await request(app).post(`/api/v1/transport/routes/${route}/riders`).set(auth(token)).send({ studentId, stopName: "Arera Colony" });
  expect(added.status, JSON.stringify(added.body)).toBeLessThan(300);
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("the bus fee", () => {
  it("is off until chosen; months ticked are one fee each, due on the 10th; a discount never falls on it; what is paid stays when it is turned off", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    await riding(s.token, asha.id);
    const first = await view(s.token, asha.id);
    expect(bus(first)).toEqual([]);
    expect(first.bus).toBeNull();
    expect(first.busStop).toEqual({ route: "Route 1", stop: "Arera Colony", fee: 900 });

    const months = [month(-40), month(0), month(40)];
    const saved = await put(s.token, `/students/${asha.id}/bus`, { bus: { way: "months", amount: 900, months: [months[2], months[0], months[1]] } });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    let a = books(saved.body.data);
    expect(bus(a).map((l) => [l.name, l.dueDate, l.amount])).toEqual(months.map((m) => [nameOf(m), `${m}-10`, 900]));
    expect(a.totals.total).toBe(NEW_TOTAL + 2700);
    expect(saved.body.data.bus).toEqual({ way: "months", amount: 900, months, dueDate: null });

    a = books((await put(s.token, `/students/${asha.id}/discount`, { mode: "percent", value: 10, reason: "Sibling" })).body.data);
    expect(bus(a).every((l) => l.discount === 0)).toBe(true);

    // Everything owed today: the bus months gone by with it.
    a = books((await pay(s.token, asha.id, a.totals.dueNow)).body.data.account);
    const paidMonth = bus(a).find((l) => l.name === nameOf(months[0]))!;
    expect(paidMonth.status).toBe("paid");
    // This month is paid with it once its 10th has passed, so what stays below depends on the day of the month.
    const paid = bus(a).filter((l) => l.status === "paid").map((l) => l.name);

    // The school's own fees, written without the bus fee, and back to the class's fees: the bus fee stays.
    const own = a.lines.filter((l) => l.kind !== "bus").map((l) => ({ id: l.id, name: l.name, dueDate: l.dueDate, amount: l.amount }));
    expect(bus(books((await put(s.token, `/students/${asha.id}/lines`, { lines: own })).body.data))).toHaveLength(3);
    expect(bus(books((await del(s.token, `/students/${asha.id}/lines`)).body.data))).toHaveLength(3);

    // Off: the month paid stays as it is, the rest go.
    a = books((await put(s.token, `/students/${asha.id}/bus`, { bus: null })).body.data);
    expect(bus(a).map((l) => l.name)).toEqual(paid);
    expect((await view(s.token, asha.id)).bus).toBeNull();
  });

  it("once for the year: one fee on the day chosen; paid, it can neither become months nor change", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    let a = books((await put(s.token, `/students/${asha.id}/bus`, { bus: { way: "year", amount: 9000, dueDate: day(-5) } })).body.data);
    expect(bus(a).map((l) => [l.name, l.dueDate, l.amount])).toEqual([["Bus fee for the year", day(-5), 9000]]);
    a = books((await pay(s.token, asha.id, a.totals.dueNow)).body.data.account);
    expect(bus(a)[0].status).toBe("paid");
    expect(message(await put(s.token, `/students/${asha.id}/bus`, { bus: { way: "months", amount: 900, months: [month(0)] } }))).toBe("The bus fee for the year has money paid on it, so it stays for the year");
    expect(message(await put(s.token, `/students/${asha.id}/bus`, { bus: { way: "year", amount: 8000, dueDate: day(-5) } }))).toBe("Money is paid on the bus fee for the year, so it cannot be changed");
    // The same again is no change.
    expect((await put(s.token, `/students/${asha.id}/bus`, { bus: { way: "year", amount: 9000, dueDate: day(-5) } })).status).toBe(200);
  });

  // 2026-12-13, owner: the bus fee showed twice on a student, one of them written by hand in Change fees.
  it("is not written by hand in Change fees: only the Bus fee button adds it", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const a = books((await put(s.token, `/students/${asha.id}/bus`, { bus: { way: "year", amount: 9000, dueDate: day(5) } })).body.data);
    const own = a.lines.filter((l) => l.kind !== "bus").map((l) => ({ id: l.id, name: l.name, dueDate: l.dueDate, amount: l.amount }));
    for (const name of ["Bus fee for the year", "bus fee", "Bus fee: April 2026"]) {
      const res = await put(s.token, `/students/${asha.id}/lines`, { lines: [...own, { name, dueDate: day(5), amount: 200 }] });
      expect(res.status, name).toBe(400);
      expect(res.body.details[0]).toMatchObject({ path: `lines.${own.length}.name`, message: "Add the bus fee with the Bus fee button" });
    }
    expect(bus(await view(s.token, asha.id))).toHaveLength(1);
  });

  it("refuses what is not one, and anyone who may not change fees", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const path = `/students/${asha.id}/bus`;
    expect(message(await put(s.token, path, { bus: { way: "months", amount: 900, months: [] } }))).toBe("Choose at least one month");
    expect(message(await put(s.token, path, { bus: { way: "months", amount: 900, months: [month(400)] } }))).toBe("Choose a month of 2026-2027");
    expect(message(await put(s.token, path, { bus: { way: "year", amount: 900 } }))).toBe("Choose the due date");
    expect(message(await put(s.token, path, { bus: { way: "year", amount: 900, dueDate: day(300) } }))).toBe("Choose a day in 2026-2027");
    expect(message(await put(s.token, path, { bus: { way: "week", amount: 900 } }))).toBe("Choose each month or once for the year");
    expect(message(await put(s.token, path, { bus: { way: "months", amount: 0, months: [month(0)] } }))).toBe("Enter an amount above 0");
    const teacher = await addColleague(s.tenantId, "teacher");
    expect((await put(teacher, path, { bus: null })).status).toBe(403);
    expect((await account(s.token, asha.id)).lines.some((l) => l.kind === "bus")).toBe(false);
  });
});
