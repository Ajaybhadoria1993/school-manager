import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { Types } from "mongoose";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { addColleague, createSchool, type SchoolSession } from "../../../test/schools";
import { clock } from "../../../utils/clock";
import { Student } from "../../students/models/Student";
import { Tenant } from "../../tenants/models/Tenant";
import { createTenant } from "../../tenants/services/tenantFactory";
import { addDays, addMonths } from "../services/days";

/**
 * The school's subscription (docs/subscription.md): the super admin sets the price per student by slab, a new school is free for some months,
 * then its administrator pays by the month or by the year for the students it has. The online payment is a test step until Razorpay is added.
 */

const api = "/api/v1";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const on = (day: string) => vi.spyOn(clock, "now").mockReturnValue(new Date(`${day}T10:00:00+05:30`));

const PRICE = { slabs: [{ upTo: 2, rate: 15 }, { upTo: null, rate: 12 }], yearlyDiscountPercent: 10, freeMonths: 3 };

let owner = "";
beforeEach(async () => {
  await seedSuperAdmin();
  const login = await request(app).post(`${api}/auth/login`).send({ email: process.env.SUPER_ADMIN_EMAIL, password: process.env.SUPER_ADMIN_PASSWORD });
  owner = login.body.data.accessToken;
  on("2026-12-05");
});
afterEach(() => vi.restoreAllMocks());

const setPrice = (over: object = {}) => request(app).put(`${api}/plans`).set(auth(owner)).send({ ...PRICE, ...over });
const mine = (s: SchoolSession) => request(app).get(`${api}/subscription`).set(auth(s.token));
const order = (s: SchoolSession, cycle: string) => request(app).post(`${api}/subscription/orders`).set(auth(s.token)).send({ cycle });
const confirm = (s: SchoolSession, id: string) => request(app).post(`${api}/subscription/orders/${id}/confirm`).set(auth(s.token)).send({});
async function pay(s: SchoolSession, cycle: "monthly" | "yearly") {
  const made = await order(s, cycle);
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  const done = await confirm(s, made.body.data.id);
  expect(done.status, JSON.stringify(done.body)).toBe(200);
  return done.body.data;
}

let admission = 0;
/** Students as far as a count of them goes. */
async function students(tenantId: string, count: number, status = "active") {
  if (count === 0) return;
  await Student.collection.insertMany(
    Array.from({ length: count }, () => ({ tenantId: new Types.ObjectId(tenantId), status, admissionNumber: `A${(admission += 1)}`, firstName: "S" }))
  );
}

/** A school approved today with three students, and the price set. */
async function school(count = 3) {
  expect((await setPrice()).status).toBe(200);
  const s = await createSchool("Sunrise Public School");
  await Tenant.updateOne({ _id: s.tenantId }, { $set: { "review.approvedAt": new Date("2026-12-05T10:00:00+05:30") } });
  await students(s.tenantId, count);
  return s;
}

describe("the price, set by the super admin", () => {
  it("is kept as slabs with the yearly discount and the free months", async () => {
    const saved = await setPrice();
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const read = await request(app).get(`${api}/plans`).set(auth(owner));
    expect(read.body.data).toEqual(PRICE);
  });

  it("starts with no price and 3 free months", async () => {
    const read = await request(app).get(`${api}/plans`).set(auth(owner));
    expect(read.body.data).toEqual({ slabs: [], yearlyDiscountPercent: 0, freeMonths: 3 });
  });

  it.each([
    ["a last slab with an end", [{ upTo: 500, rate: 15 }]],
    ["an open slab before the last", [{ upTo: null, rate: 15 }, { upTo: null, rate: 12 }]],
    ["ends that do not rise", [{ upTo: 500, rate: 15 }, { upTo: 400, rate: 12 }, { upTo: null, rate: 10 }]],
    ["a price of nothing", [{ upTo: null, rate: 0 }]],
  ])("refuses %s", async (_name, slabs) => {
    expect((await setPrice({ slabs })).status).toBe(400);
  });

  it("can have its free months changed before any price is set, but a saved price is never taken away", async () => {
    const early = await setPrice({ slabs: [], freeMonths: 6 });
    expect(early.status, JSON.stringify(early.body)).toBe(200);
    expect(early.body.data).toMatchObject({ slabs: [], freeMonths: 6 });
    await setPrice();
    const removed = await setPrice({ slabs: [] });
    expect(removed.status).toBe(400);
    expect((await request(app).get(`${api}/plans`).set(auth(owner))).body.data.slabs).toEqual(PRICE.slabs);
  });

  it("is the super admin's alone", async () => {
    const s = await createSchool("Sunrise Public School");
    expect((await request(app).get(`${api}/plans`).set(auth(s.token))).status).toBe(403);
    expect((await request(app).put(`${api}/plans`).set(auth(s.token)).send(PRICE)).status).toBe(403);
    expect((await request(app).get(`${api}/plans/schools`).set(auth(s.token))).status).toBe(403);
  });
});

