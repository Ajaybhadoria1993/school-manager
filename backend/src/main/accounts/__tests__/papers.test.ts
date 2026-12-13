import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import app from "../../../app";
import { env } from "../../../config/env";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { admit, auth, day, fromTheStart, feeSchool, pay, post as feePost } from "../../../test/fees";
import { addColleague } from "../../../test/schools";
import { parentOf } from "../../../test/parents";
import { Notification } from "../../notifications/models/Notification";
import { ALL_TENANTS } from "../../tenants/plugins/tenantScope";

const api = "/api/v1/accounts";
const paper = (token: string, kind: string, id: string, sub = "") => request(app).get(`${api}/papers/${kind}/${id}${sub}`).set(auth(token)).buffer(true).parse((res, done) => {
  const parts: Buffer[] = [];
  res.on("data", (c: Buffer) => parts.push(c));
  res.on("end", () => done(null, Buffer.concat(parts)));
});
const share = (token: string, kind: string, id: string, body: object = {}) => request(app).post(`${api}/papers/${kind}/${id}/share`).set(auth(token)).send(body);

let school: Awaited<ReturnType<typeof feeSchool>>;
let student: { id: string; guardians: { id: string }[] };
let receipt: string;

beforeEach(async () => {
  await seedSuperAdmin();
  school = await feeSchool();
  student = await admit(school.token, school.c1, "Asha");
  await fromTheStart(school.tenantId);
  receipt = (await pay(school.token, student.id, 5000)).body.data.receiptId as string;
});

