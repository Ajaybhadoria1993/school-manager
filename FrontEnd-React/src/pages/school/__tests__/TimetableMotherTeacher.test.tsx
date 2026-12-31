import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Call } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import { ALLOTMENT, ENGLISH, GRID, MATHS, MEENA, OVERVIEW } from "../../../test/timetableFixtures";
import type { AcademicStructure, GridCell, GridView } from "../../../types";
import ClassTimetablesPage from "../ClassTimetables";

/**
 * The Mother teacher way of a Pre-Primary class (2026-12-03): the school chooses, per class, "Mother teacher" or "Subject teachers". The
 * Mother teacher way has no grid of periods: one line a day (a subject, and another after lunch if wanted), the mother teacher and a helper.
 */

const section = { id: "c5-A", classId: "c5", name: "A", capacity: 40, room: null };
const STRUCTURE: AcademicStructure = {
  academicYear: { id: "y1", name: "2026-2027" },
  settings: { sectionDetailsRequired: false },
  departments: [{ id: "d0", name: "Pre-Primary", classCount: 1 }],
  classes: [{ id: "c5", name: "Nursery", order: 1, departmentId: "d0", capacity: null, sections: [section] }],
  totals: { departments: 1, classes: 1, sections: 1, seats: 40 },
};
const PRIMARY: AcademicStructure = { ...STRUCTURE, departments: [{ id: "d0", name: "Primary", classCount: 1 }] };
const PP: GridView = { ...GRID, cells: [], style: "mother", helper: null, classTeacher: { id: "meena", name: "Meena Singh" } };

function open(view: GridView = PP, structure: AcademicStructure = STRUCTURE) {
  signInAs("school_admin");
  const calls = fakeApi({
    "GET /timetable/overview": () => OVERVIEW,
    "GET /timetable/grid": () => view,
    "GET /academics/structure": () => structure,
    "PUT /timetable/grid": (body: unknown) => ({ ...view, ...(body as { cells: GridCell[]; style?: GridView["style"] }), exists: true }),
    "POST /timetable/grid/publish": () => ({ ...view, status: "published" }),
    "PUT /staff/class-teachers/helper": () => ({ classId: "c5", sectionId: "c5-A", label: "Nursery - A", helper: { id: "dev", name: "Dev Patel" } }),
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

// A day whose date is over is shut (2026-12-10), so the pages are read on Monday 7 December 2026: the week going on, which the page opens on, is Week 1.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-07T09:00:00+05:30"));
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  signOut();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  vi.unstubAllGlobals();
});

type User = ReturnType<typeof userEvent.setup>;
const ways = () => screen.findByRole("radiogroup", { name: "How this class is taught" });
const box = (name: string) => screen.findByRole("button", { name: new RegExp(name) });
async function pick(user: User, name: string, option: string) {
  await user.click(await box(name));
  await user.click(await screen.findByRole("option", { name: option }));
}
const body = (calls: Call[], method: string, path: string) => calls.find((c) => c.method === method && c.path === path)?.body as { cells: GridCell[]; style: string; teacherId: string };
const dayOf = (cells: GridCell[], day: number) => cells.filter((c) => c.day === day).map((c) => `${c.period}:${c.lessons[0].subjectId}:${c.lessons[0].teacherId}`);

describe("how a Pre-Primary class is taught", () => {
  it("offers Mother teacher and Subject teachers, and the Mother teacher way has no grid of periods", async () => {
    const { user } = open();
    const group = await ways();
    expect(within(group).getAllByRole("radio").map((r) => r.textContent)).toEqual(["Mother teacher", "Subject teachers"]);
    expect(within(group).getByRole("radio", { name: "Mother teacher" })).toBeChecked();
    expect(screen.queryByRole("table", { name: "Weekly timetable" })).not.toBeInTheDocument();
    await user.click(within(group).getByRole("radio", { name: "Subject teachers" }));
    expect(await screen.findByRole("table", { name: "Weekly timetable" })).toBeInTheDocument();
  });

  it("is not offered to a class of another department", async () => {
    const { calls } = open({ ...PP, style: "subjects" }, PRIMARY);
    await screen.findByRole("table", { name: "Weekly timetable" });
    await waitFor(() => expect(calls.some((c) => c.path === "/academics/structure")).toBe(true));
    expect(screen.queryByRole("radiogroup", { name: "How this class is taught" })).not.toBeInTheDocument();
  });

  it("a day is one subject, taken by the mother teacher, and is saved the mother way", async () => {
    const { calls, user } = open();
    await ways();
    await pick(user, "Monday subject", "English");
    await user.click(screen.getByRole("button", { name: "Save the timetable" }));
    await waitFor(() => expect(body(calls, "PUT", "/timetable/grid")).toBeTruthy());
    const sent = body(calls, "PUT", "/timetable/grid");
    expect(sent.style).toBe("mother");
    expect(dayOf(sent.cells, 1)).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((p) => `${p}:english:meena`));
    expect(sent.cells).toHaveLength(8);
  });

  it("another subject can be given to the time after lunch", async () => {
    const { calls, user } = open();
    await ways();
    await pick(user, "Monday subject", "English");
    await pick(user, "Monday after lunch", "Mathematics");
    await user.click(screen.getByRole("button", { name: "Save the timetable" }));
    await waitFor(() => expect(body(calls, "PUT", "/timetable/grid")).toBeTruthy());
    expect(dayOf(body(calls, "PUT", "/timetable/grid").cells, 1)).toEqual(["1:english:meena", "2:english:meena", "3:english:meena", ...[4, 5, 6, 7, 8].map((p) => `${p}:maths:meena`)]);
  });

  it("the helper teacher is chosen from the other teachers, and kept at once", async () => {
    const { calls, user } = open();
    await ways();
    await user.click(await box("Helper teacher"));
    expect(screen.queryByRole("option", { name: "Meena Singh" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("option", { name: "Dev Patel" }));
    await waitFor(() => expect(body(calls, "PUT", "/staff/class-teachers/helper")).toEqual({ classId: "c5", sectionId: "c5-A", teacherId: "dev" }));
  });

  it("asks for the mother teacher before the days", async () => {
    open({ ...PP, classTeacher: null });
    await ways();
    expect(await screen.findByText("Choose the mother teacher first.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Monday subject/ })).not.toBeInTheDocument();
  });
});
