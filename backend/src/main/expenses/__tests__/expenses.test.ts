import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { auth, day, feeSchool } from "../../../test/fees";
import { addColleague } from "../../../test/schools";

const api = "/api/v1/expenses";
const get = (token: string, path = "") => request(app).get(`${api}${path}`).set(auth(token));
const post = (token: string, path: string, body: object = {}) => request(app).post(`${api}${path}`).set(auth(token)).send(body);
const put = (token: string, path: string, body: object) => request(app).put(`${api}${path}`).set(auth(token)).send(body);

const EXPENSE = { date: day(-1), head: "Stationery and printing", title: "Chalk and registers", amount: 1250.5, mode: "cash" };

let school: Awaited<ReturnType<typeof feeSchool>>;
beforeEach(async () => {
  await seedSuperAdmin();
  school = await feeSchool();
});

describe("writing an expense", () => {
  it("is numbered per session and keeps what was said", async () => {
    const one = await post(school.token, "", EXPENSE);
    expect(one.status).toBe(201);
    expect(one.body.data).toMatchObject({ number: "EXP/2026-2027/0001", head: "Stationery and printing", amount: 1250.5, mode: "cash", status: "valid", vendorName: null });
    const two = await post(school.token, "", { ...EXPENSE, title: "Bulbs", head: "Electricity" });
    expect(two.body.data.number).toBe("EXP/2026-2027/0002");
    expect((await get(school.token, `/${one.body.data.id}`)).body.data.title).toBe("Chalk and registers");
  });

  it("says what is wrong, box by box", async () => {
    const res = await post(school.token, "", { date: day(5), head: "Nothing", title: "", amount: 0, mode: "cheque" });
    expect(res.status).toBe(400);
    const paths = res.body.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(["date", "head", "title", "amount"]));
    const cheque = await post(school.token, "", { ...EXPENSE, mode: "cheque" });
    expect(cheque.body.details).toEqual([{ path: "reference", message: "Write the cheque or transaction number" }]);
    expect((await post(school.token, "", { ...EXPENSE, mode: "cheque", reference: "004512" })).status).toBe(201);
    expect((await post(school.token, "", { ...EXPENSE, amount: 10.123 })).status).toBe(400);
    expect((await post(school.token, "", { ...EXPENSE, date: day(-400) })).body.details[0].path).toBe("date");
  });

  it("can be to a vendor of the school, and keeps the vendor's name as it was", async () => {
    const vendor = (await post(school.token, "/vendors", { name: "Gupta Stationers", mobile: "9876543210", gstin: "23abcde1234f1z5" })).body.data;
    expect(vendor.gstin).toBe("23ABCDE1234F1Z5");
    const made = await post(school.token, "", { ...EXPENSE, vendorId: vendor.id, billNumber: "B-77" });
    expect(made.body.data.vendorName).toBe("Gupta Stationers");
    await put(school.token, `/vendors/${vendor.id}`, { name: "Gupta Book Depot" });
    expect((await get(school.token, `/${made.body.data.id}`)).body.data.vendorName).toBe("Gupta Stationers");
    const missing = await post(school.token, "", { ...EXPENSE, vendorId: "0".repeat(24) });
    expect(missing.status).toBe(404);
    expect(missing.body.code).toBe("VENDOR_NOT_FOUND");
  });

  it("is cancelled with a reason, once, and never deleted", async () => {
    const made = (await post(school.token, "", EXPENSE)).body.data;
    expect((await post(school.token, `/${made.id}/cancel`, {})).status).toBe(400);
    const done = await post(school.token, `/${made.id}/cancel`, { reason: "Entered twice" });
    expect(done.body.data).toMatchObject({ status: "cancelled", cancelled: { reason: "Entered twice" } });
    expect((await post(school.token, `/${made.id}/cancel`, { reason: "Again" })).body.code).toBe("EXPENSE_CANCELLED");
    expect((await post(school.token, `/${"0".repeat(24)}/cancel`, { reason: "x" })).status).toBe(404);
    // The number is not used again.
    expect((await post(school.token, "", EXPENSE)).body.data.number).toBe("EXP/2026-2027/0002");
  });
});

