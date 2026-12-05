import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRefreshQueue } from "../refreshQueue";
import { staleForAreas } from "../liveData";

/** What a "something changed" signal makes stale, and how gently the screen reads again (docs/notifications.md > Live screens). */

const sent: { type: string; payload: unknown }[] = [];
const dispatch = (action: { type: string; payload: unknown }) => {
  sent.push(action);
};
const types = () => sent.map((a) => a.type.split("/")[0]);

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
  it("a student change reaches the screens that count or list students", () => {
    const slices = staleForAreas(["students"]).map(([slice]) => slice);
    expect(slices).toEqual(expect.arrayContaining(["studentsApi", "academicsApi", "classroomApi", "attendanceApi", "feesApi", "dashboardApi"]));
  });

  it("every module the API saves through is known", () => {
    const areas = ["academics", "students", "student-pickup", "subjects", "staff", "timetable", "documents", "parent", "classroom", "exams", "attendance", "transport", "fees", "permissions", "profile", "letters", "tenants", "onboarding"];
    for (const area of areas) expect(staleForAreas([area]), area).not.toHaveLength(0);
  });

  it("an unknown module changes nothing", () => {
    expect(staleForAreas(["something-else"])).toEqual([]);
  });
});

describe("the queue of reads", () => {
  it("several signals together are one read per screen", () => {
    const queue = createRefreshQueue(dispatch);
    queue.add(staleForAreas(["fees"]));
    queue.add(staleForAreas(["fees"]));
    expect(sent).toHaveLength(0);
    vi.advanceTimersByTime(300);
    expect(types()).toEqual(["feesApi", "dashboardApi"]);
    queue.stop();
  });

  it("a busy school does not make a screen read more than once in 5 seconds", () => {
    const queue = createRefreshQueue(dispatch);
    queue.add(staleForAreas(["letters"]));
    vi.advanceTimersByTime(300);
    queue.add(staleForAreas(["letters"]));
    vi.advanceTimersByTime(4000);
    expect(sent).toHaveLength(1);
    vi.advanceTimersByTime(1000);
    expect(sent).toHaveLength(2);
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
    expect(sent).toHaveLength(1);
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
