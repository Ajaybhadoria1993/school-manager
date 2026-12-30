import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";
import { Types } from "mongoose";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { StudentFeedback } from "../models/StudentFeedback";
import { NotificationService } from "../../notifications/services/notification.service";

/**
 * Feedback about a child (2026-12-18, the owner): any teacher of a class (the class teacher, or one who only teaches a subject there) writes
 * as many notes about a child as they like, each with its day and time. Only the child's class teacher and the school read them: never the
 * parent, and never the class's other teachers. A subject teacher reads back only what they wrote themselves.
 *
 * Sunrise school (test/classroom.ts): Meena Singh is the class teacher of 5 - A (and teaches its Mathematics), Dev Patel teaches 5 - A's
 * English only, Kiran Rao teaches nothing. Asha Verma and Kabir Rao are in 5 - A, Mira Shah in Class 1.
 */

const API = "/api/v1/classroom/feedback";
const write = (token: string, studentId: string, text: string) => request(app).post(API).set(auth(token)).send({ studentId, text });
const read = (token: string, studentId: string) => request(app).get(`${API}?studentId=${studentId}`).set(auth(token));
const bell = async (token: string) => (await request(app).get("/api/v1/notifications").set(auth(token))).body.data.items as { kind: string; title: string; body: string }[];

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a teacher writes feedback about a child of their class", () => {
  it("a subject teacher who is not the class teacher writes it, with the day and time and their name", async () => {
    const s = await classroomSchool();
    const res = await write(s.tokens.dev, s.asha.id, "  Reads well but forgets the homework.  ");
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data).toMatchObject({ text: "Reads well but forgets the homework.", author: { name: "Dev Patel" }, mine: true });
    expect(Number.isNaN(Date.parse(res.body.data.createdAt))).toBe(false);
  });

  it("as many as they like, newest first", async () => {
    const s = await classroomSchool();
    await write(s.tokens.dev, s.asha.id, "First");
    await write(s.tokens.dev, s.asha.id, "Second");
    await write(s.tokens.dev, s.asha.id, "Third");
    const res = await read(s.tokens.dev, s.asha.id);
    expect(res.body.data.items.map((i: { text: string }) => i.text)).toEqual(["Third", "Second", "First"]);
  });

  it("a teacher who teaches nothing there, and a child of another class, are not theirs: 404", async () => {
    const s = await classroomSchool();
    expect((await write(s.tokens.kiran, s.asha.id, "Hello")).status).toBe(404);
    expect((await write(s.tokens.dev, s.mira.id, "Hello")).status).toBe(404);
    expect((await read(s.tokens.kiran, s.asha.id)).status).toBe(404);
    expect((await read(s.tokens.dev, s.mira.id)).status).toBe(404);
  });

  it("a note must have words, and not be endless", async () => {
    const s = await classroomSchool();
    expect((await write(s.tokens.dev, s.asha.id, "   ")).status).toBe(400);
    expect((await write(s.tokens.dev, s.asha.id, "x".repeat(1001))).status).toBe(400);
    expect((await write(s.tokens.dev, "not-an-id", "Hello")).status).toBe(400);
  });

  it("a parent does not write; the school does (2026-12-30), and its note reaches the child's class teacher, not a subject teacher", async () => {
    const s = await classroomSchool();
    expect((await write(s.tokens.ravi, s.asha.id, "Hello")).status).toBe(403);
    const made = await write(s.tokens.admin, s.asha.id, "Please talk to the parents");
    expect(made.status).toBe(201);
    expect(made.body.data).toMatchObject({ mine: true, author: { role: "School admin" }, classTeachers: ["Meena Singh"] });
    const texts = (res: request.Response) => res.body.data.items.map((i: { text: string }) => i.text);
    expect(texts(await read(s.tokens.meena, s.asha.id))).toEqual(["Please talk to the parents"]);
    expect(texts(await read(s.tokens.dev, s.asha.id))).toEqual([]);
    await NotificationService.idle();
    expect((await bell(s.tokens.meena)).filter((n) => n.kind === "student.feedback")).toHaveLength(1);
    expect((await bell(s.tokens.dev)).filter((n) => n.kind === "student.feedback")).toHaveLength(0);
  });
});

describe("who reads it", () => {
  it("the class teacher reads every teacher's notes about the children of their class, the school reads all, a subject teacher only their own", async () => {
    const s = await classroomSchool();
    await write(s.tokens.dev, s.asha.id, "From Dev");
    await write(s.tokens.meena, s.asha.id, "From Meena");
    const texts = (res: request.Response) => res.body.data.items.map((i: { text: string }) => i.text).sort();
    expect(texts(await read(s.tokens.meena, s.asha.id))).toEqual(["From Dev", "From Meena"]);
    expect(texts(await read(s.tokens.admin, s.asha.id))).toEqual(["From Dev", "From Meena"]);
    expect(texts(await read(s.tokens.dev, s.asha.id))).toEqual(["From Dev"]);
    const seen = (await read(s.tokens.meena, s.asha.id)).body.data.items as { text: string; mine: boolean; author: { name: string } }[];
    expect(seen.find((i) => i.text === "From Dev")).toMatchObject({ mine: false, author: { name: "Dev Patel" } });
  });

  it("a note about one child is not shown under another", async () => {
    const s = await classroomSchool();
    await write(s.tokens.dev, s.asha.id, "About Asha");
    expect((await read(s.tokens.meena, s.kabir.id)).body.data.items).toEqual([]);
  });

  it("a parent never reads it", async () => {
    const s = await classroomSchool();
    await write(s.tokens.dev, s.asha.id, "About Asha");
    expect((await read(s.tokens.ravi, s.asha.id)).status).toBe(403);
  });
});

