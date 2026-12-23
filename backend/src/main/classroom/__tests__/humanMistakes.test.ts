import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../../../app";
import { classroomSchool } from "../../../test/classroom";
import { postStaff } from "../../../test/logins";
import { auth } from "../../../test/timetable";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { schoolDayOnOrBefore } from "../../../test/schoolDay";

/**
 * Slips a person makes (QA 2026-12-11): attendance for days before a child joined, a holiday declared over a taken day, a wrong year in a
 * holiday or a leave, the same thing twice, a mobile given to two staff, and what a teacher may see of the others.
 */
const day = (offset: number) => new Date(Date.parse(`${todayInIndia()}T00:00:00.000Z`) + offset * 86_400_000).toISOString().slice(0, 10);
/** The newest day on or before the day `offset` days from today that the school runs: attendance is refused on a Sunday, so a test that saves a mark must not land on one. */
const schoolDay = (offset: number) => schoolDayOnOrBefore(day(offset));
const call = (method: "get" | "post" | "put" | "patch", token: string, path: string, body?: object) => {
  const r = request(app)[method](`/api/v1${path}`).set(auth(token));
  return body ? r.send(body) : r;
};

let s: Awaited<ReturnType<typeof classroomSchool>>;
beforeEach(async () => {
  s = await classroomSchool();
}, 60_000);

/** The child joined only on this day. */
const joined = async (id: string, on: string) => {
  const res = await call("patch", s.tokens.admin, `/students/${id}`, { admissionDate: on });
  if (res.status !== 200) throw new Error(`Admission date not changed: ${JSON.stringify(res.body)}`);
};
const sheetOf = (date: string) => call("get", s.tokens.meena, `/classroom/attendance?classId=${s.a.classId}&sectionId=${s.a.sectionId}&date=${date}`);
const save = (date: string, marks: { studentId: string; status: string }[]) => call("put", s.tokens.meena, "/classroom/attendance", { ...s.a, date, marks });
const register = async () => (await call("get", s.tokens.admin, `/attendance/students?classId=${s.a.classId}&sectionId=${s.a.sectionId}&from=${day(-10)}&to=${day(0)}`)).body.data;

describe("attendance before a child joined", () => {
  const earlier = schoolDay(-3); // before the day they joined (-1), and a day the school runs
  beforeEach(async () => {
    await joined(s.kabir.id, day(-1));
  });

  it("the sheet of an earlier day does not list the child", async () => {
    const res = await sheetOf(earlier);
    expect(res.status).toBe(200);
    expect(res.body.data.students.map((c: { id: string }) => c.id)).toEqual([s.asha.id]);
    expect(res.body.data.total).toBe(1);
  });

  it("saving that day does not count the child, and a mark sent for them is refused", async () => {
    const bad = await save(earlier, [{ studentId: s.kabir.id, status: "present" }]);
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe("NOT_JOINED");
    expect((await save(earlier, [{ studentId: s.asha.id, status: "present" }])).status).toBe(200);
    const kabir = (await register()).students.find((c: { id: string }) => c.id === s.kabir.id);
    expect(kabir.tally.days).toBe(0);
  });

  it("one cell of the register is refused too", async () => {
    const res = await call("put", s.tokens.meena, "/classroom/attendance/student", { studentId: s.kabir.id, date: earlier, status: "absent" });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("NOT_JOINED");
  });

  it("from the day they joined they are on the sheet", async () => {
    expect((await sheetOf(day(-1))).body.data.total).toBe(2);
  });
});

describe("a holiday declared over a taken day", () => {
  const taken = schoolDay(-2);
  it("is not counted in anyone's tally, and counts again when the holiday is taken off", async () => {
    await save(taken, [{ studentId: s.asha.id, status: "absent" }, { studentId: s.kabir.id, status: "present" }]);
    expect((await register()).summary.absent).toBe(1);
    const holiday = await call("post", s.tokens.admin, "/classroom/calendar", { title: "Rain", kind: "holiday", startDate: taken });
    expect(holiday.status).toBe(201);
    const after = await register();
    expect(after.summary).toMatchObject({ present: 0, absent: 0, percent: null });
    expect(after.students[0].tally.days).toBe(0);
    const month = (await call("get", s.tokens.ravi, `/parent/children/${s.asha.id}/attendance?month=${taken.slice(0, 7)}`)).body.data;
    expect(month.year.days).toBe(0);
    expect(month.days).toEqual([]);
    await request(app).delete(`/api/v1/classroom/calendar/${holiday.body.data.id}`).set(auth(s.tokens.admin));
    expect((await register()).summary.absent).toBe(1);
  });
});

