import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { AwayClass, MyClassTimetable } from "../../../types";
import ClassTimetablePage from "../ClassTimetablePage";

/** Time table, Class time table tab (2026-12-03): what the class studies, when, with whom, and who is taking each period today. */

// Tuesday 10 November 2026, 09:20 in India: the second period.
const NOW = new Date("2026-11-10T09:20:00+05:30");
const slots = [
  { kind: "period" as const, label: "Period 1", start: "08:30", end: "09:10", period: 1 },
  { kind: "period" as const, label: "Period 2", start: "09:10", end: "09:50", period: 2 },
  { kind: "lunch" as const, label: "Lunch", start: "09:50", end: "10:20", period: null },
  { kind: "period" as const, label: "Period 3", start: "10:20", end: "11:00", period: 3 },
];
const lesson = (day: number, period: number, subjectId: string) => ({ day, period, lessons: [{ subjectId, teacherId: null, room: null }] });

const FIVE: MyClassTimetable = {
  classId: "c5",
  sectionId: "a",
  label: "Class 5 - A",
  post: "class_teacher",
  classTeacher: { id: "t1", name: "Meena Singh" },
  helper: null,
  motherWay: false,
  week: {
    days: [
      { day: 1, name: "Monday", slots },
      { day: 2, name: "Tuesday", slots },
    ],
    cells: [lesson(1, 1, "eng"), lesson(2, 1, "mat"), lesson(2, 2, "eng"), lesson(2, 3, "mat")],
    allotments: [
      { subjectId: "mat", subjectName: "Mathematics", teacherId: "t1" },
      { subjectId: "eng", subjectName: "English", teacherId: "t2" },
    ],
    teachers: [
      { id: "t1", name: "Meena Singh" },
      { id: "t2", name: "Dev Patel" },
    ],
  },
  subjects: [
    { subjectId: "mat", name: "Mathematics", teacherName: "Meena Singh", periods: 2, days: [2] },
    { subjectId: "eng", name: "English", teacherName: "Dev Patel", periods: 2, days: [1, 2] },
    { subjectId: "art", name: "Art", teacherName: null, periods: 0, days: [] },
  ],
  today: {
    date: "2026-11-10",
    day: 2,
    off: null,
    special: null,
    slots,
    lessons: [
      { period: 1, subjectId: "mat", subjectName: "Mathematics", teacherName: "Meena Singh" },
      { period: 2, subjectId: "eng", subjectName: "English", teacherName: "Dev Patel", substitute: { name: "Kiran Rao", until: null } },
    ],
  },
  examDays: [],
};

// Dev Patel is absent today (Kiran takes the period) and has leave asked ahead.
const AWAY: AwayClass[] = [
  {
    classId: "c5",
    sectionId: "a",
    label: "Class 5 - A",
    teachers: [
      {
        teacherId: "t2",
        name: "Dev Patel",
        subjects: ["English"],
        today: { status: "absent", periods: [{ period: 2, start: "09:10", end: "09:50", subjectName: "English", substitute: "Kiran Rao" }, { period: 3, start: "10:20", end: "11:00", subjectName: "English", substitute: null }] },
        leaves: [{ fromDate: "2026-11-12", toDate: "2026-11-13", status: "pending" }],
      },
    ],
  },
];

