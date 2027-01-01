import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { addColleague } from "../../../test/schools";
import { itKeepsSchoolsApart } from "../../../test/tenantIsolation";
import { addTeacher, auth } from "../../../test/timetable";
import { User } from "../../users/models/User";

/** Chat between the people of one school (docs/chat.md, asked 2026-12-05): one to one, kept, pushed live; with the parents too since 2027-01-01. */

const api = "/api/v1/chat";
const people = (token: string) => request(app).get(`${api}/people`).set(auth(token));
const thread = (token: string, userId: string, query = "") => request(app).get(`${api}/${userId}/messages${query}`).set(auth(token));
const say = (token: string, userId: string, text: unknown) => request(app).post(`${api}/${userId}/messages`).set(auth(token)).send({ text });
const readThread = (token: string, userId: string) => request(app).post(`${api}/${userId}/read`).set(auth(token));
const unread = async (token: string) => (await request(app).get(`${api}/unread`).set(auth(token))).body.data.unread as number;

async function idOf(token: string): Promise<string> {
  return (await request(app).get("/api/v1/auth/me").set(auth(token))).body.data.user.id as string;
}

async function setUp() {
  const s = await classroomSchool();
  // The parent's app has opened Chat: one whose app has none yet is not written to.
  await unread(s.tokens.ravi);
  return { s, adminId: await idOf(s.token), meenaId: await idOf(s.tokens.meena), devId: await idOf(s.tokens.dev) };
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("who can be written to", () => {
  it("is every other person of the school with an open login, and for a class teacher the parents of their class", async () => {
    const { s, meenaId } = await setUp();
    const res = await people(s.tokens.meena);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const names = (res.body.data as { userId: string; name: string }[]).map((p) => p.name);
    expect(names).toContain("Dev Patel");
    expect(names).toContain("Asha Verma"); // the school admin of createSchool
    expect(names).not.toContain("Ravi Verma");
    expect((res.body.data as { userId: string }[]).map((p) => p.userId)).not.toContain(meenaId);

    // The class teacher and the parents of the class write to each other; who only teaches a subject there does not.
    const raviId = await idOf(s.tokens.ravi);
    expect((await say(s.tokens.meena, raviId, "Hello")).status).toBe(201);
    expect((await say(s.tokens.ravi, meenaId, "Hello")).status).toBe(201);
    expect((await say(s.tokens.dev, raviId, "Hello")).status).toBe(404);
    expect((await people(s.tokens.ravi)).body.data.map((p: { name: string }) => p.name)).toEqual(["Meena Singh"]);
    expect((await say(s.tokens.meena, meenaId, "Me")).status).toBe(404);
  });

  // The id in the address may be typed in capitals: it is still the same person, and must not make a conversation nobody reads.
  it("is the same person whether the id is typed in capitals or not: never a thread of its own, never oneself", async () => {
    const { s, meenaId, devId } = await setUp();
    expect((await say(s.tokens.meena, meenaId.toUpperCase(), "Me")).status).toBe(404);
    expect((await say(s.tokens.meena, "abcdefghijkl", "Odd")).status).toBe(404);

    const sent = await say(s.tokens.meena, devId.toUpperCase(), "Hello Dev");
    expect(sent.status, JSON.stringify(sent.body)).toBe(201);
    expect(sent.body.data.toId).toBe(devId);
    // Dev finds it in the thread and in the unread count, however either of them spells the id.
    expect(await unread(s.tokens.dev)).toBe(1);
    for (const spelling of [meenaId, meenaId.toUpperCase()]) {
      const seen = await thread(s.tokens.dev, spelling);
      expect(seen.body.data.items.map((m: { text: string }) => m.text)).toEqual(["Hello Dev"]);
    }
    expect((await thread(s.tokens.meena, devId.toUpperCase())).body.data.items).toHaveLength(1);
  });
});

describe("a teacher with no login", () => {
  // 2026-12-05: "mere to 52 teacher h per chat mein bas 4 aa rahe h".
  it("is listed after the others, marked as not reachable, and cannot be written to", async () => {
    const { s } = await setUp();
    const id = await addTeacher(s.token, "Nitin Joshi", { mobile: "9876522222" });
    const list = (await people(s.token)).body.data as { userId: string; name: string; canChat: boolean; note: string | null; recordId: string | null }[];
    const nitin = list.find((p) => p.name === "Nitin Joshi")!;
    expect(nitin).toMatchObject({ canChat: false, note: "No login yet", recordId: id });
    expect(list[list.length - 1].name).toBe("Nitin Joshi");
    expect(list.find((p) => p.name === "Dev Patel")).toMatchObject({ canChat: true, note: null });
    expect(list.filter((p) => p.name === "Dev Patel")).toHaveLength(1);
    expect((await say(s.token, nitin.userId, "Hello")).status).toBe(404);
  });
});

describe("a conversation", () => {
  it("is read by the two of them only, counts as unread until opened, and says when it was seen", async () => {
    const { s, adminId, meenaId } = await setUp();
    const sent = await say(s.token, meenaId, "  Please send the marks  ");
    expect(sent.status, JSON.stringify(sent.body)).toBe(201);
    expect(sent.body.data).toMatchObject({ fromId: adminId, toId: meenaId, text: "Please send the marks", readAt: null });

    expect(await unread(s.tokens.meena)).toBe(1);
    expect(await unread(s.token)).toBe(0);
    const list = (await people(s.tokens.meena)).body.data;
    expect(list[0]).toMatchObject({ userId: adminId, lastText: "Please send the marks", lastMine: false, unread: 1 });

    expect((await readThread(s.tokens.meena, adminId)).body.data).toEqual({ unread: 0 });
    expect((await thread(s.token, meenaId)).body.data.items[0].readAt).not.toBeNull();
    await say(s.tokens.meena, adminId, "Sending now");
    expect((await thread(s.token, meenaId)).body.data.items.map((m: { text: string }) => m.text)).toEqual(["Please send the marks", "Sending now"]);
    expect((await thread(s.tokens.dev, meenaId)).body.data.items).toEqual([]);
  });

  it("comes a page at a time, the newest page first", async () => {
    const { s, meenaId } = await setUp();
    for (const n of [1, 2, 3]) await say(s.token, meenaId, `Message ${n}`);
    const newest = (await thread(s.token, meenaId, "?limit=2")).body.data;
    expect(newest.items.map((m: { text: string }) => m.text)).toEqual(["Message 2", "Message 3"]);
    expect(newest.hasMore).toBe(true);
    const older = (await thread(s.token, meenaId, `?limit=2&before=${newest.items[0].id}`)).body.data;
    expect(older.items.map((m: { text: string }) => m.text)).toEqual(["Message 1"]);
    expect(older.hasMore).toBe(false);
  });

  it("takes neither an empty message nor one too long, and ends when a login is closed", async () => {
    const { s, devId } = await setUp();
    for (const text of ["   ", "x".repeat(2001), 5]) expect((await say(s.token, devId, text)).status).toBe(400);
    await User.updateOne({ _id: devId }, { $set: { isActive: false } });
    expect((await say(s.token, devId, "Hi")).status).toBe(404);
  });

  it("goes any way between the admin, a teacher and the office roles", async () => {
    const { s, adminId, meenaId, devId } = await setUp();
    const accountant = await addColleague(s.tenantId, "accountant");
    const staff = await addColleague(s.tenantId, "staff");
    const [accountantId, staffId] = [await idOf(accountant), await idOf(staff)];
    const ways: [string, string][] = [
      [s.tokens.meena, adminId],
      [s.tokens.meena, devId],
      [s.tokens.meena, staffId],
      [staff, meenaId],
      [staff, adminId],
      [staff, accountantId],
      [accountant, meenaId],
      [s.token, staffId],
    ];
    for (const [from, to] of ways) expect((await say(from, to, "Hello")).status).toBe(201);
    expect(await unread(staff)).toBe(2);
  });
});

itKeepsSchoolsApart("chat", {
  seed: async (a) => {
    const colleague = await addColleague(a.tenantId, "principal");
    const colleagueId = await idOf(colleague);
    expect((await say(a.token, colleagueId, "Hello")).status).toBe(201);
    return { colleagueId };
  },
  snapshot: async (a, ctx) => (await thread(a.token, ctx.colleagueId)).body.data,
  lists: [{ name: "the people to write to", path: `${api}/people`, showsRecords: (body) => body.data.some((p: { lastText: string | null }) => !!p.lastText) }],
  probes: [
    { name: "reading a conversation", method: "get", path: (c) => `${api}/${c.colleagueId}/messages` },
    { name: "writing to a person", method: "post", path: (c) => `${api}/${c.colleagueId}/messages`, body: () => ({ text: "Hi" }) },
    { name: "marking read", method: "post", path: (c) => `${api}/${c.colleagueId}/read` },
  ],
});
