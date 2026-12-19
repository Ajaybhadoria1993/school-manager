import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { AttendancePanel } from "../../../components/classwork/AttendancePanel";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { STRUCTURE } from "../../../test/schoolClass";
import { signInAs, signOut } from "../../../test/session";
import { todayInIndia } from "../../../utils/students";
import StudentAttendancePage from "../StudentAttendance";

/**
 * Handing a class's attendance to another teacher (2026-12-18, owner: "class teacher nahi aaya to class teacher kisi aur ko access de de, aur admin bhi
 * de de"): the school on Attendance > Student (a button on each class), the class teacher on the class's attendance. The server says who may
 * (`canGive` on the school's day, `handOver` on the sheet).
 */
const today = todayInIndia();
const teachers = [
  { id: "t2", name: "Dev Patel" },
  { id: "t3", name: "Kiran Rao" },
];
const accessOf = (given: { id: string; name: string; until: string | null } | null) => ({
  classId: "c1",
  sectionId: null,
  label: "Class 1",
  date: today,
  classTeacher: { id: "t1", name: "Meena Singh" },
  given,
  teachers,
});

const child = { id: "s1", name: "Asha Verma", admissionNumber: "ADM-1", rollNumber: 1, position: 1, status: "present", reason: null };
const dayOf = (over: object = {}, group: object = {}) => ({
  date: today,
  holiday: null,
  canGive: true,
  groups: [{ classId: "c1", sectionId: null, label: "Class 1", classTeacher: { id: "t1", name: "Meena Singh" }, saved: false, total: 1, counts: { present: 1, absent: 0, late: 0, leave: 0 }, students: [child], ...group }],
  summary: { students: 1, classes: 1, taken: 0, counts: { present: 0, absent: 0, late: 0, leave: 0 } },
  ...over,
});

const sheetOf = (over: object = {}) => ({
  classId: "c1",
  sectionId: null,
  label: "Class 1",
  date: today,
  holiday: null,
  saved: false,
  markedBy: null,
  classTeacher: { id: "t1", name: "Meena Singh" },
  counts: { present: 1, absent: 0, late: 0, leave: 0 },
  total: 1,
  students: [child],
  ...over,
});

function open(element: React.ReactNode, handlers: Record<string, Handler>, role: "school_admin" | "teacher" = "school_admin") {
  signInAs(role, role === "teacher" ? ["attendance.view", "attendance.mark"] : []);
  const calls = fakeApi(handlers);
  const router = createMemoryRouter([{ path: "/", element }], { initialEntries: ["/"] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup() };
}

const schoolPage = (day: () => unknown, extra: Record<string, Handler> = {}) =>
  open(<StudentAttendancePage />, {
    "GET /academics/structure": () => STRUCTURE,
    "GET /attendance/students/day": day,
    "GET /attendance/students/today": () => ({ date: today, working: true, holiday: null, pending: [] }),
    ...extra,
  });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  signOut();
  for (const slice of allApiSlices) store.dispatch(slice.util.resetApiState());
});

describe("the school gives a class's attendance to a teacher", () => {
  it("from the class's card: the teacher is chosen and saved for that day; the list of teachers is asked only when the window opens", async () => {
    const { calls, user } = schoolPage(() => dayOf(), {
      "GET /classroom/attendance/access": () => accessOf(null),
      "PUT /classroom/attendance/access": () => accessOf({ id: "t3", name: "Kiran Rao", until: null }),
    });
    const card = await screen.findByRole("region", { name: "Class 1" });
    expect(calls.some((c) => c.path === "/classroom/attendance/access")).toBe(false);

    await user.click(within(card).getByRole("button", { name: "Give to another teacher" }));
    const window = await screen.findByRole("dialog", { name: /Give attendance/ });
    await user.click(await within(window).findByRole("combobox", { name: "Teacher" }));
    await user.click(await screen.findByRole("option", { name: "Kiran Rao" }));
    await user.click(within(window).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(calls.find((c) => c.method === "PUT")?.body).toEqual({ classId: "c1", sectionId: null, date: today, teacherId: "t3" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("a class already given says whom it is with and can be taken back", async () => {
    const { calls, user } = schoolPage(() => dayOf({}, { given: { id: "t2", name: "Dev Patel" } }), {
      "GET /classroom/attendance/access": () => accessOf({ id: "t2", name: "Dev Patel", until: null }),
      "PUT /classroom/attendance/access": () => accessOf(null),
    });
    const card = await screen.findByRole("region", { name: "Class 1" });
    expect(within(card).getByText("Attendance with Dev Patel")).toBeInTheDocument();
    await user.click(within(card).getByRole("button", { name: "Change" }));
    const window = await screen.findByRole("dialog");
    await user.click(await within(window).findByRole("button", { name: "Remove access" }));
    await waitFor(() => expect(calls.find((c) => c.method === "PUT")?.body).toEqual({ classId: "c1", sectionId: null, date: today, teacherId: null }));
  });

  it("a day with nothing to give has no button", async () => {
    schoolPage(() => dayOf({ canGive: undefined }));
    await screen.findByRole("region", { name: "Class 1" });
    expect(screen.queryByRole("button", { name: "Give to another teacher" })).not.toBeInTheDocument();
  });
});

describe("the class teacher gives their class's attendance", () => {
  it("has the button on the sheet when the server says so, and sees whom it is with", async () => {
    open(<AttendancePanel classId="c1" sectionId={null} canMark />, { "GET /classroom/attendance": () => sheetOf({ handOver: { given: { id: "t3", name: "Kiran Rao", until: null } } }) }, "teacher");
    expect(await screen.findByText("Attendance with Kiran Rao")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change" })).toBeInTheDocument();
  });

  it("is there on a holiday too (a day to come can be given), and not for one who may not", async () => {
    open(<AttendancePanel classId="c1" sectionId={null} canMark />, { "GET /classroom/attendance": () => sheetOf({ holiday: { title: "Diwali" }, handOver: { given: null } }) }, "teacher");
    expect(await screen.findByRole("button", { name: "Give to another teacher" })).toBeInTheDocument();
    cleanup();
    for (const slice of allApiSlices) store.dispatch(slice.util.resetApiState());
    open(<AttendancePanel classId="c1" sectionId={null} canMark />, { "GET /classroom/attendance": () => sheetOf() }, "teacher");
    await screen.findByText("Asha Verma");
    expect(screen.queryByRole("button", { name: "Give to another teacher" })).not.toBeInTheDocument();
  });
});
