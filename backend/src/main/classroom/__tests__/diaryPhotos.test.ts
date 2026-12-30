import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";
import { graceOver } from "../../../test/grace";
import { todayInIndia } from "../../students/schemas/students.schemas";

/**
 * Photos of the class work and the homework (2026-12-04): a teacher attaches pictures (or a PDF) to either half of a day's diary, with or
 * without words. They are saved with the diary, seen by whoever may see that diary (and the child's parents), and taken off again.
 */

const today = todayInIndia();
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("a page of the notebook")]);
const pdf = Buffer.from("%PDF-1.4 a worksheet");

type Unit = { classId: string; sectionId: string | null };
type SavedFile = { id: string; part: string; name: string; contentType: string; size: number };
type Day = { subjects: { subjectName: string; entry: { taught: string; homework: string; files: SavedFile[] } | null }[] };

const save = (token: string, unit: Unit, body: object, files: { field: "taughtFiles" | "homeworkFiles"; bytes: Buffer; name: string }[] = []) => {
  const call = request(app)
    .put("/api/v1/classroom/diary")
    .set(auth(token))
    .field("data", JSON.stringify({ ...unit, date: today, ...body }));
  for (const f of files) call.attach(f.field, f.bytes, f.name);
  return call;
};
const entryOf = (day: Day, subject: string) => day.subjects.find((s) => s.subjectName === subject)!.entry!;
const open = (token: string, id: string) => request(app).get(`/api/v1/classroom/diary/files/${id}`).set(auth(token));

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("photos of the diary", () => {
  it("a photo alone is enough: it is saved with the day, listed under its half, and opens as it was sent", async () => {
    const s = await classroomSchool();
    const saved = await save(s.tokens.meena, s.a, { subjectId: s.maths }, [
      { field: "homeworkFiles", bytes: jpeg, name: "homework.jpg" },
      { field: "taughtFiles", bytes: pdf, name: "worksheet.pdf" },
    ]);
    expect(saved.status).toBe(200);
    const files = entryOf(saved.body.data, "Mathematics").files;
    expect(files.map((f) => [f.part, f.name, f.contentType, f.size])).toEqual([
      ["taught", "worksheet.pdf", "application/pdf", pdf.length],
      ["homework", "homework.jpg", "image/jpeg", jpeg.length],
    ]);
    const got = await open(s.token, files[1].id).buffer(true);
    expect(got.status).toBe(200);
    expect(got.headers["content-type"]).toContain("image/jpeg");
    expect(Buffer.from(got.body)).toEqual(jpeg);

    // The CW & Homework page reads the same list.
    const day = await request(app).get(`/api/v1/classroom/day-diary?view=mine&date=${today}`).set(auth(s.tokens.meena));
    const mine = day.body.data.items.find((i: { subjectName: string }) => i.subjectName === "Mathematics");
    expect(mine.entry.files.map((f: SavedFile) => f.name)).toEqual(["worksheet.pdf", "homework.jpg"]);
  });

  it("saving again keeps the photos, one named is taken off, and the day cannot be left with nothing", async () => {
    const s = await classroomSchool();
    const first = await save(s.tokens.meena, s.a, { subjectId: s.maths, homework: "Page 42" }, [{ field: "homeworkFiles", bytes: jpeg, name: "one.jpg" }]);
    const [photo] = entryOf(first.body.data, "Mathematics").files;

    // The old way (words only, no files) leaves the photos where they are.
    const words = await request(app).put("/api/v1/classroom/diary").set(auth(s.tokens.meena)).send({ ...s.a, date: today, subjectId: s.maths, taught: "Fractions", homework: "" });
    expect(entryOf(words.body.data, "Mathematics").files).toHaveLength(1);

    const nothing = await save(s.tokens.meena, s.a, { subjectId: s.maths, removeFileIds: [photo.id] });
    expect(nothing.status).toBe(400);
    expect((await open(s.token, photo.id)).status).toBe(200);

    // 15 minutes on, a photo is locked for the teacher (docs/requests.md): the school admin takes it off.
    await graceOver();
    expect((await save(s.tokens.meena, s.a, { subjectId: s.maths, taught: "Fractions", removeFileIds: [photo.id] })).body.code).toBe("CHANGE_NEEDS_REQUEST");
    const removed = await save(s.token, s.a, { subjectId: s.maths, taught: "Fractions", removeFileIds: [photo.id] });
    expect(removed.status).toBe(200);
    expect(entryOf(removed.body.data, "Mathematics").files).toEqual([]);
    expect((await open(s.token, photo.id)).status).toBe(404);
  });

  it("takes only pictures and PDFs, up to 3 in each half, and writes nothing when one is refused", async () => {
    const s = await classroomSchool();
    const text = await save(s.tokens.meena, s.a, { subjectId: s.maths, taught: "x" }, [{ field: "taughtFiles", bytes: Buffer.from("just words"), name: "a.jpg" }]);
    expect(text.status).toBe(400);
    expect(text.body.code).toBe("DIARY_FILE_TYPE");

    const big = await save(s.tokens.meena, s.a, { subjectId: s.maths }, [{ field: "taughtFiles", bytes: Buffer.concat([jpeg, Buffer.alloc(2 * 1024 * 1024)]), name: "big.jpg" }]);
    expect(big.status).toBe(400);
    expect(big.body.code).toBe("DIARY_FILE_TOO_BIG");

    const two = [1, 2].map((n) => ({ field: "homeworkFiles" as const, bytes: jpeg, name: `${n}.jpg` }));
    expect((await save(s.tokens.meena, s.a, { subjectId: s.maths }, two)).status).toBe(200);
    const over = await save(s.tokens.meena, s.a, { subjectId: s.maths, homework: "Changed" }, two);
    expect(over.status).toBe(400);
    expect(over.body.code).toBe("DIARY_FILE_LIMIT");
    const day = await request(app).get(`/api/v1/classroom/diary?classId=${s.a.classId}&sectionId=${s.a.sectionId}&date=${today}`).set(auth(s.token));
    expect(entryOf(day.body.data, "Mathematics")).toMatchObject({ homework: "", files: [{ name: "1.jpg" }, { name: "2.jpg" }] });
  });

  it("only who writes the subject attaches or removes; a teacher of no subject there cannot open them", async () => {
    const s = await classroomSchool();
    const notHis = await save(s.tokens.dev, s.a, { subjectId: s.maths }, [{ field: "taughtFiles", bytes: jpeg, name: "a.jpg" }]);
    expect(notHis.status).toBe(403);
    const mine = await save(s.tokens.meena, s.a, { subjectId: s.maths }, [{ field: "taughtFiles", bytes: jpeg, name: "a.jpg" }]);
    const [photo] = entryOf(mine.body.data, "Mathematics").files;
    // Another subject's save cannot take Mathematics' photo off.
    await save(s.tokens.dev, s.a, { subjectId: s.english, taught: "Poem", removeFileIds: [photo.id] });
    expect((await open(s.tokens.dev, photo.id)).status).toBe(200);
    expect((await open(s.tokens.kiran, photo.id)).status).toBe(403);
  });

  it("the child's parent sees and opens them; another family does not", async () => {
    const s = await classroomSchool();
    await save(s.tokens.meena, s.a, { subjectId: s.maths }, [{ field: "homeworkFiles", bytes: jpeg, name: "homework.jpg" }]);
    const diary = await request(app).get(`/api/v1/parent/children/${s.asha.id}/diary?date=${today}`).set(auth(s.tokens.ravi));
    const [file] = diary.body.data.entries[0].files as SavedFile[];
    expect(file).toMatchObject({ part: "homework", name: "homework.jpg" });
    const got = await request(app).get(`/api/v1/parent/children/${s.asha.id}/diary/files/${file.id}`).set(auth(s.tokens.ravi));
    expect(got.status).toBe(200);
    // Anil's child is in Class 1: the photo of Class 5 is not theirs.
    const other = await request(app).get(`/api/v1/parent/children/${s.mira.id}/diary/files/${file.id}`).set(auth(s.tokens.anil));
    expect(other.status).toBe(404);
  });
});
