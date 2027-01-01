import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { REGULAR } from "../../../test/timetableFixtures";
import type { TeacherTimings } from "../../../types";
import { setClock, clockOf } from "../../../test/clock";
import SchoolTimingsPage from "../SchoolTimings";

/** School timings, the Teacher Timings tab (2026-12-04): the school's time by default; a department's teachers may come and leave at hours of their own. */

const WEEKDAYS = [1, 2, 3, 4, 5, 6];
const GIVEN: TeacherTimings = {
  school: { start: "08:15", end: "14:20" },
  days: WEEKDAYS,
  departments: [
    { departmentId: "d1", name: "Pre-Primary", classCount: 3, timing: null, classHours: WEEKDAYS.map((day) => ({ day, start: "08:15", end: "12:20" })) },
    { departmentId: "d2", name: "Secondary", classCount: 2, timing: { start: "08:15", end: "15:00", days: [1, 2, 3, 4, 5] }, classHours: [] },
  ],
};

function openPage(extra: Record<string, Handler> = {}) {
  const calls = fakeApi({
    "GET /timetable/schedules": () => ({ items: [REGULAR] }),
    "GET /academics/structure": () => ({
      academicYear: { id: "y1", name: "2026-2027" },
      settings: {},
      departments: [],
      // Out of order on purpose: a department's classes are said from its first to its last.
      classes: [
        { id: "c3", name: "UKG", order: 3, departmentId: "d1", sections: [] },
        { id: "c1", name: "Nursery", order: 1, departmentId: "d1", sections: [] },
        { id: "c2", name: "LKG", order: 2, departmentId: "d1", sections: [] },
        { id: "c9", name: "Class 9", order: 9, departmentId: "d2", sections: [] },
      ],
      totals: {},
    }),
    "GET /timetable/special-days": () => ({ items: [] }),
    "GET /timetable/teacher-timings": () => GIVEN,
    "PUT /timetable/teacher-timings/d1": (body) => ({ ...GIVEN, departments: [{ ...GIVEN.departments[0], timing: body }, GIVEN.departments[1]] }),
    "DELETE /timetable/teacher-timings/d2": () => ({ ...GIVEN, departments: [GIVEN.departments[0], { ...GIVEN.departments[1], timing: null }] }),
    ...extra,
  });
  const router = createMemoryRouter([{ path: "/school/timings", element: <SchoolTimingsPage /> }], { initialEntries: ["/school/timings?tab=teacher"] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  vi.unstubAllGlobals();
});

const department = async (name: string) => within(await screen.findByRole("region", { name: `${name} teachers` }));
const writes = (calls: { method: string; path: string; body: unknown }[]) => calls.filter((c) => c.method !== "GET");

describe("teacher timings", () => {
  it("shows the school's time for everyone, and the departments that keep their own", async () => {
    openPage();
    expect(await screen.findByRole("tab", { name: "Teacher Timings" })).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByText("School time 8:15 AM to 2:20 PM")).toBeInTheDocument();
    const pre = await department("Pre-Primary");
    expect(pre.getByText("Same as school")).toBeInTheDocument();
    expect(pre.getByText("8:15 AM to 2:20 PM")).toBeInTheDocument();
    const secondary = await department("Secondary");
    expect(secondary.getByText("Own timing")).toBeInTheDocument();
    expect(secondary.getByText("8:15 AM to 3:00 PM · Monday to Friday")).toBeInTheDocument();
  });

  it("says each department's own school time, not only the school's (2026-12-24)", async () => {
    openPage({
      "GET /timetable/teacher-timings": () => ({ ...GIVEN, departments: [{ ...GIVEN.departments[0], classHours: WEEKDAYS.map((day) => ({ day, start: "09:15", end: "12:00" })) }, GIVEN.departments[1]] }),
    });
    const pre = await department("Pre-Primary");
    expect(await pre.findByText("9:15 AM to 12:00 PM")).toBeInTheDocument();
    expect(pre.getByText(/Pre-Primary school time/)).toBeInTheDocument();
    // A department with no class says the school's.
    expect((await department("Secondary")).getByText("8:15 AM to 2:20 PM")).toBeInTheDocument();
  });

  it("will not let a teacher leave before a lesson of theirs: Save stays on, says who has the class and what to do, sends nothing (2026-12-24)", async () => {
    const lesson = { teacher: "Meena Singh", label: "Nursery", start: "11:40", end: "12:20" };
    const { calls, user } = openPage({
      "GET /timetable/teacher-timings": () => ({ ...GIVEN, departments: [{ ...GIVEN.departments[0], lessonHours: [{ day: 1, first: lesson, last: lesson }] }, GIVEN.departments[1]] }),
    });
    await user.click((await department("Pre-Primary")).getByRole("button", { name: "Change" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Pre-Primary teacher timing" }));
    await setClock(dialog.getByLabelText("Leaves at"), "11:00");
    expect(dialog.getByRole("button", { name: "Save" })).toBeEnabled();
    await user.click(dialog.getByRole("button", { name: "Save" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Meena Singh has Nursery till 12:20 PM on Monday: set the leaving time after 12:20 PM, or take that period out of the timetable");
    expect(writes(calls)).toHaveLength(0);
    // The same words are not repeated as a warning.
    expect(dialog.queryByRole("status")).not.toBeInTheDocument();
    await setClock(dialog.getByLabelText("Leaves at"), "12:20");
    await user.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
  });

  it("says which classes each department has", async () => {
    openPage();
    expect(await (await department("Pre-Primary")).findByText("Nursery to UKG")).toBeInTheDocument();
    expect((await department("Secondary")).getByText("Class 9")).toBeInTheDocument();
  });

  it("gives a department its own coming and leaving time, starting from the school's", async () => {
    const { calls, user } = openPage();
    await user.click((await department("Pre-Primary")).getByRole("button", { name: "Change" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Pre-Primary teacher timing" }));
    expect(clockOf(dialog.getByLabelText("Comes at"))).toBe("8:15 AM");
    expect(clockOf(dialog.getByLabelText("Leaves at"))).toBe("2:20 PM");
    expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(dialog.queryByRole("button", { name: "Same as school" })).not.toBeInTheDocument();
    await setClock(dialog.getByLabelText("Leaves at"), "12:30");
    await user.click(dialog.getByRole("checkbox", { name: "Saturday" }));
    await user.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "PUT", path: "/timetable/teacher-timings/d1", body: { start: "08:15", end: "12:30", days: [1, 2, 3, 4, 5] } });
    // The answer is the list as it is now: no second read.
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect((await department("Pre-Primary")).getByText("Own timing")).toBeInTheDocument();
    expect(calls.filter((c) => c.path === "/timetable/teacher-timings" && c.method === "GET")).toHaveLength(1);
  });

  it("warns of a time inside the classes' time, and still lets it be saved", async () => {
    const { calls, user } = openPage();
    await user.click((await department("Pre-Primary")).getByRole("button", { name: "Change" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.queryByRole("status")).not.toBeInTheDocument();
    await setClock(dialog.getByLabelText("Leaves at"), "12:00");
    expect(dialog.getByRole("status")).toHaveTextContent("Leaves at 12:00 PM, but Pre-Primary classes run till 12:20 PM.");
    await setClock(dialog.getByLabelText("Comes at"), "05:00");
    expect(dialog.getByRole("status")).toHaveTextContent("far before the school starts (8:15 AM)");
    await user.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
  });

  it("goes back to the school's time", async () => {
    const { calls, user } = openPage();
    await user.click((await department("Secondary")).getByRole("button", { name: "Change" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Same as school" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await waitFor(() => expect(writes(calls)[0]).toMatchObject({ method: "DELETE", path: "/timetable/teacher-timings/d2" }));
    await waitFor(async () => expect((await department("Secondary")).getByText("Same as school")).toBeInTheDocument());
  });

  it("says why it could not be saved", async () => {
    const { user } = openPage({ "PUT /timetable/teacher-timings/d1": () => new Response(JSON.stringify({ success: false, message: "The leaving time must be after the coming time" }), { status: 400, headers: { "Content-Type": "application/json" } }) });
    await user.click((await department("Pre-Primary")).getByRole("button", { name: "Change" }));
    const dialog = within(await screen.findByRole("dialog"));
    await setClock(dialog.getByLabelText("Leaves at"), "07:00");
    await user.click(dialog.getByRole("button", { name: "Save" }));
    expect(await dialog.findByText("The leaving time must be after the coming time")).toBeInTheDocument();
  });

  it("says when the school has no timing yet", async () => {
    openPage({ "GET /timetable/teacher-timings": () => ({ school: null, days: [], departments: [] }) });
    expect(await screen.findByText("Set the school's timing first")).toBeInTheDocument();
  });
});