describe("calendar typing slips", () => {
  const add = (over: object) => call("post", s.tokens.admin, "/classroom/calendar", { title: "Annual day", kind: "event", startDate: day(20), ...over });

  it("refuses an entry longer than 90 days (the wrong year in the last day)", async () => {
    const res = await add({ kind: "holiday", startDate: day(5), endDate: day(400) });
    expect(res.status).toBe(400);
    expect(res.body.details[0]).toMatchObject({ path: "endDate" });
    expect((await add({ title: "Summer break", kind: "holiday", startDate: day(30), endDate: day(90) })).status).toBe(201);
  });

  it("refuses a day more than two years away", async () => {
    const res = await add({ startDate: "2099-01-01" });
    expect(res.status).toBe(400);
    expect(res.body.details[0]).toMatchObject({ path: "startDate" });
  });

  it("refuses the same entry twice, whatever the capitals", async () => {
    expect((await add({})).status).toBe(201);
    const again = await add({ title: "  annual DAY " });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("ALREADY_ON_CALENDAR");
  });

  it("a change that stretches an entry past 90 days is refused; renaming it is fine", async () => {
    const made = (await add({})).body.data;
    expect((await call("patch", s.tokens.admin, `/classroom/calendar/${made.id}`, { endDate: day(300) })).status).toBe(400);
    expect((await call("patch", s.tokens.admin, `/classroom/calendar/${made.id}`, { title: "Annual function" })).status).toBe(200);
  });
});

describe("a teacher's leave is for the running year", () => {
  it.each(["2099-01-01", "2027-06-01"])("refuses %s", async (fromDate) => {
    const res = await call("post", s.tokens.meena, "/attendance/leaves/mine", { fromDate, reason: "Wedding" });
    expect(res.status).toBe(400);
    expect(res.body.details[0]).toMatchObject({ path: "fromDate" });
  });
});

describe("two staff with one mobile number", () => {
  const staff = (name: string, mobile: string) => postStaff(s.tokens.admin, { name, role: "receptionist", mobile });

  it("is refused when adding, and when changing", async () => {
    expect((await staff("Rita Sen", "9812345670")).status).toBe(201);
    const second = await staff("Gita Sen", "+91 98123 45670");
    expect(second.status).toBe(409);
    expect(second.body.code).toBe("STAFF_MOBILE_EXISTS");
    const other = (await staff("Gita Sen", "9812345671")).body.data;
    const changed = await call("patch", s.tokens.admin, `/staff/members/${other.id}`, { mobile: "9812345670" });
    expect(changed.status).toBe(409);
    expect((await call("patch", s.tokens.admin, `/staff/members/${other.id}`, { mobile: "9812345671", designation: "Front desk" })).status).toBe(200);
  });
});

describe("what a teacher sees of the other teachers", () => {
  const list = async (token: string, query = "") => (await call("get", token, `/staff/teachers${query}`)).body.data.items as { id: string; name: string; mobile: string | null; email: string | null }[];

  it("names, but no mobile or email except their own", async () => {
    for (const t of await list(s.tokens.kiran)) {
      if (t.id === s.kiran) expect(t.mobile).not.toBeNull();
      else expect(t).toMatchObject({ mobile: null, email: null });
    }
  });

  it("cannot find a colleague by their number", async () => {
    const mobile = (await list(s.tokens.admin)).find((t) => t.id === s.meena)!.mobile!;
    expect(await list(s.tokens.kiran, `?search=${mobile}`)).toEqual([]);
  });

  it("the school still sees them", async () => {
    expect((await list(s.tokens.admin)).every((t) => t.mobile && t.email)).toBe(true);
  });
});

describe("class work for a day outside the school year (QA 2026-12-12)", () => {
  const write = (date: string) => call("put", s.tokens.meena, "/classroom/diary", { ...s.a, subjectId: s.maths, date, taught: "Fractions", homework: "" });

  it("is refused for a year long gone or one before the running year began, and nothing is saved", async () => {
    // (A day still to come is refused on its own, before the year is looked at.)
    for (const date of ["2020-01-06", "2026-03-30"]) {
      const res = await write(date);
      expect(res.status, date).toBe(400);
      expect(res.body.details[0], date).toMatchObject({ path: "date", message: expect.stringContaining("school year") });
    }
  });

  it("is taken for a day of the running year, the first day included", async () => {
    expect((await write(todayInIndia())).status).toBe(200);
  });
});

describe("class work by a teacher who was absent that day (QA 2026-12-12)", () => {
  const write = (date: string) => call("put", s.tokens.meena, "/classroom/diary", { ...s.a, subjectId: s.maths, date, taught: "Fractions", homework: "" });
  // Days the school runs (a Sunday takes no attendance): the newest one up to today, and the one before it.
  const latest = schoolDayOnOrBefore(todayInIndia());
  const before = schoolDayOnOrBefore(new Date(Date.parse(`${latest}T00:00:00.000Z`) - 86_400_000).toISOString().slice(0, 10));
  const mark = (status: string, date = latest) => call("put", s.tokens.admin, `/attendance/teachers/${s.meena}/day`, { date, status });

  it("is refused with a plain message for the day they were absent, and nothing is saved", async () => {
    expect((await mark("absent")).status).toBe(200);
    const res = await write(latest);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("TEACHER_AWAY");
    expect(res.body.message).toContain("absent");
  });

  it("says leave when they were on leave that day", async () => {
    expect((await mark("leave")).status).toBe(200);
    const res = await write(latest);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("TEACHER_AWAY");
    expect(res.body.message).toContain("leave");
  });

  it("is taken for another day, and for the day once they are marked present", async () => {
    expect((await mark("absent", before)).status).toBe(200);
    expect((await write(latest)).status).toBe(200);
    expect((await write(before)).status).toBe(400);
  });
});
