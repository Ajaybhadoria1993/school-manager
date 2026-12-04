import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { NAV_ITEMS, navVisible } from "../../../components/layout/nav-config";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { AuthUser, MyClassTimetable, MyRow, MyWeek } from "../../../types";
import ClassTimetablePage from "../ClassTimetablePage";

/** Time table, My periods (2026-12-03): which class and subject a teacher takes at what time, and the periods they are free. */

// Tuesday 10 November 2026, 09:20 in India: the second period.
const NOW = new Date("2026-11-10T09:20:00+05:30");
const five = { classId: "c5", sectionId: "a", label: "Class 5 - A", subjectName: "English" };
const row = (period: number | null, start: string, end: string, lessons: MyRow["lessons"] = [], kind: MyRow["kind"] = "period"): MyRow => ({ kind, label: kind === "period" ? `Period ${period}` : "Lunch", start, end, period, lessons });
const rows = (first: MyRow["lessons"], second: MyRow["lessons"]) => [row(1, "08:30", "09:10", first), row(2, "09:10", "09:50", second), row(null, "09:50", "10:20", [], "lunch"), row(3, "10:20", "11:00")];

const WEEK: MyWeek = {
  days: [
    { day: 1, name: "Monday", off: false, rows: rows([{ ...five, start: "08:30", end: "09:10" }], []) },
    { day: 2, name: "Tuesday", off: false, rows: rows([], [{ ...five, start: "09:10", end: "09:50" }]) },
    { day: 3, name: "Wednesday", off: true, rows: rows([], []) },
  ],
  today: { date: "2026-11-10", day: 2, holiday: null, off: false, rows: rows([{ ...five, subjectName: "Mathematics", start: "08:30", end: "09:10", inPlaceOf: "Meena Singh" }], [{ ...five, start: "09:10", end: "09:50", takenBy: "Kiran Rao" }]) },
  classes: [
    { classId: "c5", sectionId: "a", label: "Class 5 - A", subjects: ["English"], periods: 2, published: true },
    { classId: "c1", sectionId: null, label: "Class 1", subjects: ["English", "Hindi"], periods: 0, published: false },
  ],
};