describe("what the school sees", () => {
  it("is free for 3 months from approval, with its price for the students it has", async () => {
    const s = await school();
    const res = await mine(s);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({
      students: 3,
      priceSet: true,
      rate: 12,
      monthly: 36,
      yearly: 389, // 36 x 12, less 10%, in whole rupees
      yearlyDiscountPercent: 10,
      state: "free",
      freeTill: "2027-03-04",
      paidTill: null,
      validTill: "2027-03-04",
      payments: [],
      next: { monthly: { from: "2027-03-05", to: "2027-04-04" }, yearly: { from: "2027-03-05", to: "2028-03-04" } },
    });
  });

  it("puts every student at the rate of the slab the count falls in", async () => {
    const s = await school(2);
    expect((await mine(s)).body.data).toMatchObject({ rate: 15, monthly: 30 });
    await students(s.tenantId, 1);
    await students(s.tenantId, 5, "inactive");
    expect((await mine(s)).body.data).toMatchObject({ students: 3, rate: 12, monthly: 36 });
  });

  it("shows no price until the super admin sets one, and takes no payment", async () => {
    const s = await createSchool("Sunrise Public School");
    await students(s.tenantId, 3);
    expect((await mine(s)).body.data).toMatchObject({ priceSet: false, rate: null, monthly: null, yearly: null });
    const made = await order(s, "monthly");
    expect(made.status).toBe(409);
    expect(made.body.code).toBe("PRICE_NOT_SET");
  });

  it("takes no payment from a school with no students", async () => {
    const s = await school(0);
    const made = await order(s, "monthly");
    expect(made.status).toBe(409);
    expect(made.body.code).toBe("NO_STUDENTS");
  });

  it("is the school administrator's alone", async () => {
    const s = await school();
    for (const role of ["principal", "accountant", "teacher"] as const) {
      const other = await addColleague(s.tenantId, role);
      expect((await request(app).get(`${api}/subscription`).set(auth(other))).status).toBe(403);
    }
    expect((await request(app).get(`${api}/subscription`).set(auth(owner))).status).toBe(403);
  });
});

