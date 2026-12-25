import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Call } from "../../../test/fakeApi";
import { ALLOTMENT, ENGLISH, GRID, MATHS, MEENA, OVERVIEW } from "../../../test/timetableFixtures";
import type { AcademicStructure, GridCell, GridView } from "../../../types";
import ClassTimetablesPage from "../ClassTimetables";

/**
 * A saved lesson given to another teacher (2026-12-10, the owner: "puche ki ek din k liye hi kr rhe h ya har week, aur ess subject ka main teacher
 * kon h"): the school says for how long. Today is Monday 7 December 2026, so "one day" of Tuesday in Week 1 is the 8th.
 */
const STRUCTURE: AcademicStructure = {
  academicYear: { id: "y1", name: "2026-2027" },
  settings: { sectionDetailsRequired: false },
  departments: [],
  classes: [{ id: "c5", name: "Class 5", order: 5, departmentId: null, capacity: null, sections: [{ id: "c5-A", classId: "c5", name: "A", capacity: 40, room: null }] }],
  totals: { departments: 0, classes: 1, sections: 1, seats: 40 },
};
const lesson = (subjectId: string, teacherId: string | null = null) => ({ subjectId, teacherId, room: null });
// English is Meena's; Tuesday and Wednesday have it in period 1.
const VIEW: GridView = {
  ...GRID,
  exists: true,
  status: "published",
  cells: [
    { day: 2, period: 1, lessons: [lesson("english")] },
    { day: 3, period: 1, lessons: [lesson("english")] },
  ],
  allotments: GRID.allotments.map((a) => (a.subjectId === "english" ? { ...a, teacherId: "meena" } : a)),
  teachers: GRID.teachers.map((t) => ({ ...t, offDays: [], subjectIds: ["maths", "english"] })),
};

function openPage(view: GridView = VIEW) {
  const calls = fakeApi({
    "GET /timetable/overview": () => OVERVIEW,
    "GET /timetable/grid": () => view,
    "GET /academics/structure": () => STRUCTURE,
    "PUT /timetable/grid": (body: unknown) => ({ ...view, cells: (body as { cells: GridCell[] }).cells }),
    "PUT /timetable/one-day": () => view,
    "DELETE /timetable/one-day/o1": () => view,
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
  return { calls, user: userEvent.setup() };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-07T09:00:00+05:30"));
});

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET");
const slot = (day: string) => screen.getByRole("button", { name: new RegExp(`^${day}, Period 1, `) });
type User = ReturnType<typeof userEvent.setup>;

/** Opens Tuesday's period 1 and picks Dev Patel as its teacher. */
async function giveToDev(user: User) {
  await screen.findByRole("table", { name: "Weekly timetable" });
  await user.click(slot("Tuesday"));
  const teachers = await screen.findByRole("radiogroup", { name: "Teacher for English" });
  await user.click(within(teachers).getByRole("radio", { name: "Dev Patel" }));
  return screen.findByRole("dialog", { name: "How long will Dev Patel teach?" });
}

describe("a saved lesson given to another teacher", () => {
  it("asks for how long, saying who the main teacher is; nothing changes until answered, and Cancel leaves the lesson as it was", async () => {
    const { user, calls } = openPage();
    const dialog = await giveToDev(user);
    expect(dialog).toHaveTextContent("Main teacher of English: Meena Singh");
    expect(within(dialog).getAllByRole("radio").map((r) => r.closest("label")!.textContent)).toEqual(["From now on, every English period", "Only Tuesday, Period 1, every week", "Only Tuesday, Period 1, in Week 1", "Only on 8 Dec"]);
    expect(within(dialog).getByRole("button", { name: "OK" })).toBeDisabled();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(slot("Tuesday")).toHaveTextContent("Meena Singh");
    expect(screen.queryByText("Not saved")).not.toBeInTheDocument();
    expect(writes(calls)).toEqual([]);
  });

  it("with no main teacher set, the one who had the lesson is named as it", async () => {
    const { user } = openPage({ ...VIEW, allotments: GRID.allotments, cells: [{ day: 2, period: 1, lessons: [lesson("english", "meena")] }] });
    expect(await giveToDev(user)).toHaveTextContent("Main teacher of English: Meena Singh");
  });

  it("this period every week: only that lesson changes, and Save says whether they write the exam topics", async () => {
    const { user, calls } = openPage();
    const dialog = await giveToDev(user);
    await user.click(within(dialog).getByRole("radio", { name: "Only Tuesday, Period 1, every week" }));
    await user.click(within(dialog).getByRole("checkbox", { name: "Dev Patel can also write the exam topics" }));
    await user.click(within(dialog).getByRole("button", { name: "OK" }));
    expect(slot("Tuesday")).toHaveTextContent("Dev Patel");
    expect(slot("Wednesday")).toHaveTextContent("Meena Singh");
    await user.click(screen.getByRole("button", { name: "Save the timetable" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body).toMatchObject({
      cells: [
        { day: 2, period: 1, lessons: [{ subjectId: "english", teacherId: "dev" }] },
        { day: 3, period: 1, lessons: [{ subjectId: "english", teacherId: null }] },
      ],
      changes: [{ subjectId: "english", teacherId: "dev", previousTeacherId: "meena", scope: "period", topics: true }],
    });
  });

  it("from now on: every period of the subject changes", async () => {
    const { user, calls } = openPage();
    const dialog = await giveToDev(user);
    await user.click(within(dialog).getByRole("radio", { name: "From now on, every English period" }));
    await user.click(within(dialog).getByRole("button", { name: "OK" }));
    expect(slot("Wednesday")).toHaveTextContent("Dev Patel");
    await user.click(screen.getByRole("button", { name: "Save the timetable" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect((writes(calls)[0].body as { changes: unknown[] }).changes).toEqual([{ subjectId: "english", teacherId: "dev", previousTeacherId: "meena", scope: "always", topics: false }]);
  });

  it("one day: kept at once for the next such date, and the week stays", async () => {
    const { user, calls } = openPage();
    const dialog = await giveToDev(user);
    await user.click(within(dialog).getByRole("radio", { name: "Only on 8 Dec" }));
    await user.click(within(dialog).getByRole("button", { name: "OK" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "PUT", path: "/timetable/one-day", body: { classId: "c5", sectionId: "c5-A", date: "2026-12-08", period: 1, subjectId: "english", teacherId: "dev" } });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "How long will Dev Patel teach?" })).not.toBeInTheDocument());
    expect(slot("Tuesday")).toHaveTextContent("Meena Singh");
    expect(screen.queryByText("Not saved")).not.toBeInTheDocument();
  });

  it("lists the one-day changes under the week, each of which can be removed", async () => {
    const { user, calls } = openPage({ ...VIEW, oneDay: [{ id: "o1", date: "2026-12-08", period: 1, subjectId: "english", teacher: { id: "dev", name: "Dev Patel" } }] });
    await user.click(await screen.findByRole("button", { name: "Remove 8 Dec · Period 1 · English · Dev Patel" }));
    await waitFor(() => expect(writes(calls).map((c) => `${c.method} ${c.path}`)).toEqual(["DELETE /timetable/one-day/o1"]));
  });
});
