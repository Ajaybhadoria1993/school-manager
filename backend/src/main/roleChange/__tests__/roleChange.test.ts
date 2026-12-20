import request from "supertest";
import { describe, expect, it, vi } from "vitest";

const { sent } = vi.hoisted(() => ({ sent: [] as { to: string; subject: string; text?: string }[] }));
// No real email in tests: capture what would have been sent.
vi.mock("../../../utils/email", () => ({
  sendEmail: vi.fn(async (message: (typeof sent)[number]) => {
    sent.push(message);
    return { delivered: true };
  }),
  verifySmtp: vi.fn(),
}));

import app from "../../../app";
import { createSchool, PASSWORD } from "../../../test/schools";
import { hashPassword } from "../../../utils/authUtils";
import { User } from "../../users/models/User";
import { NotificationService } from "../../notifications/services/notification.service";

/**
 * The main admin's own post (2026-12-20, the owner): not changed by themselves. They send a request with a reason from their profile; the
 * platform team (super admin) sees every school's requests and approves or rejects each; the post changes on approval.
 */

const as = (token: string) => ({ Authorization: `Bearer ${token}` });
const api = (path: string) => `/api/v1${path}`;

async function superAdmin(): Promise<string> {
  await User.create({ name: "Platform", email: "platform@role.example", passwordHash: await hashPassword(PASSWORD), role: "super_admin", tenantId: null });
  const res = await request(app).post(api("/auth/login")).send({ email: "platform@role.example", password: PASSWORD });
  return res.body.data.accessToken as string;
}

async function schoolOf(name: string, designation = "Principal") {
  const school = await createSchool(name);
  await User.updateMany({ role: "school_admin", tenantId: school.tenantId }, { $set: { designation } });
  return school;
}

const ask = (token: string, body: object) => request(app).post(api("/role-change")).set(as(token)).send(body);
const mine = (token: string) => request(app).get(api("/role-change")).set(as(token));
const all = (token: string, status = "pending") => request(app).get(api(`/tenants/role-changes?status=${status}`)).set(as(token));
const designationOf = async (tenantId: string) => (await User.findOne({ tenantId, role: "school_admin" }).lean())!.designation;

describe("the admin asks", () => {
  it("cannot change their own post from the profile", async () => {
    const school = await schoolOf("Role One");
    const res = await request(app).put(api("/profile")).set(as(school.token)).send({ designation: "Director" });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("ROLE_NEEDS_APPROVAL");
    expect(await designationOf(school.tenantId)).toBe("Principal");
    // Sending the post they have is no change.
    expect((await request(app).put(api("/profile")).set(as(school.token)).send({ designation: "Principal", name: "Asha V" })).status).toBe(200);
  });

  it("sends one request at a time, with a reason, for a different post", async () => {
    const school = await schoolOf("Role Two");
    expect((await ask(school.token, { role: "Director" })).status).toBe(400);
    expect((await ask(school.token, { role: "Principal", reason: "Already" })).body.code).toBe("ROLE_UNCHANGED");

    const made = await ask(school.token, { role: "Director", reason: "I was made a director" });
    expect(made.status).toBe(201);
    expect(made.body.data).toMatchObject({ from: "Principal", to: "Director", reason: "I was made a director", status: "pending" });
    expect((await ask(school.token, { role: "Owner", reason: "Again" })).body.code).toBe("REQUEST_PENDING");
    expect((await mine(school.token)).body.data).toMatchObject({ current: "Principal", request: { to: "Director", status: "pending" } });
    expect(await designationOf(school.tenantId)).toBe("Principal");
  });

  it("tells the platform team by email", async () => {
    await superAdmin();
    const school = await schoolOf("Role Mail");
    sent.length = 0;
    await ask(school.token, { role: "Director", reason: "I was made a director" });
    const mail = sent.filter((m) => m.to === "platform@role.example");
    expect(mail).toHaveLength(1);
    expect(mail[0].subject).toContain("Role Mail");
    expect(mail[0].text).toContain("Principal to Director");
    expect(mail[0].text).toContain("I was made a director");
    expect(mail[0].text).toContain("/super-admin/role-changes");
    // A request that is refused sends nothing.
    sent.length = 0;
    await ask(school.token, { role: "Owner", reason: "Again" });
    expect(sent).toHaveLength(0);
  });

  it("can take a pending request back", async () => {
    const school = await schoolOf("Role Three");
    await ask(school.token, { role: "Director", reason: "Wrong one" });
    expect((await request(app).delete(api("/role-change")).set(as(school.token))).status).toBe(200);
    expect((await mine(school.token)).body.data.request).toBeNull();
    expect((await ask(school.token, { role: "Owner", reason: "This one" })).status).toBe(201);
  });

  it("is only the school admin's", async () => {
    const platform = await superAdmin();
    expect((await ask(platform, { role: "Director", reason: "No" })).status).toBe(403);
    const school = await schoolOf("Role Four");
    expect((await all(school.token)).status).toBe(403);
  });
});

describe("the platform team answers", () => {
  it("lists every school's requests and approves one: the post changes and the admin hears of it", async () => {
    const platform = await superAdmin();
    const first = await schoolOf("Role Five");
    const second = await schoolOf("Role Six", "Director");
    const made = (await ask(first.token, { role: "Director", reason: "Board decision" })).body.data;
    await ask(second.token, { role: "Chairman", reason: "New chairman" });

    const list = await all(platform);
    expect(list.status).toBe(200);
    expect(list.body.data.items.map((r: { school: string }) => r.school).sort()).toEqual(["Role Five", "Role Six"]);
    expect(list.body.data.items.find((r: { id: string }) => r.id === made.id)).toMatchObject({ admin: "Asha Verma", from: "Principal", to: "Director", reason: "Board decision" });

    const done = await request(app).post(api(`/tenants/role-changes/${made.id}/approve`)).set(as(platform));
    expect(done.status).toBe(200);
    expect(await designationOf(first.tenantId)).toBe("Director");
    expect((await mine(first.token)).body.data).toMatchObject({ current: "Director", request: { status: "approved" } });
    await NotificationService.idle();
    const bell = (await request(app).get(api("/notifications")).set(as(first.token))).body.data.items as { title: string }[];
    expect(bell[0].title).toBe("Your role is now Director");

    expect((await request(app).post(api(`/tenants/role-changes/${made.id}/approve`)).set(as(platform))).body.code).toBe("REQUEST_ANSWERED");
    expect((await all(platform)).body.data.items).toHaveLength(1);
    expect((await all(platform, "all")).body.data.items).toHaveLength(2);
  });

  it("rejects with a reason the admin can read; the post stays", async () => {
    const platform = await superAdmin();
    const school = await schoolOf("Role Seven");
    const made = (await ask(school.token, { role: "Owner", reason: "Bought the school" })).body.data;

    expect((await request(app).post(api(`/tenants/role-changes/${made.id}/reject`)).set(as(platform)).send({})).status).toBe(400);
    const done = await request(app).post(api(`/tenants/role-changes/${made.id}/reject`)).set(as(platform)).send({ reason: "Send the ownership papers first" });
    expect(done.status).toBe(200);
    expect(await designationOf(school.tenantId)).toBe("Principal");
    expect((await mine(school.token)).body.data.request).toMatchObject({ status: "rejected", note: "Send the ownership papers first" });
  });
});
