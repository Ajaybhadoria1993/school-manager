import { describe, expect, it } from "vitest";
import { GRID } from "../../test/timetableFixtures";
import type { GridCell } from "../../types";
import { oneDayDate, standingChanges, teacherQuestion } from "../teacherChange";
import { buildModel } from "../timetable";

/** "For how long will the new teacher teach?" (2026-12-10): when it is asked, which date "one day" is, and which answers are still sent. */
const model = buildModel(GRID);
const lesson = (subjectId: string, teacherId: string | null = null) => ({ subjectId, teacherId, room: null });
// Mathematics' main teacher is Meena (the fixture); English has none and is Dev's in this period.
const saved: GridCell[] = [
  { day: 2, period: 1, lessons: [lesson("maths")] },
  { day: 2, period: 2, lessons: [lesson("english", "dev")] },
  { day: 2, period: 3, lessons: [lesson("english")] },
];
const ask = (period: number, subjectId: string, teacherId: string | null) => teacherQuestion(model, saved, [], 2, period, subjectId, teacherId);

describe("when the school is asked for how long", () => {
  it("is asked when a saved lesson goes to someone else, with who had it and the main teacher", () => {
    expect(ask(1, "maths", "dev")).toEqual({ day: 2, period: 1, subjectId: "maths", teacherId: "dev", previousTeacherId: "meena", mainTeacherId: "meena" });
    // No main teacher set: the one who had it is the main teacher.
    expect(ask(2, "english", "meena")).toMatchObject({ previousTeacherId: "dev", mainTeacherId: "dev" });
  });

  it("is not asked for the same teacher, no teacher, a lesson with no teacher, or a lesson not saved yet", () => {
    expect(ask(1, "maths", "meena")).toBeNull();
    expect(ask(1, "maths", null)).toBeNull();
    expect(ask(3, "english", "meena")).toBeNull();
    expect(ask(4, "maths", "dev")).toBeNull();
  });

  it("with no main teacher set, is the one with the most periods of the subject", () => {
    const week: GridCell[] = [
      { day: 1, period: 1, lessons: [lesson("english", "meena")] },
      { day: 2, period: 1, lessons: [lesson("english", "dev")] },
      { day: 3, period: 1, lessons: [lesson("english", "dev")] },
    ];
    expect(teacherQuestion(model, week, [], 1, 1, "english", "ravi")).toMatchObject({ previousTeacherId: "meena", mainTeacherId: "dev" });
    // Given to the one who is the main teacher: there is nothing to ask.
    expect(teacherQuestion(model, week, [], 1, 1, "english", "dev")).toBeNull();
  });

  it("counts a main teacher chosen with From now on and not saved yet", () => {
    const always = [{ subjectId: "maths", teacherId: "dev", previousTeacherId: "meena", scope: "always" as const, topics: false }];
    expect(teacherQuestion(model, saved, always, 2, 1, "maths", "dev")).toBeNull();
  });
});

describe("the date of one day only", () => {
  it("is that day of the week on screen, or the next such weekday when it is over", () => {
    expect(oneDayDate(2, "2026-12-10", 1, "2026-12-10")).toBe("2026-12-14");
    expect(oneDayDate(1, "2026-12-10", 1, "2026-12-10")).toBe("2026-12-14");
    expect(oneDayDate(1, "2026-12-10", 4, "2026-12-10")).toBe("2026-12-10");
  });
});

describe("the answers sent with Save", () => {
  it("leaves out one whose teacher is no longer in any period of the subject", () => {
    const change = { subjectId: "maths", teacherId: "dev", previousTeacherId: "meena", scope: "period" as const, topics: false };
    expect(standingChanges([change], saved)).toEqual([]);
    expect(standingChanges([change], [{ day: 2, period: 1, lessons: [lesson("maths", "dev")] }])).toEqual([change]);
  });
});