describe("paying (a test payment until Razorpay)", () => {
  it("in the free time: the page still knows when it started, and the paid plan begins the day after it ends", async () => {
    const s = await school();
    on("2027-01-10");
    expect((await mine(s)).body.data).toMatchObject({ state: "free", plan: "free", freeFrom: "2026-12-05", freeTill: "2027-03-04" });
    expect(await pay(s, "monthly")).toMatchObject({ from: "2027-03-05", to: "2027-04-04" });
    expect((await mine(s)).body.data).toMatchObject({ state: "free", plan: "monthly", freeFrom: "2026-12-05", freeTill: "2027-03-04", paidTill: "2027-04-04" });
  });

  it("by the month, starts when the free time ends, and the next payment follows it", async () => {
    const s = await school();
    const first = await pay(s, "monthly");
    expect(first).toMatchObject({ cycle: "monthly", students: 3, rate: 12, amount: 36, status: "paid", gateway: "test", from: "2027-03-05", to: "2027-04-04" });
    expect(first.number).toMatch(/^SUB-/);
    expect(await pay(s, "monthly")).toMatchObject({ from: "2027-04-05", to: "2027-05-04" });

    const now = (await mine(s)).body.data;
    expect(now).toMatchObject({ state: "free", freeTill: "2027-03-04", paidTill: "2027-05-04", validTill: "2027-05-04" });
    expect(now.payments).toHaveLength(2);
  });

  it("by the year, at the year's price", async () => {
    const s = await school();
    expect(await pay(s, "yearly")).toMatchObject({ cycle: "yearly", amount: 389, discountPercent: 10, from: "2027-03-05", to: "2028-03-04" });
  });

  it("a year taken while a month is running: the month goes on, and the year starts the day after it", async () => {
    const s = await school();
    const session = async () => (await request(app).get(`${api}/auth/me`).set(auth(s.token))).body.data.tenant.subscription;
    on("2027-03-10");
    await pay(s, "monthly");
    on("2027-03-20");
    expect(await pay(s, "yearly")).toMatchObject({ from: "2027-04-10", to: "2028-04-09" });

    const now = (await mine(s)).body.data;
    expect(now).toMatchObject({ state: "paid", plan: "yearly", validTill: "2028-04-09" });
    expect(now.running).toEqual({ cycle: "monthly", from: "2027-03-10", to: "2027-04-09" });
    expect(now.upcoming).toEqual([{ cycle: "yearly", from: "2027-04-10", to: "2028-04-09" }]);
    expect((await session()).change).toEqual({ running: "monthly", next: "yearly", on: "2027-04-10" });

    on("2027-04-10");
    const then = (await mine(s)).body.data;
    expect(then.running).toEqual({ cycle: "yearly", from: "2027-04-10", to: "2028-04-09" });
    expect(then.upcoming).toEqual([]);
    expect((await session()).change).toBeUndefined();
  });

  it("counts a payment once", async () => {
    const s = await school();
    const made = await order(s, "monthly");
    expect((await confirm(s, made.body.data.id)).status).toBe(200);
    const again = await confirm(s, made.body.data.id);
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("ALREADY_PAID");
    expect((await mine(s)).body.data.paidTill).toBe("2027-04-04");
  });

  it("keeps the amount of the order when the price changes in between, and only the newest order can be paid", async () => {
    const s = await school();
    const old = await order(s, "monthly");
    const made = await order(s, "monthly");
    await setPrice({ slabs: [{ upTo: null, rate: 100 }] });
    expect((await confirm(s, old.body.data.id)).status).toBe(404);
    expect((await confirm(s, made.body.data.id)).body.data.amount).toBe(36);
  });

  it("refuses an order left for over half an hour", async () => {
    const s = await school();
    const made = await order(s, "monthly");
    vi.spyOn(clock, "now").mockReturnValue(new Date("2026-12-05T10:31:00+05:30"));
    const late = await confirm(s, made.body.data.id);
    expect(late.status).toBe(409);
    expect(late.body.code).toBe("ORDER_EXPIRED");
  });
});

describe("what the administrator's session says (dashboard, login window, warning bar)", () => {
  const sub = async (s: SchoolSession) => (await request(app).get(`${api}/auth/me`).set(auth(s.token))).body.data.tenant.subscription;
  const at = async (day: string, s: SchoolSession) => {
    on(day);
    return sub(s);
  };

  it("says the free time and its days, quietly until the last 7 days", async () => {
    const s = await school();
    expect(await sub(s)).toEqual({ state: "free", plan: "free", validTill: "2027-03-04", daysLeft: 89, warn: false });
    expect(await at("2027-02-24", s)).toMatchObject({ daysLeft: 8, warn: false });
    expect(await at("2027-02-25", s)).toMatchObject({ daysLeft: 7, warn: true });
    expect(await at("2027-03-10", s)).toEqual({ state: "due", plan: "free", validTill: "2027-03-04", daysLeft: -6, warn: true });
    // It only warns: nothing is switched off.
    expect((await request(app).get(`${api}/students`).set(auth(s.token))).status).toBe(200);
  });

  it("warns a monthly payer in the last 3 days", async () => {
    const s = await school();
    on("2027-03-10");
    expect(await pay(s, "monthly")).toMatchObject({ from: "2027-03-10", to: "2027-04-09" });
    expect(await sub(s)).toEqual({ state: "paid", plan: "monthly", validTill: "2027-04-09", daysLeft: 30, warn: false });
    expect(await at("2027-04-05", s)).toMatchObject({ daysLeft: 4, warn: false });
    expect(await at("2027-04-06", s)).toMatchObject({ daysLeft: 3, warn: true });
  });

  it("warns a yearly payer in the last 7 days, and the page names the plan", async () => {
    const s = await school();
    on("2027-03-10");
    await pay(s, "yearly");
    expect((await mine(s)).body.data.plan).toBe("yearly");
    expect(await at("2028-03-01", s)).toMatchObject({ plan: "yearly", daysLeft: 8, warn: false });
    expect(await at("2028-03-02", s)).toMatchObject({ daysLeft: 7, warn: true });
  });

  it("never warns before a price is set", async () => {
    const s = await createSchool("Sunrise Public School");
    on("2030-01-01");
    expect(await sub(s)).toMatchObject({ state: "due", warn: false });
  });
});