describe("the fee receipt as a PDF", () => {
  it("downloads as a PDF named after the receipt and the child", async () => {
    const res = await paper(school.token, "fee-receipt", receipt);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("application/pdf");
    expect(res.headers["content-disposition"]).toContain("Receipt-2026-2027-0001-Asha-Verma.pdf");
    expect((res.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("is still made for a cancelled receipt (stamped), and says nothing of another school's", async () => {
    await feePost(school.token, `/students/${student.id}/payments/${receipt}/cancel`, { reason: "Wrong amount" });
    expect((await paper(school.token, "fee-receipt", receipt)).status).toBe(200);
    const other = await feeSchool("Moonrise Public School");
    const res = await paper(other.token, "fee-receipt", receipt);
    expect(res.status).toBe(404);
  });

  it("is the school's to give: the accountant and the receptionist may, a teacher may not", async () => {
    const accountant = await addColleague(school.tenantId, "accountant");
    expect((await paper(accountant, "fee-receipt", receipt)).status).toBe(200);
    const teacher = await addColleague(school.tenantId, "teacher");
    expect((await paper(teacher, "fee-receipt", receipt)).status).toBe(403);
    expect((await share(teacher, "fee-receipt", receipt)).status).toBe(403);
  });

  it("needs a sign-in, and a good id", async () => {
    expect((await request(app).get(`${api}/papers/fee-receipt/${receipt}`)).status).toBe(401);
    expect((await paper(school.token, "fee-receipt", "not-an-id")).status).toBe(400);
    expect((await paper(school.token, "nothing", receipt)).status).toBe(400);
  });
});

describe("the fee bill as a PDF", () => {
  it("is made for the running year, or for a year named", async () => {
    const res = await paper(school.token, "fee-bill", student.id);
    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toContain("Fee-bill-Asha-Verma-2026-2027.pdf");
    expect((await paper(school.token, "fee-bill", student.id, `?sub=${school.yearId}`)).status).toBe(200);
    expect((await paper(school.token, "fee-bill", "0".repeat(24))).status).toBe(404);
  });
});

describe("a link to a paper", () => {
  it("opens without signing in, as a PDF", async () => {
    const made = await share(school.token, "fee-receipt", receipt);
    expect(made.status).toBe(200);
    expect(made.body.data.url).toMatch(/\/api\/v1\/shared\/.+/);
    const path = new URL(made.body.data.url).pathname;
    const res = await request(app).get(path).buffer(true).parse((r, done) => {
      const parts: Buffer[] = [];
      r.on("data", (c: Buffer) => parts.push(c));
      r.on("end", () => done(null, Buffer.concat(parts)));
    });
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("application/pdf");
    expect(res.headers["content-disposition"]).toContain("inline");
    expect((res.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("is refused when it is changed, expired, or not made by this server", async () => {
    const made = await share(school.token, "fee-receipt", receipt);
    const path = new URL(made.body.data.url).pathname;
    expect((await request(app).get(`${path}x`)).status).toBe(404);
    expect((await request(app).get("/api/v1/shared/not-a-link-at-all-not-a-link")).status).toBe(404);
    const expired = jwt.sign({ typ: "paper", t: school.tenantId, k: "fee-receipt", i: receipt }, env.jwtSecret, { expiresIn: -10 });
    expect((await request(app).get(`/api/v1/shared/${expired}`)).status).toBe(404);
    // A sign-in token is not a link to a paper.
    expect((await request(app).get(`/api/v1/shared/${school.token}`)).status).toBe(404);
  });

  it("is made only for a paper of the caller's school", async () => {
    const other = await feeSchool("Moonrise Public School");
    expect((await share(other.token, "fee-receipt", receipt)).status).toBe(404);
  });

  it("names the school in the link: a link of one school never opens another's paper", async () => {
    const other = await feeSchool("Moonrise Public School");
    const forged = jwt.sign({ typ: "paper", t: other.tenantId, k: "fee-receipt", i: receipt }, env.jwtSecret, { expiresIn: "1d" });
    expect((await request(app).get(`/api/v1/shared/${forged}`)).status).toBe(404);
  });

  it("tells the parents in their app when asked, once per request", async () => {
    const parent = await parentOf(student.guardians[0].id);
    const none = await share(school.token, "fee-receipt", receipt);
    expect(none.body.data.told).toBe(0);
    const res = await share(school.token, "fee-receipt", receipt, { notify: true });
    expect(res.body.data.told).toBe(1);
    const lines = await Notification.find({ tenantId: school.tenantId, userId: parent.userId, kind: "fees.receipt" }).setOptions(ALL_TENANTS).lean();
    expect(lines).toHaveLength(1);
    expect(lines[0].title).toContain("Fee received for Asha Verma");
    expect(lines[0].title).toContain("Rs. 5,000");
  });
});

describe("the voucher of money given back", () => {
  let refund: string;
  const give = async () => (await feePost(school.token, `/students/${student.id}/refunds`, { amount: 300, paidOn: day(0), mode: "cash", note: "Caution money" })).body.data.refunds.at(-1) as { id: string; number: string };
  beforeEach(async () => {
    // Only money in advance (or caution money) can go back: paid over what is owed.
    await pay(school.token, student.id, 100000, { advance: true });
    refund = (await give()).id;
  });

  it("has its own number, and downloads as a PDF named after it and the child", async () => {
    const account = (await request(app).get(`/api/v1/fees/students/${student.id}`).set(auth(school.token))).body.data;
    expect(account.refunds[0].number).toMatch(/^RF\/2026-2027\/.+\/1$/);
    const res = await paper(school.token, "refund-voucher", refund);
    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toContain("Refund-RF-2026-2027");
    expect(res.headers["content-disposition"]).toContain("Asha-Verma.pdf");
    expect((res.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");
    expect((await give()).number).toMatch(/\/2$/);
  });

  it("is still made when the return is cancelled (stamped)", async () => {
    await feePost(school.token, `/students/${student.id}/refunds/${refund}/cancel`, { reason: "Given by mistake" });
    expect((await paper(school.token, "refund-voucher", refund)).status).toBe(200);
  });

  it("is the school's to give, for its own return only", async () => {
    expect((await paper(await addColleague(school.tenantId, "accountant"), "refund-voucher", refund)).status).toBe(200);
    expect((await paper(await addColleague(school.tenantId, "teacher"), "refund-voucher", refund)).status).toBe(403);
    const other = await feeSchool("Moonrise Public School");
    expect((await paper(other.token, "refund-voucher", refund)).status).toBe(404);
  });
});

describe("a link opened to be saved", () => {
  it("is given as a file to keep when asked with download=1", async () => {
    const made = await share(school.token, "fee-receipt", receipt);
    const path = new URL(made.body.data.url).pathname;
    const res = await request(app).get(`${path}?download=1`);
    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toContain("attachment");
    expect(res.headers["content-disposition"]).toContain("Receipt-2026-2027-0001-Asha-Verma.pdf");
  });
});
