import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { addTiming, auth, saveAllotments } from "../../../test/timetable";
import { clock, instantAt } from "../../../utils/clock";

/**
 * A teacher the published timetable names is that subject's teacher (2026-12-09, the owner: "My subjects mein wo subject dikhe jo mere hon"):
 * a school fills the timetable with teachers and never sets the subject's usual teacher (the Allotment), so the class's subjects had no
 * teacher to write the class work, homework, targets and tests. A lesson that names a teacher now makes the subject theirs in that class, as the
 * usual teacher is; a draft timetable gives nothing. Kiran Rao is nobody's class teacher and has no subject given to her in the class's list.
 * 10 November 2026 is a Tuesday, 11 a Wednesday.
 */
const API = "/api/v1";
const TUE = "2026-11-10";
const WED = "2026-11-11";

type School = Awaited<ReturnType<typeof classroomSchool>>;
interface Item {
  subjectName: string;
  due: boolean;
  canWrite: boolean;
}

beforeEach(async () => {
  await seedSuperAdmin();
});

/** Class 5 - A with no usual teacher for any subject; Tuesday period 1 is Maths with Meena, period 2 English with Kiran. */
async function schoolWithLessonTeachers(publish: boolean): Promise<School> {
  const s = await classroomSchool();
  await addTiming(s.token);
  const none = await saveAllotments(s.token, s.a, [
    { subjectId: s.maths, periodsPerWeek: 6, teacherId: null },
    { subjectId: s.english, periodsPerWeek: 5, teacherId: null },
  ]);
  expect(none.status, JSON.stringify(none.body)).toBe(200);
  const cells = [
    { day: 2, period: 1, lessons: [{ subjectId: s.maths, teacherId: s.meena }] },
    { day: 2, period: 2, lessons: [{ subjectId: s.english, teacherId: s.kiran }] },
  ];
  const saved = await request(app).put(`${API}/timetable/grid`).set(auth(s.token)).send({ ...s.a, cells });
  expect(saved.status, JSON.stringify(saved.body)).toBe(200);
  if (publish) expect((await request(app).post(`${API}/timetable/grid/publish`).set(auth(s.token)).send(s.a)).status).toBe(200);
  return s;
}

const mine = async (token: string, date: string) => {
  const res = await request(app).get(`${API}/classroom/day-diary`).query({ view: "mine", date }).set(auth(token));
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return (res.body.data.items as Item[]).map((i) => `${i.subjectName}${i.due ? "" : " (not today)"}${i.canWrite ? "" : " (read only)"}`);
};
const write = async (s: School, token: string, subjectId: string) => {
  const then = vi.spyOn(clock, "now").mockReturnValue(instantAt(TUE, 15 * 60));
  try {
    return await request(app).put(`${API}/classroom/diary`).set(auth(token)).send({ ...s.a, subjectId, date: TUE, taught: "Poems" });
  } finally {
    then.mockRestore();
  }
};

describe("a subject named by the published timetable is that teacher's", () => {
  it("is in My subjects on the days the teacher has no lesson, as well as on the days they have", async () => {
    const s = await schoolWithLessonTeachers(true);
    expect(await mine(s.tokens.kiran, TUE)).toEqual(["English"]);
    expect(await mine(s.tokens.kiran, WED)).toEqual(["English (not today)"]);
  });

  it("is not there for a teacher the timetable does not name; a class teacher has their own subject here and the class's other subjects under My class", async () => {
    const s = await schoolWithLessonTeachers(true);
    expect(await mine(s.tokens.dev, TUE)).toEqual([]);
    expect(await mine(s.tokens.meena, WED)).toEqual(["Mathematics (not today)"]);
    const theClass = await request(app).get(`${API}/classroom/day-diary`).query({ view: "class", date: WED }).set(auth(s.tokens.meena));
    expect((theClass.body.data.items as Item[]).map((i) => i.subjectName).sort()).toEqual(["English", "Mathematics"]);
  });

  it("lets the teacher write that subject's class work, and not another subject's", async () => {
    const s = await schoolWithLessonTeachers(true);
    expect((await write(s, s.tokens.kiran, s.english)).status).toBe(200);
    const other = await write(s, s.tokens.kiran, s.maths);
    expect(other.status).toBe(403);
    expect(other.body.code).toBe("NOT_THEIR_SUBJECT");
  });

  it("lets the teacher write that subject's targets, and not another subject's", async () => {
    const s = await schoolWithLessonTeachers(true);
    const line = { chapters: 4, by: "2026-11-30", when: "month_end" };
    expect((await request(app).put(`${API}/classroom/targets`).set(auth(s.tokens.kiran)).send({ ...s.a, subjectId: s.english, lines: [line] })).status).toBe(200);
    expect((await request(app).put(`${API}/classroom/targets`).set(auth(s.tokens.kiran)).send({ ...s.a, subjectId: s.maths, lines: [line] })).status).toBe(403);
  });

  it("gives nothing while the timetable is a draft", async () => {
    const s = await schoolWithLessonTeachers(false);
    expect(await mine(s.tokens.kiran, TUE)).toEqual([]);
    expect((await write(s, s.tokens.kiran, s.english)).status).toBe(403);
  });
});