describe("the free time chosen when a school is approved", () => {
  async function approve(body: object) {
    await setPrice();
    const tenant = await createTenant({ name: "New School", contactEmail: "admin@new.example", approvalStatus: "pending", source: "signup" });
    const res = await request(app).post(`${api}/tenants/${tenant._id}/approve`).set(auth(owner)).send(body);
    return { res, id: tenant._id.toString() };
  }
  const freeTill = async (id: string) => (await request(app).get(`${api}/plans/schools`).set(auth(owner))).body.data.items.find((i: { id: string }) => i.id === id).freeTill;
  const monthsFromToday = (count: number) => addDays(addMonths(new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10), count), -1);

  it("is the months the super admin gives that school", async () => {
    vi.restoreAllMocks();
    const { res, id } = await approve({ freeMonths: 6 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await freeTill(id)).toBe(monthsFromToday(6));
  });

  it("is the usual number when none is given, and none at all for 0", async () => {
    vi.restoreAllMocks();
    expect(await freeTill((await approve({})).id)).toBe(monthsFromToday(3));
    const none = await createTenant({ name: "Paying School", contactEmail: "admin@paying.example", approvalStatus: "pending", source: "signup" });
    await request(app).post(`${api}/tenants/${none._id}/approve`).set(auth(owner)).send({ freeMonths: 0 });
    expect(await freeTill(none._id.toString())).toBe(monthsFromToday(0));
  });

  it("refuses more than 24 months, and the school is not approved", async () => {
    const { res, id } = await approve({ freeMonths: 25 });
    expect(res.status).toBe(400);
    expect((await Tenant.findById(id).lean())?.approvalStatus).toBe("pending");
  });
});

describe("the super admin's list of schools", () => {
  const list = async () => (await request(app).get(`${api}/plans/schools`).set(auth(owner))).body.data.items;

  it("shows each approved school with its students, monthly charge and standing", async () => {
    const s = await school();
    expect(await list()).toEqual([
      { id: s.tenantId, name: "Sunrise Public School", students: 3, rate: 12, monthly: 36, state: "free", freeTill: "2027-03-04", paidTill: null, validTill: "2027-03-04" },
    ]);
  });

  it("lets the super admin change a school's free time", async () => {
    const s = await school();
    const set = await request(app).put(`${api}/plans/schools/${s.tenantId}/free-till`).set(auth(owner)).send({ freeTill: "2027-06-30" });
    expect(set.status, JSON.stringify(set.body)).toBe(200);
    expect((await mine(s)).body.data).toMatchObject({ freeTill: "2027-06-30", validTill: "2027-06-30" });
    expect((await request(app).put(`${api}/plans/schools/${s.tenantId}/free-till`).set(auth(owner)).send({ freeTill: "2027-02-30" })).status).toBe(400);
    expect((await request(app).put(`${api}/plans/schools/${new Types.ObjectId()}/free-till`).set(auth(owner)).send({ freeTill: "2027-06-30" })).status).toBe(404);
  });

  it("a change of the free months is for schools that start after it", async () => {
    const s = await school();
    await mine(s);
    await setPrice({ freeMonths: 0 });
    expect((await mine(s)).body.data.freeTill).toBe("2027-03-04");
  });
});

describe("the receipt of a subscription payment", () => {
  const receipt = (token: string, id: string) => request(app).get(`${api}/accounts/papers/subscription-receipt/${id}`).set(auth(token));

  it("is a PDF named after its number, for the school's administrator", async () => {
    const s = await school();
    const paid = await pay(s, "monthly");
    const res = await receipt(s.token, paid.id);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("application/pdf");
    expect(res.headers["content-disposition"]).toContain(`Subscription-${paid.number}.pdf`);
  });

  it("opens from a link too, for the phone", async () => {
    const s = await school();
    const paid = await pay(s, "yearly");
    const made = await request(app).post(`${api}/accounts/papers/subscription-receipt/${paid.id}/share`).set(auth(s.token)).send({});
    expect(made.status).toBe(200);
    expect((await request(app).get(new URL(made.body.data.url).pathname)).status).toBe(200);
  });

  it("is for the administrator only, of a paid payment of their own school", async () => {
    const s = await school();
    const paid = await pay(s, "monthly");
    expect((await receipt(await addColleague(s.tenantId, "accountant"), paid.id)).status).toBe(403);
    expect((await receipt(await addColleague(s.tenantId, "principal"), paid.id)).status).toBe(403);
    const other = await createSchool("Moonrise Public School");
    expect((await receipt(other.token, paid.id)).status).toBe(404);
    const waiting = (await order(s, "monthly")).body.data;
    expect((await receipt(s.token, waiting.id)).status).toBe(404);
  });
});
