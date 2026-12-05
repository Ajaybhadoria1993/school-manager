import { describe, expect, it } from "vitest";
import type { MyDayDuty, MyLesson, MyRow } from "../../types";
import { dayNow, dutyIn, held, inWords, periodCount } from "../teacherDay";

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

describe("what is going on in a teacher's day", () => {
  const mine = (period: number, start: string, end: string, extra: Partial<MyLesson> = {}) => row(period, start, end, [lesson({ start, end, ...extra })]);
  const DAY = [mine(1, "08:30", "09:10"), row(null, "09:10", "09:40", [], "lunch"), row(2, "09:40", "10:20"), mine(3, "10:20", "11:00", { exam: "Unit Test" }), mine(4, "11:00", "11:40", { takenBy: "Dev" }), mine(5, "11:40", "12:20")];
  const at = (clock: string) => {
    const [h, m] = clock.split(":").map(Number);
    return dayNow(DAY, h * 60 + m);
  };

  it("before school there is nothing now, and the first period is next", () => {
    expect(at("08:00")).toMatchObject({ now: null, next: DAY[0], inMinutes: 30, over: false });
  });

  it("in a break it names the break, and the next period that is really theirs (not an exam, not taken by another)", () => {
    expect(at("09:13")).toMatchObject({ now: DAY[1], next: DAY[5], inMinutes: 147 });
  });

  it("in a period it names that period", () => {
    expect(at("08:30")).toMatchObject({ now: DAY[0], next: DAY[5] });
  });

  it("after their last period the day is over", () => {
    expect(at("12:20")).toMatchObject({ now: null, next: null, inMinutes: null, over: true });
  });

  it("says how long in words", () => {
    expect(inWords(27)).toBe("in 27 min");
    expect(inWords(60)).toBe("in 1 h");
    expect(inWords(147)).toBe("in 2 h 27 min");
  });
});
