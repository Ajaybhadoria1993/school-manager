import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi } from "../../../test/fakeApi";
import { ALLOTMENT, ENGLISH, GRID, MATHS, MEENA, OVERVIEW } from "../../../test/timetableFixtures";
import type { AcademicStructure, GridView } from "../../../types";
import ClassTimetablesPage from "../ClassTimetables";

/**
 * A week whose dates are all over is shut (2026-12-10, the owner: "jo date nikal gayi hai wahan koi change nahi kar sake, disable rahe"). Week 1 of
 * December 2026 is 7 to 13 December: on the 15th the whole week is over, and its next dates are shown.
 * 2026-12-25, the owner: "is week ko change karna chahta hu ... next month ke 3 week par bhi same chale": a week is a timetable that repeats every
 * month, so the week that is going on (some days gone, some to come) is open on every day. Only a week that is over altogether is shut.
 */
const STRUCTURE: AcademicStructure = {
  academicYear: { id: "y1", name: "2026-2027" },
  settings: { sectionDetailsRequired: false },
  departments: [],
  classes: [{ id: "c5", name: "Class 5", order: 5, departmentId: null, capacity: null, sections: [{ id: "c5-A", classId: "c5", name: "A", capacity: 40, room: null }] }],
  totals: { departments: 0, classes: 1, sections: 1, seats: 40 },
};
const lesson = (subjectId: string) => ({ subjectId, teacherId: null, room: null });
const WEEKS = [1, 2, 3, 4].map((week) => ({ week, own: week === 1 }));
const VIEW: GridView = { ...GRID, exists: true, week: 1, weeks: WEEKS, cells: [{ day: 1, period: 1, lessons: [lesson("maths")] }, { day: 4, period: 1, lessons: [lesson("maths")] }] };

function openPage(today: string, week = "") {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${today}T09:00:00+05:30`));
  fakeApi({
    "GET /timetable/overview": () => OVERVIEW,
    "GET /timetable/grid": () => VIEW,
    "GET /academics/structure": () => STRUCTURE,
    "GET /subjects": () => ({ items: [MATHS, ENGLISH] }),
    "GET /staff/teachers": () => ({ items: [MEENA] }),
    "GET /subjects/allotments": () => ALLOTMENT,
  });
  const router = createMemoryRouter([{ path: "/school/timetable", element: <ClassTimetablesPage /> }], { initialEntries: [`/school/timetable?class=c5&section=c5-A${week}`] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const slot = (day: string, period = 1) => screen.getByRole("button", { name: new RegExp(`^${day}, Period ${period}, `) });
const table = () => screen.findByRole("table", { name: "Weekly timetable" });

describe("a week that is going on, and one that is over", () => {
  it("the week going on is open on every day, the days gone by too", async () => {
    openPage("2026-12-10");
    await table();
    for (const day of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]) expect(slot(day)).toBeEnabled();
  });

  it("a subject put in a period of the week going on goes on every day of it", async () => {
    const { user } = openPage("2026-12-10");
    await table();
    await user.click(slot("Thursday", 2));
    await user.click(await screen.findByRole("option", { name: "Mathematics" }));
    // The window goes on to the teacher: shut it (Escape), as a person does, to reach the week behind it.
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    for (const day of ["Monday", "Tuesday", "Wednesday", "Friday"]) expect(slot(day, 2)).toHaveAccessibleName(/Mathematics$/);
  });

  it("a week of a month gone by is shut on every day", async () => {
    const { user } = openPage("2026-12-10");
    await table();
    await user.click(screen.getByRole("button", { name: "Previous month" }));
    for (const day of ["Monday", "Thursday", "Friday"]) expect(slot(day)).toBeDisabled();
  });

  it("a week that is over altogether, named by the address, opens on its next dates, all open to change", async () => {
    openPage("2026-12-15", "&week=1");
    await table();
    expect(screen.getByTestId("week-month")).toHaveTextContent("January 2027");
    for (const day of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]) expect(slot(day)).toBeEnabled();
  });
});
