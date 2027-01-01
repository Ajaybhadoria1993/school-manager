import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import { STRUCTURE } from "../../../test/schoolClass";
import { ALLOTMENT, ART, DEV, ENGLISH, MATHS, MEENA } from "../../../test/timetableFixtures";
import type { Teacher } from "../../../types";
import TeacherDetailPage from "../TeacherDetail";

/** A teacher's page opened from Teacher (the menu entry on top): the classes they are given, and their username. */

const FULL: Teacher = { ...MEENA, login: { username: "meena.singh", email: null, isActive: true, pending: false }, classTeacherOf: ["Class 5 - A"] };

const year = { id: "y1", name: "2026-2027" };
const CLASSES = {
  classTeacherOf: [{ classId: "c5", sectionId: "c5-A", label: "Class 5 - A", academicYear: year }],
  subjects: [
    { classId: "c5", sectionId: "c5-A", label: "Class 5 - A", academicYear: year, subjectId: "maths", subjectName: "Mathematics", periodsPerWeek: 6, placedPeriods: 4 },
    { classId: "c5", sectionId: "c5-B", label: "Class 5 - B", academicYear: year, subjectId: "english", subjectName: "English", periodsPerWeek: 5, placedPeriods: 5 },
  ],
};

function openPage(teacher: Teacher, extra: Record<string, Handler> = {}) {
  // The school admin: the page asks who is looking (what the school allowed them).
  signInAs("school_admin");
  const calls = fakeApi({
    [`GET /staff/teachers/${teacher.id}`]: () => teacher,
    [`GET /staff/teachers/${teacher.id}/classes`]: () => CLASSES,
    "GET /staff/teachers": () => ({ items: [teacher, DEV] }),
    "GET /subjects": () => ({ items: [MATHS, ENGLISH, ART] }),
    "GET /academics/structure": () => STRUCTURE,
    "GET /subjects/allotments": () => ALLOTMENT,
    "PUT /subjects/allotments/teacher": () => ALLOTMENT,
    "PUT /staff/class-teachers": (body) => ({ ...(body as object), label: "Class 5", teacher: null }),
    "GET /staff/usernames/check": () => ({ available: true, suggestions: [] }),
    ...extra,
  });
  const router = createMemoryRouter(
    [
      { path: "/teachers/:id", element: <TeacherDetailPage /> },
      { path: "/school/timetable", element: <p>Class timetables</p> },
      { path: "/teachers/:id/edit", element: <p>Change a teacher</p> },
      { path: "/teachers", element: <p>The teachers</p> },
      { path: "/school/timetable/teacher/:teacherId", element: <p>The week</p> },
    ],
    { initialEntries: [`/teachers/${teacher.id}?tab=classes`] }
  );
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup(), router };
}

afterEach(() => {
  signOut();
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  vi.unstubAllGlobals();
});

const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET");