function openPage(items: MyClassTimetable[] = [FIVE], extra: Record<string, Handler> = {}) {
  signInAs("teacher", ["timetable.view"], { holdsClass: true });
  const calls = fakeApi({ "GET /timetable/my-class": () => ({ items }), "GET /classroom/my-class/teachers-away": () => ({ items: [] }), ...extra });
  const router = createMemoryRouter([{ path: "/class-timetable", element: <ClassTimetablePage /> }], { initialEntries: ["/class-timetable?view=class"] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup() };
}

beforeEach(() => {
  // Only the clock: timers stay real, so the page's requests and the test's waits work.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  signOut();
  for (const slice of allApiSlices) store.dispatch(slice.util.resetApiState());
});

const today = async () => within(await screen.findByRole("region", { name: "Today" }));
const period = async (name: string) => within((await today()).getByRole("listitem", { name }));

describe("the class's timetable", () => {
  it("says who is taking each period today, marks the one going on and says who was put in", async () => {
    const { calls } = openPage();
    expect(await screen.findByRole("heading", { name: "Class 5 - A" })).toBeTruthy();
    expect(screen.getByText("Class teacher: Meena Singh")).toBeTruthy();
    const first = await period("Period 1");
    expect(first.getByText("Mathematics")).toBeTruthy();
    expect(first.getByText("Meena Singh")).toBeTruthy();
    expect(first.getByText("08:30 to 09:10")).toBeTruthy();
    expect(first.queryByText("Now")).toBeNull();
    const second = await period("Period 2");
    expect(second.getByText("Now")).toBeTruthy();
    expect(second.getByText("Kiran Rao")).toBeTruthy();
    expect(second.getByText("in place of Dev Patel")).toBeTruthy();
    expect((await period("Period 3")).getByText("Free")).toBeTruthy();
    // Two requests draw the page: the week, and who is away.
    expect(calls.map((c) => c.path).sort()).toEqual(["/classroom/my-class/teachers-away", "/timetable/my-class"]);
  });

  it("tells who of the class's teachers is away, on their period too, and their leave ahead", async () => {
    const lessons = FIVE.today!.lessons.map((l) => ({ ...l, teacherId: l.teacherName === "Dev Patel" ? "t2" : "t1" }));
    openPage([{ ...FIVE, today: { ...FIVE.today!, lessons } }], { "GET /classroom/my-class/teachers-away": () => ({ items: AWAY }) });
    const box = within(await screen.findByRole("region", { name: "Teachers away" }));
    const dev = within(box.getByRole("listitem", { name: "Dev Patel" }));
    expect(dev.getByText("Absent")).toBeTruthy();
    expect(dev.getByText("Period 2 (09:10) English: Kiran Rao takes it")).toBeTruthy();
    expect(dev.getByText("Period 3 (10:20) English: no substitute yet")).toBeTruthy();
    expect(dev.getByText("Leave 12 Nov to 13 Nov: asked")).toBeTruthy();
    expect((await period("Period 2")).getByText("Absent")).toBeTruthy();
    expect((await period("Period 1")).queryByText("Absent")).toBeNull();
  });

  it("shows the week and every subject with its teacher, periods and days", async () => {
    openPage();
    // Which class's week it is, beside "This week" (as in the app).
    expect(await screen.findByRole("heading", { name: "This week · Class 5 - A" })).toBeTruthy();
    const week = within(await screen.findByRole("table", { name: "Weekly timetable of Class 5 - A" }));
    expect(week.getAllByText("English")).toHaveLength(2);
    expect(week.getAllByText("Dev Patel")).toHaveLength(2);
    const subjects = within(screen.getByRole("region", { name: "Subjects" }));
    expect(subjects.getByRole("heading", { name: "Subjects (3)" })).toBeTruthy();
    const english = within(subjects.getByRole("listitem", { name: "English" }));
    expect(english.getByText("Dev Patel")).toBeTruthy();
    expect(english.getByText("2 periods a week · Mon, Tue")).toBeTruthy();
    const art = within(subjects.getByRole("listitem", { name: "Art" }));
    expect(art.getByText("No teacher")).toBeTruthy();
    expect(art.getByText("Not in the week yet")).toBeTruthy();
  });

  it("says why there are no classes today, and when the week is not published yet", async () => {
    openPage([
      { ...FIVE, today: { ...FIVE.today!, off: "Diwali", slots: [], lessons: [] } },
      { ...FIVE, classId: "c1", sectionId: null, label: "Class 1", week: null, subjects: [], today: null },
    ]);
    expect((await today()).getByText("No classes today: Diwali")).toBeTruthy();
    await userEvent.setup().click(screen.getByRole("tab", { name: "Class 1" }));
    expect(await screen.findByText("The school has not published the timetable of Class 1 yet")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("region", { name: "Today" })).toBeNull();
  });

  it("names the Mother teacher and the helper where the week is kept that way", async () => {
    openPage([{ ...FIVE, post: "helper_teacher", motherWay: true, helper: { id: "t3", name: "Kiran Rao" } }]);
    expect(await screen.findByText("Mother teacher: Meena Singh")).toBeTruthy();
    expect(screen.getByText("Helper teacher: Kiran Rao")).toBeTruthy();
  });
});
