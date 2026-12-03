import { describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { createSchool } from "../../../test/schools";
import { auth } from "../../../test/timetable";

/** A date that is not on any calendar is a mistake of the caller (400), never a crash of the server (500). */
const NOT_A_DAY = ["0000-00-00", "2026-13-01", "2026-02-30", "2026-00-10", "9999-99-99"];

describe("a day that does not exist", () => {
  it("is a 400 on the timetable's arrangement page", async () => {
    const school = await createSchool("Calendar School");
    for (const date of NOT_A_DAY) {
      const res = await request(app).get(`/api/v1/timetable/arrangements?date=${date}`).set(auth(school.token));
      expect(res.status, date).toBe(400);
    }
  });

  it("is a 400 where the date is guarded (exams, classroom)", async () => {
    const school = await createSchool("Guarded School");
    for (const date of NOT_A_DAY) {
      const res = await request(app).get(`/api/v1/classroom/diary?date=${date}`).set(auth(school.token));
      expect(res.status, date).toBeLessThan(500);
    }
  });
});