describe("the bell", () => {
  it("tells the class teacher and the school, not the writer and not another teacher", async () => {
    const s = await classroomSchool();
    await write(s.tokens.dev, s.asha.id, "Needs to sit in front");
    await NotificationService.idle();
    const forMeena = (await bell(s.tokens.meena)).filter((n) => n.kind === "student.feedback");
    expect(forMeena).toHaveLength(1);
    expect(forMeena[0].title).toBe("Dev Patel wrote feedback about Asha Verma");
    expect(forMeena[0].body).toBe("Needs to sit in front");
    expect((await bell(s.tokens.admin)).filter((n) => n.kind === "student.feedback")).toHaveLength(1);
    expect((await bell(s.tokens.dev)).filter((n) => n.kind === "student.feedback")).toHaveLength(0);
    expect((await bell(s.tokens.kiran)).filter((n) => n.kind === "student.feedback")).toHaveLength(0);
    expect((await bell(s.tokens.ravi)).filter((n) => n.kind === "student.feedback")).toHaveLength(0);
  });

  it("the class teacher's own note tells the school only", async () => {
    const s = await classroomSchool();
    await write(s.tokens.meena, s.asha.id, "Good week");
    await NotificationService.idle();
    expect((await bell(s.tokens.meena)).filter((n) => n.kind === "student.feedback")).toHaveLength(0);
    expect((await bell(s.tokens.admin)).filter((n) => n.kind === "student.feedback")).toHaveLength(1);
  });
});

describe("the school's list of all feedback (Feedback Inbox)", () => {
  const inbox = (token: string, query = "") => request(app).get(`${API}/all${query}`).set(auth(token));

  it("gives the school every note of every child, newest first, with the child, their class and who wrote it", async () => {
    const s = await classroomSchool();
    await write(s.tokens.dev, s.asha.id, "About Asha");
    await write(s.tokens.meena, s.kabir.id, "About Kabir");
    const res = await inbox(s.tokens.admin);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.items.map((i: { text: string }) => i.text)).toEqual(["About Kabir", "About Asha"]);
    expect(res.body.data.items[1]).toMatchObject({ text: "About Asha", student: { id: s.asha.id, name: "Asha Verma" }, author: { name: "Dev Patel" } });
    expect(res.body.data.items[1].classLabel).toMatch(/Class 5/);
    expect(Number.isNaN(Date.parse(res.body.data.items[1].createdAt))).toBe(false);
    expect(res.body.data.more).toBe(false);
  });

  it("is read a page at a time: `before` carries on after the last note read", async () => {
    const s = await classroomSchool();
    for (const text of ["One", "Two", "Three"]) {
      await write(s.tokens.dev, s.asha.id, text);
      await new Promise((r) => setTimeout(r, 5));
    }
    const first = await inbox(s.tokens.admin, "?limit=2");
    expect(first.body.data.items.map((i: { text: string }) => i.text)).toEqual(["Three", "Two"]);
    expect(first.body.data.more).toBe(true);
    const last = first.body.data.items[1].createdAt as string;
    const second = await inbox(s.tokens.admin, `?limit=2&before=${encodeURIComponent(last)}`);
    expect(second.body.data.items.map((i: { text: string }) => i.text)).toEqual(["One"]);
    expect(second.body.data.more).toBe(false);
  });

  it("never skips notes written in the same millisecond: the cursor is the time and the id of the last note read", async () => {
    const s = await classroomSchool();
    const same = new Date("2026-12-18T10:00:00.000Z");
    const ids: string[] = [];
    for (const text of ["A", "B", "C", "D"]) {
      const made = await StudentFeedback.create({
        tenantId: s.tenantId,
        academicYearId: (await AcademicYearService.activeYearId(s.tenantId))!,
        studentId: s.asha.id,
        classId: s.a.classId,
        sectionId: s.a.sectionId,
        text,
        author: { userId: new Types.ObjectId(), teacherId: new Types.ObjectId(), name: "Dev Patel" },
        createdAt: same,
      });
      ids.push(made._id.toString());
    }
    const first = await inbox(s.tokens.admin, "?limit=2");
    const last = first.body.data.items[1] as { id: string; createdAt: string };
    const second = await inbox(s.tokens.admin, `?limit=2&before=${encodeURIComponent(last.createdAt)}&beforeId=${last.id}`);
    const seen = [...first.body.data.items, ...second.body.data.items].map((i: { text: string }) => i.text).sort();
    expect(seen).toEqual(["A", "B", "C", "D"]);
    expect(second.body.data.more).toBe(false);
    expect((await inbox(s.tokens.admin, `?beforeId=${last.id}`)).status).toBe(400);
  });

  it("is empty before anyone writes", async () => {
    const s = await classroomSchool();
    expect((await inbox(s.tokens.admin)).body.data).toEqual({ items: [], more: false });
  });

  it("is the school's alone: a teacher, even the class teacher, and a parent are refused", async () => {
    const s = await classroomSchool();
    await write(s.tokens.dev, s.asha.id, "About Asha");
    expect((await inbox(s.tokens.meena)).status).toBe(403);
    expect((await inbox(s.tokens.dev)).status).toBe(403);
    expect((await inbox(s.tokens.ravi)).status).toBe(403);
  });

  it("a bad limit or day is refused", async () => {
    const s = await classroomSchool();
    expect((await inbox(s.tokens.admin, "?limit=0")).status).toBe(400);
    expect((await inbox(s.tokens.admin, "?limit=500")).status).toBe(400);
    expect((await inbox(s.tokens.admin, "?before=yesterday")).status).toBe(400);
  });
});
