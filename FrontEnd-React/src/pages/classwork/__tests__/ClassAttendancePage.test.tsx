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
import type { AttendanceSheet, MyClass, MyClassTeachersAttendance, SheetLeave } from "../../../types";
import { addDays, dayRange } from "../../../utils/calendar";
import { todayInIndia } from "../../../utils/students";
import { AttendancePanel } from "../../../components/classwork/AttendancePanel";
import ClassAttendancePage from "../ClassAttendancePage";

/** The Attendance tab of a class teacher, a Mother teacher and a helper (2026-12-03): filters, reasons, leave, and who is not here. */

const today = todayInIndia();
const NURSERY: MyClass = { classId: "c1", sectionId: "s1", label: "Nursery - A", isClassTeacher: true, subjects: [] };
const leave = (over: Partial<SheetLeave>): SheetLeave => ({ id: "l1", fromDate: today, toDate: addDays(today, 3), days: 4, reason: "Family wedding", appliedBy: "Entered by Vivek Jain", status: "approved", removable: true, ...over });
const child = (id: string, name: string, position: number, over: Partial<AttendanceSheet["students"][number]> = {}) => ({ id, name, admissionNumber: `ADM-${position}`, rollNumber: null, position, status: "present" as const, reason: null, ...over });

const SHEET: AttendanceSheet = {
  classId: "c1",
  sectionId: "s1",
  label: "Nursery - A",
  date: today,
  holiday: null,
  saved: false,
  markedBy: null,
  canRecordLeave: true,
  counts: { present: 2, absent: 0, late: 0, half_day: 0, leave: 1 },
  students: [
    child("p1", "Aarav Mishra", 1),
    child("p2", "Diya Jain", 2, { status: "leave", leave: leave({}) }),
    child("p3", "Kiara Gupta", 3, { leave: leave({ id: "l2", status: "pending", reason: "Fever", appliedBy: "Ravi Gupta (Father)", removable: false }) }),
  ],
  upcomingLeaves: [{ ...leave({ id: "l9", fromDate: addDays(today, 5), toDate: addDays(today, 6), days: 2, reason: "Village visit" }), studentId: "p1", name: "Aarav Mishra" }],
};

function openPage(extra: Record<string, Handler> = {}, classes: MyClass[] = [NURSERY], at = "/class-attendance") {
  signInAs("teacher", ["attendance.view", "attendance.mark", "leaves.view", "leaves.decide"]);
  const calls = fakeApi({
    "GET /classroom/my-classes": () => ({ items: classes }),
    "GET /classroom/attendance": () => SHEET,
    "PUT /classroom/attendance": () => ({ ...SHEET, saved: true, markedBy: { name: "Vivek Jain", role: "teacher" } }),
    "POST /classroom/leaves/record": () => ({ id: "l3" }),
    "POST /classroom/leaves/l1/remove": () => ({ id: "l1" }),
    ...extra,
  });
  const router = createMemoryRouter([{ path: "/class-attendance", element: <ClassAttendancePage /> }], { initialEntries: [at] });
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
  vi.unstubAllGlobals();
  signOut();
  for (const slice of allApiSlices) store.dispatch(slice.util.resetApiState());
});

const sheetList = () => screen.findByRole("list", { name: "Attendance" });
const line = (name: string) => within(screen.getByRole("listitem", { name }));
const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET");
const chip = (name: string) => within(screen.getByRole("group", { name: "Show" })).getByRole("button", { name });

