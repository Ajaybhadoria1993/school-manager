import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { clock } from "../../../utils/clock";
import { classroomSchool } from "../../../test/classroom";
import { addTiming, auth } from "../../../test/timetable";

/**
 * The school's working days of the days asked (2026-12-18, the owner): the attendance pages and the dashboard say how many days of the
 * range school runs. A day is a working day when a timing of the school has its weekday and it is not a holiday (a special day without
 * classes is a holiday too). The school of these tests runs Monday to Friday; 2 Nov 2026 is a Monday.
 */

const MON = "2026-11-02";
const WED = "2026-11-04";
const FRI = "2026-11-06";
const SUN = "2026-11-08";
const NEXT_MON = "2026-11-09";
const at = (day: string, hhmm: string) => vi.spyOn(clock, "now").mockReturnValue(new Date(`${day}T${hhmm}:00+05:30`));

async function setUp() {
  const s = await classroomSchool();
  await addTiming(s.token);
  at(FRI, "10:00");
  const holiday = (title: string, startDate: string, endDate?: string) =>
    request(app).post("/api/v1/classroom/calendar").set(auth(s.token)).send({ title, kind: "holiday", startDate, ...(endDate ? { endDate } : {}) });
  const students = (from: string, to: string) =>
    request(app).get(`/api/v1/attendance/students?classId=${s.a.classId}&sectionId=${s.a.sectionId ?? "none"}&from=${from}&to=${to}`).set(auth(s.token));
  const teachers = (from: string, to: string) => request(app).get(`/api/v1/attendance/teachers?from=${from}&to=${to}`).set(auth(s.token));
  const staff = (from: string, to: string) => request(app).get(`/api/v1/attendance/staff?from=${from}&to=${to}`).set(auth(s.token));
  const dashboard = (from: string, to: string) => request(app).get(`/api/v1/dashboard/school?from=${from}&to=${to}`).set(auth(s.token));
  return { s, holiday, students, teachers, staff, dashboard };
}

beforeEach(async () => {
  await seedSuperAdmin();
});
afterEach(() => vi.restoreAllMocks());

describe("the working days of the days asked", () => {
  it("a school week of Monday to Friday has 5: the Sunday (and the Saturday it does not run) are not counted, on every page", async () => {
    const { students, teachers, staff, dashboard } = await setUp();
    const sheets = [await students(MON, SUN), await teachers(MON, SUN), await staff(MON, SUN)];
    for (const res of sheets) {
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data.workingDays).toBe(5);
    }
    expect((await dashboard(MON, SUN)).body.data.period.workingDays).toBe(5);
  });

  it("a holiday is taken off, a holiday of several days too", async () => {
    const { holiday, students, teachers, staff, dashboard } = await setUp();
    await holiday("Diwali", WED);
    expect((await students(MON, SUN)).body.data.workingDays).toBe(4);
    expect((await teachers(MON, SUN)).body.data.workingDays).toBe(4);
    expect((await staff(MON, SUN)).body.data.workingDays).toBe(4);
    expect((await dashboard(MON, SUN)).body.data.period.workingDays).toBe(4);
    await holiday("Winter break", NEXT_MON, "2026-11-10");
    expect((await dashboard(MON, "2026-11-13")).body.data.period.workingDays).toBe(4 + 3);
  });

  it("is about the whole range asked, the days still to come included (a month's working days are known before it ends)", async () => {
    const { dashboard, students } = await setUp();
    // "Today" is Friday 6 Nov: the whole week still has 5 working days.
    expect((await dashboard(MON, SUN)).body.data.period.workingDays).toBe(5);
    expect((await students(MON, SUN)).body.data.workingDays).toBe(5);
    // A whole November: 21 weekdays (2-6, 9-13, 16-20, 23-27, 30).
    expect((await dashboard("2026-11-01", "2026-11-30")).body.data.period.workingDays).toBe(21);
  });

  it("is one for a single working day and none for a Sunday", async () => {
    const { dashboard } = await setUp();
    expect((await dashboard(WED, WED)).body.data.period.workingDays).toBe(1);
    expect((await dashboard(SUN, SUN)).body.data.period.workingDays).toBe(0);
  });

  it("a whole school year (April to March) has its own count, a holiday in it taken off", async () => {
    const { dashboard, holiday } = await setUp();
    // 261 weekdays from 1 Apr 2026 to 31 Mar 2027.
    expect((await dashboard("2026-04-01", "2027-03-31")).body.data.period.workingDays).toBe(261);
    expect((await holiday("Diwali", "2026-11-09")).status).toBe(201);
    expect((await dashboard("2026-04-01", "2027-03-31")).body.data.period.workingDays).toBe(260);
  });
});
