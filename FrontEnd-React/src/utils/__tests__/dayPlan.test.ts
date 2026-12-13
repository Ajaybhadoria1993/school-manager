import { describe, expect, it } from "vitest";
import { GRID } from "../../test/timetableFixtures";
import { allToMother, dayPlanOf, setDayPlan } from "../dayPlan";
import { buildModel } from "../timetable";

const model = buildModel(GRID);

describe("a Mother teacher week, a day at a time", () => {
  it("reads a day of one subject, of two, and an empty one", () => {
    const one = setDayPlan(model, [], 1, "english", "", "meena");
    expect(dayPlanOf(model, one, 1)).toEqual({ day: 1, first: "english", second: "", mixed: false });
    const two = setDayPlan(model, one, 1, "english", "maths", "meena");
    expect(dayPlanOf(model, two, 1)).toEqual({ day: 1, first: "english", second: "maths", mixed: false });
    expect(dayPlanOf(model, two, 2)).toEqual({ day: 2, first: "", second: "", mixed: false });
  });

  it("calls a day made period by period mixed, and picking replaces it", () => {
    const byPeriod = [
      { day: 1, period: 1, lessons: [{ subjectId: "english", teacherId: null, room: null }] },
      { day: 1, period: 2, lessons: [{ subjectId: "maths", teacherId: null, room: null }] },
    ];
    expect(dayPlanOf(model, byPeriod, 1).mixed).toBe(true);
    expect(dayPlanOf(model, setDayPlan(model, byPeriod, 1, "maths", "", "meena"), 1)).toEqual({ day: 1, first: "maths", second: "", mixed: false });
  });

  it("leaves the other days, and empties a day given no subject", () => {
    const both = setDayPlan(model, setDayPlan(model, [], 1, "english", "", "meena"), 2, "maths", "", "meena");
    const cleared = setDayPlan(model, both, 1, "", "", "meena");
    expect([...new Set(cleared.map((c) => c.day))]).toEqual([2]);
  });

  it("gives every lesson to the mother teacher", () => {
    const cells = [{ day: 1, period: 1, lessons: [{ subjectId: "english", teacherId: "dev", room: "Hall" }] }];
    expect(allToMother(cells, "meena")[0].lessons[0]).toEqual({ subjectId: "english", teacherId: "meena", room: "Hall" });
  });
});