describe("the Attendance tab", () => {
  it("opens the teacher's class, and the chips count the marks and show only those", async () => {
    const { user, calls } = openPage();
    await sheetList();
    expect(calls.map((c) => c.path).sort()).toEqual(["/classroom/attendance", "/classroom/my-classes", "/students/tags"]);
    for (const name of ["All (3)", "Present (2)", "Absent (0)", "Late (0)", "Leave (1)"]) expect(chip(name)).toBeInTheDocument();
    await user.click(line("Aarav Mishra").getByRole("radio", { name: "Absent" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await user.click(chip("Absent (1)"));
    expect(screen.getByRole("listitem", { name: "Aarav Mishra" })).toBeInTheDocument();
    expect(screen.queryByRole("listitem", { name: "Diya Jain" })).not.toBeInTheDocument();
    await user.click(chip("Late (0)"));
    expect(screen.getByText("Nobody matches")).toBeInTheDocument();
    // The Save is of the whole class, whatever is shown.
    await user.click(screen.getByRole("button", { name: "Save attendance" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Are you sure?" })).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect((writes(calls)[0].body as { marks: object[] }).marks).toHaveLength(3);
  });

  it("a reason is picked from the dropdown or written; Not informed sends none", async () => {
    const { user, calls } = openPage();
    await sheetList();
    await user.click(line("Aarav Mishra").getByRole("radio", { name: "Absent" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await user.click(line("Aarav Mishra").getByRole("button", { name: /Choose a reason for Aarav Mishra/ }));
    await user.click(await screen.findByRole("option", { name: "Sick / fever" }));
    expect(line("Aarav Mishra").getByRole("textbox", { name: "Reason for Aarav Mishra" })).toHaveValue("Sick / fever");
    await user.click(line("Kiara Gupta").getByRole("radio", { name: "Late" }));
    await user.click(line("Kiara Gupta").getByRole("button", { name: /Choose a reason for Kiara Gupta/ }));
    expect(await screen.findByRole("option", { name: "School bus late" })).toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: "Not informed" }));
    await user.click(screen.getByRole("button", { name: "Save attendance" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Are you sure?" })).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect((writes(calls)[0].body as { marks: object[] }).marks).toEqual([
      { studentId: "p1", status: "absent", reason: "Sick / fever" },
      { studentId: "p2", status: "leave" },
      { studentId: "p3", status: "late" },
    ]);
  });

  it("says from which day to which a child is on leave and why, asked or entered", async () => {
    openPage();
    await sheetList();
    expect(line("Diya Jain").getByText(`On leave ${dayRange(today, addDays(today, 3))} (4 days)`)).toBeInTheDocument();
    expect(line("Diya Jain").getByText(/Family wedding/)).toBeInTheDocument();
    expect(line("Kiara Gupta").getByText(`Leave asked ${dayRange(today, addDays(today, 3))} (4 days)`)).toBeInTheDocument();
    expect(line("Kiara Gupta").getByText(/Fever/)).toBeInTheDocument();
  });

  it("lists beside the ring who is absent, late or on leave, and the leave coming up", async () => {
    const { user } = openPage();
    await sheetList();
    const side = () => within(screen.getByRole("region", { name: "Absent, late and leave" }));
    expect(side().getByText("Diya Jain")).toBeInTheDocument();
    expect(side().queryByText("Kiara Gupta")).not.toBeInTheDocument();
    await user.click(line("Kiara Gupta").getByRole("radio", { name: "Late" }));
    await user.type(line("Kiara Gupta").getByRole("textbox", { name: "Reason for Kiara Gupta" }), "Rain");
    expect(side().getByText("Kiara Gupta")).toBeInTheDocument();
    expect(side().getByText("Late · Rain")).toBeInTheDocument();
    const coming = within(screen.getByRole("list", { name: "Leave coming up" }));
    expect(coming.getByText("Aarav Mishra")).toBeInTheDocument();
    expect(coming.getByText(`${dayRange(addDays(today, 5), addDays(today, 6))} (2 days) · Village visit`)).toBeInTheDocument();
  });

  it("enters a leave from a day to a day with its reason, and keeps the marks not saved yet", async () => {
    const { user, calls } = openPage();
    await sheetList();
    await user.click(line("Kiara Gupta").getByRole("radio", { name: "Absent" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await user.click(line("Aarav Mishra").getByRole("radio", { name: "Leave" }));
    await user.click(line("Aarav Mishra").getByRole("button", { name: "Add leave dates" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Add leave" }));
    await user.click(dialog.getByRole("button", { name: /Choose a reason for the leave/ }));
    await user.click(await screen.findByRole("option", { name: "Out of town" }));
    await user.click(dialog.getByRole("button", { name: "Save leave" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "POST", path: "/classroom/leaves/record", body: { studentId: "p1", fromDate: today, toDate: today, reason: "Out of town" } });
    // The sheet is read again; what was marked and not saved is still there.
    await waitFor(() => expect(calls.filter((c) => c.path === "/classroom/attendance" && c.method === "GET").length).toBeGreaterThan(1));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(line("Kiara Gupta").getByRole("radio", { name: "Absent" })).toBeChecked();
    expect(line("Aarav Mishra").getByRole("radio", { name: "Leave" })).toBeChecked();
  });

  it("asks why before a leave is saved", async () => {
    const { user, calls } = openPage();
    await sheetList();
    await user.click(screen.getByRole("button", { name: "Add leave" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Add leave" }));
    await user.click(dialog.getByRole("button", { name: "Save leave" }));
    expect(dialog.getByText("Choose the student")).toBeInTheDocument();
    expect(dialog.getByText("Write why the child will not come")).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
  });

  it("takes away a leave the school entered; one a parent asked for has no such button", async () => {
    const { user, calls } = openPage();
    await sheetList();
    expect(line("Kiara Gupta").queryByRole("button", { name: /Remove leave/ })).not.toBeInTheDocument();
    await user.click(line("Diya Jain").getByRole("button", { name: "Remove leave of Diya Jain" }));
    // Asked first.
    const dialog = within(await screen.findByRole("dialog", { name: "Remove this leave?" }));
    expect(writes(calls)).toHaveLength(0);
    await user.click(dialog.getByRole("button", { name: "Remove leave" }));
    await waitFor(() => expect(writes(calls).map((c) => c.path)).toEqual(["/classroom/leaves/l1/remove"]));
  });

  it("a helper who may only look at leave sees it, with nothing to enter or take away", async () => {
    openPage({ "GET /classroom/attendance": () => ({ ...SHEET, canRecordLeave: undefined, students: SHEET.students.map((s) => (s.leave ? { ...s, leave: { ...s.leave, removable: false } } : s)), upcomingLeaves: [] }) }, [{ ...NURSERY, isClassTeacher: false, isHelper: true }]);
    await sheetList();
    expect(line("Diya Jain").getByText(/Family wedding/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add leave" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Remove leave/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save attendance" })).toBeInTheDocument();
  });

  it("a teacher with two classes chooses; one with none is told", async () => {
    const { user, calls } = openPage({}, [NURSERY, { classId: "c2", sectionId: null, label: "LKG", isClassTeacher: false, isHelper: true, subjects: [] }, { classId: "c3", sectionId: null, label: "UKG", isClassTeacher: false, subjects: [] }]);
    await sheetList();
    // A class they only teach in is not one to take attendance of.
    expect(within(screen.getByRole("tablist", { name: "My classes" })).getAllByRole("tab").map((t) => t.textContent)).toEqual(["Nursery - A", "LKG"]);
    await user.click(screen.getByRole("tab", { name: "LKG" }));
    await waitFor(() => expect(calls.filter((c) => c.path === "/classroom/attendance").at(-1)?.query).toBe(`?classId=c2&sectionId=none&date=${today}`));
  });

  it("names the teacher at the top: the Class teacher, or the Mother teacher where the week is kept that way", async () => {
    const head = { id: "t1", name: "Vivek Jain" };
    openPage({ "GET /classroom/attendance": () => ({ ...SHEET, classTeacher: head }) });
    await sheetList();
    expect(screen.getByText("Class teacher: Vivek Jain")).toBeInTheDocument();
    cleanup();
    for (const slice of allApiSlices) store.dispatch(slice.util.resetApiState());
    openPage({ "GET /classroom/attendance": () => ({ ...SHEET, classTeacher: head, motherWay: true }) });
    await sheetList();
    expect(screen.getByText("Mother teacher: Vivek Jain")).toBeInTheDocument();
    expect(screen.queryByText("Class teacher: Vivek Jain")).not.toBeInTheDocument();
  });

  it("says so when no class is theirs", async () => {
    openPage({}, []);
    expect(await screen.findByText("No class is given to you yet")).toBeInTheDocument();
  });
});

describe("the Attendance page: the class's teachers", () => {
  const TEACHERS: MyClassTeachersAttendance = {
    classId: "c1",
    sectionId: "s1",
    label: "Nursery - A",
    date: today,
    holiday: null,
    teachers: [
      { teacherId: "t2", name: "Savita Pandey", subjects: [], post: "helper_teacher", status: "late", checkedInTime: "08:40", lateByMinutes: 10 },
      { teacherId: "t4", name: "Hemant Soni", subjects: ["Art", "Hindi"], post: null, status: "absent", checkedInTime: null, lateByMinutes: null },
      { teacherId: "t5", name: "Neha Jain", subjects: ["Music"], post: null, status: "present", checkedInTime: "08:05", lateByMinutes: 0 },
    ],
  };
  const teachersApi = { "GET /classroom/my-class/teachers-attendance": () => TEACHERS };

  it("shows on a second tab when each teacher came, who is late and who is absent, read when the tab is opened", async () => {
    const { user, calls } = openPage(teachersApi);
    await sheetList();
    expect(calls.map((c) => c.path)).not.toContain("/classroom/my-class/teachers-attendance");
    await user.click(screen.getByRole("tab", { name: "Teachers" }));
    const table = within(await screen.findByRole("table", { name: "Teachers of the class" }));
    const savita = table.getByRole("row", { name: /Savita Pandey/ });
    for (const text of ["Helper teacher", "Late", "8:40 AM", "10 min late"]) expect(savita).toHaveTextContent(text);
    expect(table.getByRole("row", { name: /Hemant Soni/ })).toHaveTextContent("Art, Hindi");
    expect(table.getByRole("row", { name: /Hemant Soni/ })).toHaveTextContent("Absent");
    expect(table.getByRole("row", { name: /Neha Jain/ })).toHaveTextContent("8:05 AM");
    expect(calls.at(-1)).toMatchObject({ path: "/classroom/my-class/teachers-attendance", query: `?classId=c1&sectionId=s1&date=${today}` });
    // Looking only.
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Save/ })).not.toBeInTheDocument();
  });

  it("is not offered for a class only lent to them for today", async () => {
    openPage(teachersApi, [{ ...NURSERY, isClassTeacher: false, coversToday: true }]);
    await sheetList();
    expect(screen.queryByRole("tab", { name: "Teachers" })).not.toBeInTheDocument();
  });

  it("says so when the class has no other teacher", async () => {
    openPage({ "GET /classroom/my-class/teachers-attendance": () => ({ ...TEACHERS, teachers: [] }) }, [NURSERY], "/class-attendance?view=teachers");
    expect(await screen.findByText("No other teacher is given to this class yet")).toBeInTheDocument();
  });
});

/** A day saved before a child joined the class (found in the real app, 2026-12-03): that child has no mark and must not read as saved Present. */
describe("a child with no mark on a saved day", () => {
  const SAVED: AttendanceSheet = {
    ...SHEET,
    saved: true,
    markedBy: { name: "Vivek Jain", role: "teacher" },
    counts: { present: 1, absent: 0, late: 0, half_day: 0, leave: 0 },
    students: [child("p1", "Aarav Mishra", 1), child("p4", "Zoya Khan", 2, { unmarked: true })],
    upcomingLeaves: [],
  };

  it("is pointed out to the class teacher, who changes the day to mark them", async () => {
    const { user } = openPage({ "GET /classroom/attendance": () => SAVED });
    await sheetList();
    expect(screen.getByText("1 student is not marked yet")).toBeInTheDocument();
    expect(line("Zoya Khan").getByText("Not marked")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Change attendance" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Change attendance?" })).getByRole("button", { name: "Change" }));
    expect(line("Zoya Khan").getByRole("radio", { name: "Present" })).toBeChecked();
  });

  it("reads Not marked to whoever only looks, and is not counted", async () => {
    signInAs("school_admin");
    fakeApi({ "GET /classroom/attendance": () => SAVED });
    render(
      <Provider store={store}>
        <ToastProvider>
          <AttendancePanel classId="c1" sectionId="s1" />
        </ToastProvider>
      </Provider>
    );
    await sheetList();
    expect(line("Zoya Khan").getByText("Not marked")).toBeInTheDocument();
    for (const radio of line("Zoya Khan").getAllByRole("radio")) expect(radio).not.toBeChecked();
    expect(line("Aarav Mishra").getByRole("radio", { name: "Present" })).toBeChecked();
    expect(chip("Present (1)")).toBeInTheDocument();
    expect(chip("All (2)")).toBeInTheDocument();
  });
});

/** As in the app (2026-12-10, the owner): the whole class is saved after one more look, and a saved day is changed only after saying so. */
describe("saving and changing the day", () => {
  const SAVED: AttendanceSheet = { ...SHEET, saved: true, markedBy: { name: "Vivek Jain", role: "teacher" }, students: [child("p1", "Aarav Mishra", 1, { status: "absent", reason: "Fever" }), ...SHEET.students.slice(1)] };
  const radio = (name: string, mark: string) => line(name).getByRole("radio", { name: mark });
  const press = (name: string) => screen.getByRole("button", { name });

  it("Save attendance asks with the counts; Cancel sends nothing", async () => {
    const { user, calls } = openPage();
    await sheetList();
    await user.click(radio("Aarav Mishra", "Absent"));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await user.click(press("Save attendance"));
    const ask = await screen.findByRole("dialog", { name: "Are you sure?" });
    expect(ask).toHaveTextContent("1 present, 1 absent, 0 late, 1 on leave");
    await user.click(within(ask).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(writes(calls)).toHaveLength(0);
    expect(radio("Aarav Mishra", "Absent")).toBeChecked();
  });

  it("a saved day is only read: no mark to tap and nothing to save", async () => {
    openPage({ "GET /classroom/attendance": () => SAVED });
    await sheetList();
    expect(radio("Aarav Mishra", "Absent")).toBeChecked();
    expect(radio("Aarav Mishra", "Present")).toBeDisabled();
    expect(line("Aarav Mishra").getByText("Fever")).toBeInTheDocument();
    for (const name of ["Save attendance", "Mark all present", "Reset", "Add leave", "Remove leave of Diya Jain"]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    expect(press("Change attendance")).toBeInTheDocument();
  });

  it("Change attendance asks first; Cancel while changing drops the taps", async () => {
    const { user, calls } = openPage({ "GET /classroom/attendance": () => SAVED });
    await sheetList();
    await user.click(press("Change attendance"));
    const ask = await screen.findByRole("dialog", { name: "Change attendance?" });
    expect(ask).toHaveTextContent("already saved");
    await user.click(within(ask).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(radio("Aarav Mishra", "Present")).toBeDisabled();

    await user.click(press("Change attendance"));
    await user.click(within(await screen.findByRole("dialog", { name: "Change attendance?" })).getByRole("button", { name: "Change" }));
    await user.click(radio("Aarav Mishra", "Present"));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await user.click(press("Cancel"));
    expect(radio("Aarav Mishra", "Absent")).toBeChecked();
    expect(radio("Aarav Mishra", "Present")).toBeDisabled();
    expect(writes(calls)).toHaveLength(0);
  });

  it("after the change is saved the day is read only again", async () => {
    const changed = { ...SAVED, students: [child("p1", "Aarav Mishra", 1), ...SHEET.students.slice(1)] };
    let kept: AttendanceSheet = SAVED;
    const { user, calls } = openPage({ "GET /classroom/attendance": () => kept, "PUT /classroom/attendance": () => (kept = changed) });
    await sheetList();
    await user.click(press("Change attendance"));
    await user.click(within(await screen.findByRole("dialog", { name: "Change attendance?" })).getByRole("button", { name: "Change" }));
    await user.click(radio("Aarav Mishra", "Present"));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await user.click(press("Save attendance"));
    await user.click(within(await screen.findByRole("dialog", { name: "Are you sure?" })).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    const done = await screen.findByRole("dialog", { name: "Attendance saved" });
    await user.click(within(done).getAllByRole("button").at(-1)!);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(radio("Aarav Mishra", "Present")).toBeChecked());
    expect(radio("Aarav Mishra", "Absent")).toBeDisabled();
    expect(press("Change attendance")).toBeInTheDocument();
  });
});

describe("half day, and late (2026-12-18)", () => {
  const save = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole("button", { name: "Save attendance" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Are you sure?" })).getByRole("button", { name: "Save" }));
  };

  it("lights P beside L for a child who came late", async () => {
    const { user } = openPage();
    await sheetList();
    await user.click(line("Aarav Mishra").getByRole("radio", { name: "Late" }));
    const lit = (name: string) => line("Aarav Mishra").getByTitle(name).className;
    expect(lit("L = Late")).toContain("bg-warning");
    expect(lit("P = Present")).toContain("bg-success");
    expect(line("Aarav Mishra").getByRole("radio", { name: "Late" })).toBeChecked();
  });

  it("H asks for the periods the child was there, and will not save without them", async () => {
    const { user, calls } = openPage();
    await sheetList();
    await user.click(line("Aarav Mishra").getByRole("radio", { name: "Half day" }));
    expect(chip("Half day (1)")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save attendance" }));
    expect(await screen.findByRole("dialog", { name: "Attendance not saved" })).toHaveTextContent("Choose how many periods Aarav Mishra was there.");
    expect(writes(calls)).toHaveLength(0);
    await user.click(within(screen.getByRole("dialog", { name: "Attendance not saved" })).getAllByRole("button")[0]);
    await user.click(line("Aarav Mishra").getByRole("button", { name: /Periods of Aarav Mishra/ }));
    await user.click(await screen.findByRole("option", { name: "4 periods" }));
    await save(user);
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect((writes(calls)[0].body as { marks: object[] }).marks[0]).toEqual({ studentId: "p1", status: "half_day", periods: 4 });
  });
});