describe("A teacher opened from Teacher", () => {
  it("keeps its links under Teacher", async () => {
    openPage(FULL);
    await screen.findByRole("heading", { name: "Meena Singh" });
    expect(screen.getByRole("link", { name: "Teachers" })).toHaveAttribute("href", "/teachers");
    expect(screen.getByRole("link", { name: "Change" })).toHaveAttribute("href", "/teachers/meena/edit");
  });

  it("shows the classes class by class: its subjects with their periods and how many are placed in the timetable, the class teacher post, the way to the timetable", async () => {
    openPage(FULL);
    const region = await screen.findByRole("region", { name: "Classes" });
    const a = (await within(region).findByRole("rowheader", { name: "Class teacher of Class 5 - A" })).closest("tr")!;
    expect(within(a).getAllByRole("cell").slice(0, 2).map((x) => x.textContent)).toEqual(["Mathematics", "6"]);
    expect(within(a).getByText("4 of 6 in timetable")).toBeInTheDocument();
    expect(within(a).getByText("Class teacher")).toBeInTheDocument();
    expect(within(a).getByRole("link", { name: "Class 5 - A" })).toHaveAttribute("href", "/school/timetable?class=c5&section=c5-A&teacher=meena");
    // 2 of its periods have no lesson yet: they can be put in from here.
    expect(within(a).getByRole("button", { name: "Put in timetable" })).toBeInTheDocument();
    const b = within(region).getByRole("rowheader", { name: "Class 5 - B" }).closest("tr")!;
    expect(within(b).getAllByRole("cell").slice(0, 2).map((x) => x.textContent)).toEqual(["English", "5"]);
    expect(within(b).getByText("All 5 in timetable")).toBeInTheDocument();
    expect(within(b).queryByText("Class teacher")).not.toBeInTheDocument();
    // Everything is in: nothing to put in, only the way to the timetable.
    expect(within(b).queryByRole("button", { name: "Put in timetable" })).not.toBeInTheDocument();
    expect(within(b).getByRole("link", { name: "Class 5 - B" })).toHaveAttribute("href", "/school/timetable?class=c5&section=c5-B&teacher=meena");
  });

  it("says when none of a subject's periods is in the timetable yet", async () => {
    openPage(FULL, { "GET /staff/teachers/meena/classes": () => ({ classTeacherOf: [], subjects: [{ ...CLASSES.subjects[0], placedPeriods: 0 }] }) });
    const region = await screen.findByRole("region", { name: "Classes" });
    expect(await within(region).findByText("Not in timetable yet")).toBeInTheDocument();
  });

  it("asks first before a subject is taken away: the window says what happens, Cancel changes nothing, the cross alone sends nothing", async () => {
    const { calls, user } = openPage(FULL);
    await user.click(await screen.findByRole("button", { name: "Take English of Class 5 - B away from Meena Singh" }));
    const ask = await screen.findByRole("dialog", { name: "Take English of Class 5 - B away from Meena Singh?" });
    expect(ask).toHaveTextContent("English stays with Class 5 - B, but it will have no teacher.");
    expect(ask).toHaveTextContent("Its 5 periods already placed in the class's timetable stay there, with no teacher");
    expect(writes(calls)).toHaveLength(0);
    await user.click(within(ask).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /away from Meena Singh/ })).not.toBeInTheDocument());
    expect(writes(calls)).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "Take English of Class 5 - B away from Meena Singh" }));
    await user.click(within(await screen.findByRole("dialog", { name: /away from Meena Singh/ })).getByRole("button", { name: "Take away" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "PUT", path: "/subjects/allotments/teacher", body: { classId: "c5", sectionId: "c5-B", subjectId: "english", teacherId: null } });
    expect(await screen.findByText("English of Class 5 - B has no teacher now")).toBeInTheDocument();
  });

  it("asks first before they stop being the class teacher, and says the reason when the server refuses", async () => {
    const { calls, user } = openPage(FULL, { "PUT /staff/class-teachers": () => new Response(JSON.stringify({ success: false, message: "Could not save the class teacher" }), { status: 500, headers: { "Content-Type": "application/json" } }) });
    await user.click(await screen.findByRole("button", { name: "Class teacher: Class 5 - A" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Class teacher" })).getByRole("button", { name: "Remove Meena Singh as class teacher of Class 5 - A" }));
    const ask = await screen.findByRole("dialog", { name: "Remove Meena Singh as class teacher of Class 5 - A?" });
    expect(ask).toHaveTextContent("Class 5 - A will have no class teacher until you choose one.");
    expect(writes(calls)).toHaveLength(0);
    await user.click(within(ask).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "PUT", path: "/staff/class-teachers", body: { classId: "c5", sectionId: "c5-A", teacherId: null } });
    // The window stays open with the reason, for another try.
    expect(await within(ask).findByText("Could not save the class teacher")).toBeInTheDocument();
  });

  it("Assign class opens a window over the page and sends nothing", async () => {
    const { router, user, calls } = openPage(FULL);
    await user.click(await screen.findByRole("button", { name: "Assign class" }));
    expect(await screen.findByRole("dialog", { name: "Meena Singh" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/teachers/meena");
    expect(writes(calls)).toHaveLength(0);
  });
});