describe("the list", () => {
  it("counts only what is not cancelled, by head, and filters", async () => {
    await post(school.token, "", EXPENSE);
    await post(school.token, "", { ...EXPENSE, head: "Electricity", title: "Bill", amount: 4000, date: day(-3) });
    const wrong = (await post(school.token, "", { ...EXPENSE, head: "Electricity", title: "Wrong", amount: 999 })).body.data;
    await post(school.token, `/${wrong.id}/cancel`, { reason: "Typing mistake" });

    const all = (await get(school.token)).body.data;
    expect(all.spent).toBe(5250.5);
    expect(all.count).toBe(2);
    expect(all.byHead).toEqual([
      { head: "Electricity", amount: 4000, count: 1 },
      { head: "Stationery and printing", amount: 1250.5, count: 1 },
    ]);
    expect(all.items.map((i: { title: string }) => i.title)).toEqual(["Chalk and registers", "Bill"]);
    const both = (await get(school.token, "?show=all")).body.data;
    expect(both.items).toHaveLength(3);
    expect((await get(school.token, "?show=cancelled")).body.data.items.map((i: { title: string }) => i.title)).toEqual(["Wrong"]);
    expect((await get(school.token, "?head=Electricity")).body.data.spent).toBe(4000);
    expect((await get(school.token, `?from=${day(-2)}`)).body.data.items).toHaveLength(1);
    expect((await get(school.token, "?q=chalk")).body.data.items).toHaveLength(1);
    expect((await get(school.token, "?head=Nothing")).status).toBe(400);
  });
});

describe("vendors", () => {
  it("are never deleted: inactive ones are left out of the choices, and a name is taken once", async () => {
    const a = (await post(school.token, "/vendors", { name: "Sharma Electricals" })).body.data;
    const dup = await post(school.token, "/vendors", { name: "sharma electricals" });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe("VENDOR_EXISTS");
    expect((await post(school.token, "/vendors", { name: "Bad", mobile: "12345" })).body.details[0].path).toBe("mobile");
    await post(school.token, "", { ...EXPENSE, vendorId: a.id, amount: 300 });
    await post(school.token, `/vendors/${a.id}/deactivate`);
    expect((await get(school.token, "/options")).body.data.vendors).toEqual([]);
    expect((await get(school.token, "/vendors")).body.data.items).toEqual([]);
    const listed = (await get(school.token, "/vendors?show=inactive")).body.data.items;
    expect(listed).toMatchObject([{ name: "Sharma Electricals", active: false, paid: 300, bills: 1 }]);
    expect((await post(school.token, "", { ...EXPENSE, vendorId: a.id })).body.details[0].path).toBe("vendorId");
    await post(school.token, `/vendors/${a.id}/reactivate`);
    expect((await get(school.token, "/options")).body.data.vendors).toHaveLength(1);
  });
});

describe("who may", () => {
  it("lets the accountant do everything and a receptionist nothing", async () => {
    const accountant = await addColleague(school.tenantId, "accountant");
    expect((await post(accountant, "", EXPENSE)).status).toBe(201);
    expect((await get(accountant)).status).toBe(200);
    const reception = await addColleague(school.tenantId, "receptionist");
    expect((await get(reception)).status).toBe(403);
    expect((await post(reception, "", EXPENSE)).status).toBe(403);
    const teacher = await addColleague(school.tenantId, "teacher");
    expect((await get(teacher, "/options")).status).toBe(403);
    expect((await request(app).get(api)).status).toBe(401);
  });
});

describe("the voucher", () => {
  it("is a PDF of the expense, for whoever may see expenses", async () => {
    const made = (await post(school.token, "", EXPENSE)).body.data;
    const res = await request(app).get(`/api/v1/accounts/papers/expense-voucher/${made.id}`).set(auth(school.token)).buffer(true).parse((r, done) => {
      const parts: Buffer[] = [];
      r.on("data", (c: Buffer) => parts.push(c));
      r.on("end", () => done(null, Buffer.concat(parts)));
    });
    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toContain("Voucher-EXP-2026-2027-0001.pdf");
    expect((res.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");
    const reception = await addColleague(school.tenantId, "receptionist");
    expect((await request(app).get(`/api/v1/accounts/papers/expense-voucher/${made.id}`).set(auth(reception))).status).toBe(403);
  });
});

describe("the same bill typed twice (QA 2026-12-12)", () => {
  it("is refused for the same vendor, while another vendor, no vendor, or a cancelled bill may use the number", async () => {
    const a = (await post(school.token, "/vendors", { name: "Sharma Electricals" })).body.data;
    const b = (await post(school.token, "/vendors", { name: "Verma Stationers" })).body.data;
    const first = await post(school.token, "", { ...EXPENSE, vendorId: a.id, billNumber: "B-77" });
    expect(first.status).toBe(201);
    const again = await post(school.token, "", { ...EXPENSE, vendorId: a.id, billNumber: " b-77 " });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("EXPENSE_BILL_EXISTS");
    expect(again.body.message).toBe(`Bill B-77 of Sharma Electricals is already entered (${first.body.data.number})`);
    expect((await post(school.token, "", { ...EXPENSE, vendorId: b.id, billNumber: "B-77" })).status).toBe(201);
    expect((await post(school.token, "", { ...EXPENSE, billNumber: "B-77" })).status).toBe(201);
    expect((await post(school.token, `/${first.body.data.id}/cancel`, { reason: "Typed twice" })).status).toBe(200);
    expect((await post(school.token, "", { ...EXPENSE, vendorId: a.id, billNumber: "B-77" })).status).toBe(201);
  });
});
