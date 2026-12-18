import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRefreshQueue } from "../refreshQueue";
import { staleForAreas } from "../liveData";

/** What a "something changed" signal makes stale, and how gently the screen reads again (docs/notifications.md > Live screens). */

const sent: { type: string; payload: unknown }[] = [];
const dispatch = (action: { type: string; payload: unknown }) => {
  sent.push(action);
};
const types = () => sent.map((a) => a.type.split("/")[0]);
/** The reads of the Letters screen alone. */
const letters = () => sent.filter((a) => a.type.startsWith("lettersApi/"));

function visibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
  vi.useFakeTimers();
  sent.length = 0;
  visibility("visible");
});
afterEach(() => vi.useRealTimers());

describe("what a changed module makes stale", () => {
  it("a teacher's feedback (saved in the classroom) makes the Feedback Inbox and the student's Feedback card stale", () => {
    const tags = staleForAreas(["classroom"]).filter(([slice]) => slice === "classroomApi").flatMap(([, list]) => list);
    expect(tags).toContain("Feedback");
  });

  it("a student change reaches the screens that count or list students", () => {
    const slices = staleForAreas(["students"]).map(([slice]) => slice);
    expect(slices).toEqual(expect.arrayContaining(["studentsApi", "academicsApi", "classroomApi", "attendanceApi", "feesApi", "dashboardApi"]));
  });

  it("every module the API saves through is known", () => {
    const areas = ["academics", "students", "student-pickup", "subjects", "staff", "timetable", "documents", "parent", "classroom", "exams", "attendance", "transport", "fees", "permissions", "profile", "letters", "tenants", "onboarding"];
    for (const area of areas) expect(staleForAreas([area]), area).not.toHaveLength(0);
  });

  it("a fee, an expense, a salary or an inquiry saved anywhere reads the dashboard's money again; an attendance does not", () => {
    const dashboardTags = (area: string) => staleForAreas([area]).filter(([slice]) => slice === "dashboardApi").flatMap(([, tags]) => tags);
    for (const area of ["fees", "expenses", "payroll", "inquiries", "students"]) expect(dashboardTags(area), area).toContain("Office");
    // An expense changes only the money; a salary slip or an inquiry also changes a line of "Needs your attention".
    expect(dashboardTags("expenses")).not.toContain("Dashboard");
    for (const area of ["payroll", "inquiries"]) expect(dashboardTags(area), area).toContain("Dashboard");
    expect(dashboardTags("attendance")).not.toContain("Office");
    // Their own pages are live too.
    expect(staleForAreas(["expenses"]).map(([slice]) => slice)).toEqual(expect.arrayContaining(["expensesApi", "accountsApi"]));
    expect(staleForAreas(["payroll"]).map(([slice]) => slice)).toEqual(expect.arrayContaining(["payrollApi", "accountsApi"]));
    expect(staleForAreas(["inquiries"]).map(([slice]) => slice)).toContain("inquiriesApi");
  });

  it("an unknown module changes nothing", () => {
    expect(staleForAreas(["something-else"])).toEqual([]);
    // Any save of a known module is a new line of the History panel; read only while it is open.
    expect(staleForAreas(["letters"]).map(([slice]) => slice)).toContain("historyApi");
  });
});

describe("the queue of reads", () => {
  it("several signals together are one read per screen", () => {
    const queue = createRefreshQueue(dispatch);
    queue.add(staleForAreas(["fees"]));
    queue.add(staleForAreas(["fees"]));
    expect(sent).toHaveLength(0);
    vi.advanceTimersByTime(300);
    // A fee taken changes the day book too (2026-12-07); the dashboard's two tags (figures and money) are one read of each.
    // And every save is a new line of the History panel (2026-12-08).
    expect(types()).toEqual(["feesApi", "dashboardApi", "accountsApi", "historyApi"]);
    queue.stop();
  });

  it("a busy school does not make a screen read more than once in 5 seconds", () => {
    const queue = createRefreshQueue(dispatch);
    queue.add(staleForAreas(["letters"]));
    vi.advanceTimersByTime(300);
    queue.add(staleForAreas(["letters"]));
    vi.advanceTimersByTime(4000);
    expect(letters()).toHaveLength(1);
    vi.advanceTimersByTime(1000);
    expect(letters()).toHaveLength(2);
    queue.stop();
  });

  it("a tab nobody is looking at waits, and reads when it is looked at", () => {
    const queue = createRefreshQueue(dispatch);
    visibility("hidden");
    queue.add(staleForAreas(["letters"]));
    vi.advanceTimersByTime(60_000);
    expect(sent).toHaveLength(0);
    visibility("visible");
    vi.advanceTimersByTime(300);
    expect(letters()).toHaveLength(1);
    queue.stop();
  });

  it("after it is closed nothing is read", () => {
    const queue = createRefreshQueue(dispatch);
    queue.add(staleForAreas(["letters"]));
    queue.stop();
    vi.advanceTimersByTime(60_000);
    expect(sent).toHaveLength(0);
  });
});
