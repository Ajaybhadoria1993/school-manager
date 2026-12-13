import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";

/**
 * Subject targets (2026-12-08, the owner; docs/teaching-progress.md > Targets): the subject teacher writes "how many chapters, by which
 * date, when" for their subject; a line once saved is locked (a change needs a request the admin accepts); the class teacher sees every
 * subject of their class, the school every class.
 */

const API = "/api/v1";
type School = Awaited<ReturnType<typeof classroomSchool>>;

interface Line {
  id?: string;
  chapters: number;
  by: string;
  when: string;
}
interface Row {
  classLabel: string;
  subjectName: string;
  teacherName: string | null;
  mine: boolean;
  targetId: string | null;
  topicsDone: number;
  topicsTotal: number;
  lines: Line[];
}

beforeEach(async () => {
  await seedSuperAdmin();
});

const list = async (token: string) => {
  const res = await request(app).get(`${API}/classroom/targets`).set(auth(token));
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.data.rows as Row[];
};
const english = async (token: string) => (await list(token)).find((r) => r.subjectName === "English")!;
const save = (s: School, token: string, lines: Line[], subjectId = s.english) => request(app).put(`${API}/classroom/targets`).set(auth(token)).send({ ...s.a, subjectId, lines });

const SEPT = { chapters: 4, by: "2026-09-30", when: "month_end" };
const HALF = { chapters: 8, by: "2026-11-30", when: "before_half_yearly_exam" };

describe("subject targets", () => {
  it("the subject teacher writes them; they come back by date, with the topics done", async () => {
    const s = await classroomSchool();
    await request(app)
      .put(`${API}/classroom/syllabus`)
      .set(auth(s.tokens.dev))
      .send({ ...s.a, subjectId: s.english, chapters: [{ name: "Poems", done: true }, { name: "Letters" }] });
    expect((await english(s.tokens.dev))).toMatchObject({ mine: true, targetId: null, lines: [], topicsDone: 1, topicsTotal: 2 });
    const res = await save(s, s.tokens.dev, [HALF, SEPT]);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const row = await english(s.tokens.dev);
    expect(row.targetId).not.toBeNull();
    expect(row.lines.map(({ id: _id, ...l }) => l)).toEqual([SEPT, HALF]);
    // Dev teaches English only: no other subject is his to see.
    expect((await list(s.tokens.dev)).map((r) => r.subjectName)).toEqual(["English"]);
  });

  it("the class teacher sees every subject of the class but writes only her own; the school sees them all", async () => {
    const s = await classroomSchool();
    await save(s, s.tokens.dev, [SEPT]);
    const meena = await list(s.tokens.meena);
    expect(meena.map((r) => [r.subjectName, r.teacherName, r.mine])).toEqual([
      ["English", "Dev Patel", false],
      ["Mathematics", "Meena Singh", true],
    ]);
    expect(meena[0].lines).toHaveLength(1);
    expect((await save(s, s.tokens.meena, [SEPT])).body.code).toBe("NOT_THEIR_SUBJECT");
    expect((await save(s, s.tokens.meena, [SEPT], s.maths)).status).toBe(200);
    expect((await list(s.token)).map((r) => [r.subjectName, r.lines.length, r.mine])).toEqual([
      ["English", 1, false],
      ["Mathematics", 1, false],
    ]);
    // A teacher who teaches nothing sees nothing, and writes nothing.
    expect(await list(s.tokens.kiran)).toEqual([]);
    expect((await save(s, s.tokens.kiran, [SEPT])).status).toBe(403);
  });

  it("is locked once saved: a new line is free, a change needs a request the admin accepts (one save)", async () => {
    const s = await classroomSchool();
    await save(s, s.tokens.dev, [SEPT]);
    const [first] = (await english(s.tokens.dev)).lines;
    expect((await save(s, s.tokens.dev, [first, HALF])).status).toBe(200);
    const saved = (await english(s.tokens.dev)).lines;
    // Moving a date, or taking a line off, is not free.
    const moved = await save(s, s.tokens.dev, [{ ...saved[0], by: "2026-10-15" }, saved[1]]);
    expect(moved.status).toBe(409);
    expect(moved.body.code).toBe("CHANGE_NEEDS_REQUEST");
    expect((await save(s, s.tokens.dev, [saved[0]])).body.code).toBe("CHANGE_NEEDS_REQUEST");

    const row = await english(s.tokens.dev);
    const asked = await request(app).post(`${API}/requests`).set(auth(s.tokens.dev)).send({ kind: "subject_target", targetId: row.targetId, part: "targets", reason: "Poems take longer" });
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    expect(asked.body.data).toMatchObject({ title: "Targets of English", detail: "Class 5 · 2 targets" });
    expect((await request(app).post(`${API}/requests/${asked.body.data.id}/decide`).set(auth(s.token)).send({ approve: true })).status).toBe(200);

    expect((await save(s, s.tokens.dev, [{ ...saved[0], by: "2026-10-15" }, saved[1]])).status).toBe(200);
    const after = (await english(s.tokens.dev)).lines;
    expect(after[0]).toMatchObject({ by: "2026-10-15" });
    // The request was used up; the admin changes them without asking.
    expect((await save(s, s.tokens.dev, [after[1]])).body.code).toBe("CHANGE_NEEDS_REQUEST");
    expect((await save(s, s.token, [after[1]])).status).toBe(200);
  });

  it("refuses a line that is not the subject's, and a wrong line", async () => {
    const s = await classroomSchool();
    expect((await save(s, s.tokens.dev, [{ ...SEPT, id: s.english }])).body.code).toBe("TARGET_NOT_FOUND");
    expect((await save(s, s.tokens.dev, [{ ...SEPT, chapters: 0 }])).status).toBe(400);
    expect((await save(s, s.tokens.dev, [{ ...SEPT, when: "someday" }])).status).toBe(400);
    expect((await save(s, s.tokens.dev, [{ ...SEPT, by: "2026-02-31" }])).status).toBe(400);
  });
});
