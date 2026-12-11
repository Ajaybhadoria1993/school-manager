import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { Types } from "mongoose";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { clock } from "../../../utils/clock";
import { LOGIN_PASSWORD, admit, classroomSchool as makeSchool, signInAs } from "../../../test/classroom";
import { postStaff } from "../../../test/logins";
import { addColleague } from "../../../test/schools";
import { addedToTheApp } from "../../../test/teachers";
import { addTiming, auth } from "../../../test/timetable";
import { StaffMember } from "../../staff/models/StaffMember";
import { Notification } from "../models/Notification";
import { NotificationService } from "../services/notification.service";

/**
 * "Admin level par sab notification aana chahiye: kaun kab aaya, school ke logon ne kya activity ki" (2026-12-05), and the necessary ones for
 * teachers and staff. 5 Nov 2026 is a Thursday; school runs 8:30 AM to 2:20 PM.
 */

const api = "/api/v1";
const THU = "2026-11-05";
const at = (hhmm: string) => vi.spyOn(clock, "now").mockReturnValue(new Date(`${THU}T${hhmm}:00+05:30`));

interface Item {
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
}

async function bell(token: string) {
  await NotificationService.idle();
  const res = await request(app).get(`${api}/notifications`).set(auth(token));
  expect(res.status).toBe(200);
  return res.body.data.items as Item[];
}
const empty = async (tenantId: string) => {
  await NotificationService.idle();
  await Notification.deleteMany({ tenantId });
};

async function setUp() {
  const s = await makeSchool();
  await addTiming(s.token);
  for (const id of [s.meena, s.dev]) await request(app).patch(`${api}/staff/teachers/${id}`).set(auth(s.token)).send({ joiningDate: "2026-04-01" });
  await addedToTheApp(s.tenantId, [s.meena, s.dev]);
  const added = await postStaff(s.token, { name: "Asha Rao", role: "receptionist", mobile: "9876500001", login: { username: "sun.desk", password: LOGIN_PASSWORD } });
  expect(added.status, JSON.stringify(added.body)).toBe(201);
  await StaffMember.collection.updateMany({ tenantId: new Types.ObjectId(s.tenantId) }, { $set: { createdAt: new Date("2026-04-01T00:00:00.000Z"), joiningDate: new Date("2026-04-01T00:00:00.000Z") } });
  const desk = await signInAs("sun.desk@mail.test");
  await empty(s.tenantId);
  return { s, desk };
}

beforeEach(async () => {
  await seedSuperAdmin();
});
afterEach(() => vi.restoreAllMocks());

describe("who came and when", () => {
  it("a teacher's coming (late said so) and leaving reach the school's bell, a repeated scan out does not", async () => {
    const { s } = await setUp();
    const code = (await request(app).post(`${api}/attendance/qr`).set(auth(s.token))).body.data.code as string;
    await request(app).put(`${api}/attendance/qr/settings`).set(auth(s.token)).send({ method: "qr", scanOut: true });
    const scan = () => request(app).post(`${api}/attendance/qr/scan`).set(auth(s.tokens.meena)).send({ code });
    await empty(s.tenantId);

    at("08:40");
    await scan();
    expect(await bell(s.token)).toMatchObject([{ kind: "person.came", title: "Meena Singh came at 8:40 AM", body: "Teacher · late by 10 min", link: "/attendance/teachers" }]);
    at("14:25");
    await scan();
    at("14:40");
    await scan();
    const items = await bell(s.token);
    expect(items.map((i) => i.kind)).toEqual(["person.left", "person.came"]);
    expect(items[0]).toMatchObject({ title: "Meena Singh left at 2:25 PM", body: "Teacher" });
    expect(await bell(s.tokens.meena)).toEqual([]);
  });

  it("a staff member who marks themselves present too", async () => {
    const { s, desk } = await setUp();
    at("08:10");
    await request(app).post(`${api}/attendance/staff/me/present`).set(auth(desk));
    expect(await bell(s.token)).toMatchObject([{ kind: "person.came", title: "Asha Rao came at 8:10 AM", link: "/attendance/staff" }]);
  });
});

describe("what the school's people do", () => {
  it("an admission reaches the school's bell with who did it, and the class teacher; not the one who did it", async () => {
    const { s } = await setUp();
    const principal = await addColleague(s.tenantId, "principal");
    const res = await admit(principal, s.a.classId, s.a.sectionId, "Neha", "Jain", { name: "Amit Jain", relation: "Father", isPrimary: true, mobile: "9876511111" });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(await bell(s.token)).toMatchObject([{ kind: "school.activity", title: "Colleague admitted a student", body: "Neha Jain", link: `/school/students/${res.body.data.id}` }]);
    expect(await bell(s.tokens.meena)).toMatchObject([{ kind: "class.student", title: "New student in your class: Neha Jain" }]);
    expect(await bell(principal)).toEqual([]);
  });

  it("a refused save says nothing", async () => {
    const { s } = await setUp();
    const principal = await addColleague(s.tenantId, "principal");
    await empty(s.tenantId);
    const res = await request(app).post(`${api}/students`).set(auth(principal)).send({});
    expect(res.status).toBe(400);
    expect(await bell(s.token)).toEqual([]);
  });

  it("the first save of a class's timetable reaches the school and the teachers of that class; a later one does not tell the teachers again", async () => {
    const { s } = await setUp();
    const principal = await addColleague(s.tenantId, "principal");
    const cells = [{ day: 1, period: 1, lessons: [{ subjectId: s.maths, teacherId: s.meena }] }];
    await empty(s.tenantId);
    const res = await request(app).put(`${api}/timetable/grid`).set(auth(principal)).send({ ...s.a, cells });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await bell(s.token))[0]).toMatchObject({ kind: "school.activity" });
    expect((await bell(s.tokens.meena))[0]).toMatchObject({ kind: "timetable.published", title: "Time table of Class 5 is ready" });
    await request(app).put(`${api}/timetable/grid`).set(auth(principal)).send({ ...s.a, cells });
    expect((await bell(s.tokens.meena)).filter((n: { kind: string }) => n.kind === "timetable.published")).toHaveLength(1);
    expect((await bell(s.tokens.kiran))).toEqual([]);
  });
});
