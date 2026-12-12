import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import TeacherTimetablesPage from "../TeacherTimetables";

const MEENA = { id: "meena", name: "Meena Singh", isActive: true };
const DEV = { id: "dev", name: "Dev Patel", isActive: true };
const WEEK = {
  teacher: { id: "meena", name: "Meena Singh", isActive: true, offDays: [6], maxPerDay: null, maxPerWeek: null },
  lessons: [
    { day: 1, period: 1, start: "08:00", end: "08:40", classId: "c5", sectionId: "a", label: "Class 5 - A", subjectId: "m", subjectName: "Mathematics", room: null, published: true },
    { day: 3, period: 2, start: "08:40", end: "09:20", classId: "c6", sectionId: null, label: "Class 6", subjectId: "m", subjectName: "Mathematics", room: "Room 4", published: false },
  ],
  teaches: [{ classId: "c5", sectionId: "a", label: "Class 5 - A", subjectId: "m", subjectName: "Mathematics", periodsPerWeek: 6 }],
  perDay: { "1": 1, "3": 1 },
  week: 2,
};

function openPage(role: "school_admin" | "receptionist" = "receptionist") {
  signInAs(role, role === "receptionist" ? ["timetable.edit"] : undefined);
  const calls = fakeApi({
    "GET /staff/teachers": () => ({ items: [MEENA, DEV] }),
    "GET /timetable/teachers/meena": () => WEEK,
  });
  const router = createMemoryRouter([{ path: "/school/teacher-timetable", element: <TeacherTimetablesPage /> }], { initialEntries: ["/school/teacher-timetable"] });
  render(
    <Provider store={store}>
      <RouterProvider router={router} />
    </Provider>
  );
  return { calls, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  signOut();
  vi.unstubAllGlobals();
});

describe("Teacher timetable: type a name, see the classes and the hours", () => {
  it("lists the teachers, and reads a week only when one is chosen", async () => {
    const { calls, user } = openPage();
    const list = await screen.findByRole("list", { name: "Teachers" });
    expect(within(list).getAllByRole("button").map((b) => b.textContent)).toEqual(["Meena Singh", "Dev Patel"]);
    expect(calls.some((c) => c.path.startsWith("/timetable/teachers/"))).toBe(false);

    await user.click(within(list).getByRole("button", { name: "Meena Singh" }));
    const week = await screen.findByLabelText("The week of Meena Singh");
    expect(within(week).getByText("8:00 AM to 8:40 AM")).toBeInTheDocument();
    expect(within(week).getByText("Class 5 - A · Mathematics")).toBeInTheDocument();
    expect(within(week).getByText("Room 4")).toBeInTheDocument();
    expect(within(week).queryByText("Draft")).not.toBeInTheDocument();
    expect(within(week).getByText("Does not come")).toBeInTheDocument();
    expect(calls.filter((c) => c.path === "/timetable/teachers/meena")).toHaveLength(1);
  });

  it("asks the server for the name typed", async () => {
    const { calls, user } = openPage();
    await screen.findByRole("list", { name: "Teachers" });
    await user.type(screen.getByRole("textbox", { name: "Search a teacher" }), "Mee");
    await vi.waitFor(() => expect(calls.some((c) => c.path === "/staff/teachers" && c.query.includes("search=Mee"))).toBe(true));
  });
});