function openPage({ holds = false, week = WEEK, classes = [] as MyClassTimetable[], at = "/class-timetable" } = {}) {
  signInAs("teacher", ["timetable.view"], holds ? { holdsClass: true } : {});
  const calls = fakeApi({ "GET /timetable/my-week": () => week, "GET /timetable/my-class": () => ({ items: classes }), "GET /classroom/my-class/teachers-away": () => ({ items: [] }) });
  const router = createMemoryRouter([{ path: "/class-timetable", element: <ClassTimetablePage /> }], { initialEntries: [at] });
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

describe("Time table of a teacher who only teaches subjects", () => {
  it("says what they teach today, who they are in place of, who takes theirs, and where they are free", async () => {
    const { calls } = openPage();
    const first = await period("Period 1");
    expect(first.getByText("Class 5 - A")).toBeTruthy();
    expect(first.getByText("Mathematics")).toBeTruthy();
    expect(first.getByText("in place of Meena Singh")).toBeTruthy();
    const second = await period("Period 2");
    expect(second.getByText("Now")).toBeTruthy();
    expect(second.getByText("Kiran Rao takes it")).toBeTruthy();
    expect((await period("Period 3")).getByText("Free")).toBeTruthy();
    const glance = within(screen.getByRole("region", { name: "My periods at a glance" }));
    const figure = (label: string) => glance.getByText(label).parentElement?.textContent;
    expect(figure("Periods today")).toBe("Periods today2");
    expect(figure("Free today")).toBe("Free today1");
    expect(figure("Periods a week")).toBe("Periods a week2");
    // One request, and no tabs: they hold no class, so there is no class's timetable.
    expect(calls.map((c) => c.path)).toEqual(["/timetable/my-week"]);
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("shows the week with free periods, names a class whose timetable is not published, and has no list of classes under it", async () => {
    openPage();
    const table = within(await screen.findByRole("table", { name: "My weekly periods" }));
    const first = within(table.getByRole("row", { name: /Period 1/ }));
    expect(first.getByText("Class 5 - A")).toBeTruthy();
    expect(first.getAllByText("Free")).toHaveLength(1);
    expect(first.getByText("Day off")).toBeTruthy();
    // The list under the week was taken away (2026-12-04): which class is still waiting is said above Today.
    expect(screen.getByText("Timetable not published yet: Class 1. Its periods are not shown.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "My classes and subjects" })).toBeNull();
    expect(screen.queryByRole("heading", { name: /Classes and subjects/ })).toBeNull();
  });

  it("says when no class is given to them yet", async () => {
    openPage({ week: { ...WEEK, classes: [] } });
    expect(await screen.findByText("No class is given to you to teach yet")).toBeTruthy();
  });

  it("says when they come and leave, only when their department keeps a teacher timing of its own", async () => {
    openPage({ week: { ...WEEK, today: { ...WEEK.today, hours: { start: "08:15", end: "11:40" } } } });
    expect((await today()).getByText("Your time 08:15 to 11:40")).toBeTruthy();
    cleanup();
    for (const slice of allApiSlices) store.dispatch(slice.util.resetApiState());
    openPage();
    expect((await today()).queryByText(/^Your time/)).toBeNull();
  });

  it("says why there is nothing today", async () => {
    openPage({ week: { ...WEEK, today: { ...WEEK.today, holiday: "Diwali", rows: [] } } });
    expect((await today()).getByText("No classes today: Diwali")).toBeTruthy();
  });
});

describe("Time table on an exam day", () => {
  const exam = "Half-Yearly Exam";
  const examDay: MyWeek = {
    ...WEEK,
    today: {
      ...WEEK.today,
      rows: [
        row(1, "08:30", "09:10", [{ ...five, start: "08:30", end: "09:10", exam }]),
        row(2, "09:10", "09:50"),
        row(3, "10:20", "11:00", [{ classId: "c1", sectionId: null, label: "Class 1", subjectName: "Hindi", start: "10:20", end: "11:00" }]),
      ],
      exams: [{ classId: "c5", sectionId: "a", label: "Class 5 - A", names: [exam], startTime: "08:30", endTime: "09:10", reportTime: "08:00", papers: [{ subject: "Mathematics", startTime: "08:30", endTime: "09:10" }] }],
      duties: [{ examId: "e1", examName: exam, room: "Room 101", startTime: "09:10", endTime: "11:00", reportTime: "08:40", with: ["Dev Patel"] }],
    },
  };

  it("lists the exam and the duty on top, with the time to come by", async () => {
    openPage({ week: examDay });
    const list = within((await today()).getByRole("list", { name: "Exams of the day" }));
    expect(list.getByText("Exam duty: Room 101")).toBeTruthy();
    expect(list.getByText("9:10 AM to 11:00 AM · Come by 8:40 AM")).toBeTruthy();
    expect(list.getByText("Half-Yearly Exam · with Dev Patel")).toBeTruthy();
    expect(list.getByText("Class 5 - A: Half-Yearly Exam")).toBeTruthy();
    expect(list.getByText("8:30 AM to 9:10 AM · Come by 8:00 AM")).toBeTruthy();
    expect(list.getByText("Mathematics 8:30 AM")).toBeTruthy();
  });

  it("holds no class for the class writing the exam, and does not call a teacher on duty free", async () => {
    openPage({ week: examDay });
    expect((await period("Period 1")).getByText("Half-Yearly Exam: no class")).toBeTruthy();
    const second = await period("Period 2");
    expect(second.getByText("Exam duty: Room 101")).toBeTruthy();
    expect(second.queryByText("Free")).toBeNull();
    // Another class's period during the duty: the teacher is told both.
    const third = await period("Period 3");
    expect(third.getByText("Class 1")).toBeTruthy();
    expect(third.getByText("Exam duty in Room 101 at this time")).toBeTruthy();
    const glance = within(screen.getByRole("region", { name: "My periods at a glance" }));
    const figure = (label: string) => glance.getByText(label).parentElement?.textContent;
    expect(figure("Periods today")).toBe("Periods today1");
    expect(figure("Free today")).toBe("Free today1");
  });
});

describe("Time table of a class teacher", () => {
  const FIVE: MyClassTimetable = { classId: "c5", sectionId: "a", label: "Class 5 - A", post: "class_teacher", classTeacher: { id: "t1", name: "Meena Singh" }, helper: null, motherWay: false, week: null, subjects: [], today: null, examDays: [] };

  it("opens their own periods first; the class's timetable is on a second tab, read when it is opened", async () => {
    const { calls, user } = openPage({ holds: true, classes: [FIVE] });
    expect(await screen.findByRole("table", { name: "My weekly periods" })).toBeTruthy();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["My periods", "Class time table"]);
    expect(calls.map((c) => c.path)).toEqual(["/timetable/my-week"]);
    await user.click(screen.getByRole("tab", { name: "Class time table" }));
    expect(await screen.findByText("The school has not published the timetable of Class 5 - A yet")).toBeTruthy();
  });

  it("opens straight on the class's tab from the bell's link, without reading their own periods", async () => {
    const { calls } = openPage({ holds: true, classes: [FIVE], at: "/class-timetable?view=class" });
    expect(await screen.findByRole("heading", { name: "Class 5 - A" })).toBeTruthy();
    expect(calls.map((c) => c.path)).not.toContain("/timetable/my-week");
  });

  it("is in the menu of every teacher who may see timetables, and of nobody else", () => {
    const item = NAV_ITEMS.find((i) => i.href === "/class-timetable")!;
    expect(item.label).toBe("Time table");
    const person = (over: Partial<AuthUser>) => ({ role: "teacher", permissions: ["timetable.view"], ...over }) as AuthUser;
    expect(navVisible(item, person({}))).toBe(true);
    expect(navVisible(item, person({ holdsClass: true }))).toBe(true);
    expect(navVisible(item, person({ permissions: [] }))).toBe(false);
    expect(navVisible(item, person({ role: "school_admin" }))).toBe(false);
  });
});
