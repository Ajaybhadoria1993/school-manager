import { describe, expect, it } from "vitest";
import type { MyDayDuty, MyLesson, MyRow } from "../../types";
import { dutyIn, held, periodCount } from "../teacherDay";

const lesson = (extra: Partial<MyLesson> = {}): MyLesson => ({ classId: "c5", sectionId: null, label: "Class 5", subjectName: "English", start: "08:30", end: "09:10", ...extra });
const row = (period: number | null, start: string, end: string, lessons: MyLesson[] = [], kind: MyRow["kind"] = "period"): MyRow => ({ kind, label: kind === "period" ? `Period ${period}` : "Lunch", start, end, period, lessons });
const duty: MyDayDuty = { examId: "e1", examName: "Half-Yearly Exam", room: "Room 101", startTime: "09:10", endTime: "10:30", reportTime: "08:40", with: [] };

const ROWS = [row(1, "08:30", "09:10", [lesson({ exam: "Half-Yearly Exam" })]), row(2, "09:10", "09:50"), row(null, "09:50", "10:20", [], "lunch"), row(3, "10:20", "11:00"), row(4, "11:00", "11:40", [lesson()])];

describe("a teacher's day with exams", () => {
  it("does not count the period of a class writing an exam as held", () => {
    expect(held(ROWS[0].lessons)).toEqual([]);
    expect(periodCount(ROWS)).toEqual({ busy: 1, free: 3 });
  });

  it("finds the duty that falls in a period's time; one that only touches it does not count", () => {
    expect(dutyIn(ROWS[1], [duty])).toBe(duty);
    expect(dutyIn(ROWS[3], [duty])).toBe(duty);
    expect(dutyIn(ROWS[0], [duty])).toBeUndefined();
    expect(dutyIn(ROWS[4], [duty])).toBeUndefined();
    expect(dutyIn(ROWS[1], undefined)).toBeUndefined();
  });

  it("does not call a teacher free in a period they are on exam duty", () => {
    expect(periodCount(ROWS, [duty])).toEqual({ busy: 1, free: 1 });
  });
});
