import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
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
 * A day that is over is shut (2026-12-10, the owner: "jo date nikal gayi hai wahan koi change nahi kar sake, disable rahe"). Week 1 of December
 * 2026 is 7 to 13 December: on Thursday the 10th Monday to Wednesday are over; on the 15th the whole week is, and its next dates are shown.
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

function openPage(today: string) {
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
  const router = createMemoryRouter([{ path: "/school/timetable", element: <ClassTimetablesPage /> }], { initialEntries: ["/school/timetable?class=c5&section=c5-A"] });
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

describe("a day that is over", () => {
  it("cannot be clicked; today and the days to come can", async () => {
    openPage("2026-12-10");
    await table();
    for (const day of ["Monday", "Tuesday", "Wednesday"]) expect(slot(day)).toBeDisabled();
    for (const day of ["Thursday", "Friday"]) expect(slot(day)).toBeEnabled();
  });

  it("is not filled when a subject is put in a period of the days to come", async () => {
    const { user } = openPage("2026-12-10");
    await table();
    await user.click(slot("Thursday", 2));
    await user.click(await screen.findByRole("option", { name: "Mathematics" }));
    expect(slot("Friday", 2)).toHaveAccessibleName(/Mathematics$/);
    for (const day of ["Monday", "Tuesday", "Wednesday"]) expect(slot(day, 2)).toHaveAccessibleName(/empty$/);
  });

  it("keeps its lessons when the week is emptied", async () => {
    const { user } = openPage("2026-12-10");
    await table();
    await user.click(screen.getByRole("button", { name: "Empty the whole week" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Empty the whole week?" })).getByRole("button", { name: "Empty it" }));
    expect(await screen.findByText("Not saved")).toBeInTheDocument();
    expect(slot("Monday")).toHaveAccessibleName(/Mathematics$/);
    expect(slot("Thursday")).toHaveAccessibleName(/empty$/);
  });

  it("is shut for a whole month gone by", async () => {
    const { user } = openPage("2026-12-10");
    await table();
    await user.click(screen.getByRole("button", { name: "Previous month" }));
    for (const day of ["Monday", "Thursday", "Friday"]) expect(slot(day)).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Empty the whole week" })).not.toBeInTheDocument();
  });

  it("a week that is over altogether opens on its next dates, all open to change", async () => {
    openPage("2026-12-15");
    await table();
    expect(screen.getByTestId("week-month")).toHaveTextContent("January 2027");
    for (const day of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]) expect(slot(day)).toBeEnabled();
  });
});
