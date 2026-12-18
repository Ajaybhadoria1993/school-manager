import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { NAV_ITEMS, navVisible } from "../../../components/layout/nav-config";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { AuthUser, MyClassAttendance, MyClassRef, MyClassRoster, MyClassStudent, StudentRow } from "../../../types";
import { todayInIndia } from "../../../utils/students";
import MyClassPage from "../MyClassPage";

/** My class (2026-12-03): every class a teacher holds or teaches, chosen from a filter, with its students and who came (to look at). */

const today = todayInIndia();
const row = (id: string, name: string, gender: "Male" | "Female", rollNumber: number | null, mobile: string | null = "9041700001"): StudentRow => ({
  id,
  firstName: name.split(" ")[0],
  lastName: name.split(" ")[1],
  name,
  gender,
  admissionNumber: `ADM-${id}`,
  dateOfBirth: "2022-05-14",
  admissionDate: "2026-04-01",
  status: "active",
  place: { enrolmentId: `e-${id}`, classId: "c1", className: "Nursery", sectionId: "s1", sectionName: "A", sectionCount: 1, rollNumber },
  primaryGuardian: { id: `g-${id}`, name: `${name.split(" ")[1]} Papa`, relation: "Father", mobile },
});

const NURSERY_REF: MyClassRef = { classId: "c1", sectionId: "s1", label: "Nursery - A", post: "mother_teacher", subjects: ["Hindi"] };
const FIVE_REF: MyClassRef = { classId: "c5", sectionId: null, label: "Class 5", post: null, subjects: ["English"] };
const LKG_REF: MyClassRef = { classId: "c2", sectionId: null, label: "LKG", post: "helper_teacher", subjects: [] };

const NURSERY: MyClassRoster = {
  ...NURSERY_REF,
  takesAttendance: true,
  classTeacher: { id: "t1", name: "Vivek Jain" },
  helper: { id: "t2", name: "Savita Pandey" },
  students: [row("p1", "Aarav Mishra", "Male", 4), row("p2", "Aarohi Singh", "Female", null)],
};
const FIVE: MyClassRoster = { ...FIVE_REF, classTeacher: { id: "t3", name: "Anil Jain" }, helper: null, students: [row("p5", "Riya Sharma", "Female", 1, null)] };
const LKG: MyClassRoster = { ...LKG_REF, classTeacher: { id: "t3", name: "Anil Jain" }, helper: null, students: [row("p3", "Diya Jain", "Female", null)] };

const DETAIL: MyClassStudent = {
  ...row("p1", "Aarav Mishra", "Male", 4),
  bloodGroup: "B+",
  address: { line1: "10 Civil Lines", line2: "Near City Park", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
  emergencyMobile: "9041709999",
  medicalNotes: "Peanut allergy",
  guardians: [
    { name: "Rajesh Mishra", relation: "Father", isPrimary: true, mobile: "9041700001", alternateMobile: null, occupation: "Business" },
    { name: "Sunita Mishra", relation: "Mother", isPrimary: false, mobile: "9041700002", alternateMobile: null, occupation: "Homemaker" },
  ],
};
// What a teacher who only teaches there is sent: names, nothing to call or visit.
const BASIC: MyClassStudent = {
  ...row("p5", "Riya Sharma", "Female", 1, null),
  guardians: [
    { name: "Mohan Sharma", relation: "Father", isPrimary: true },
    { name: "Neha Sharma", relation: "Mother", isPrimary: false },
  ],
};

const CAME: MyClassAttendance = {
  classId: "c1",
  sectionId: "s1",
  label: "Nursery - A",
  date: today,
  holiday: null,
  saved: true,
  counts: { present: 1, absent: 1, late: 0, half_day: 0, leave: 0 },
  total: 2,
  students: [
    { id: "p1", name: "Aarav Mishra", admissionNumber: "ADM-p1", rollNumber: 4, status: "present" },
    { id: "p2", name: "Aarohi Singh", admissionNumber: "ADM-p2", rollNumber: null, status: "absent" },
  ],
};

const NOBODY_MARKED: MyClassAttendance = { ...CAME, saved: false, counts: { present: 0, absent: 0, late: 0, half_day: 0, leave: 0 }, students: CAME.students.map((s) => ({ ...s, status: null })) };

const ROSTERS: Record<string, MyClassRoster> = { c1: NURSERY, c5: FIVE, c2: LKG };

function openPage(mine: MyClassRef[], { at = "/my-class", extra = {} as Record<string, Handler> } = {}) {
  signInAs("teacher", ["timetable.view"], mine.some((c) => c.post) ? { holdsClass: true } : {});
  const calls = fakeApi({
    "GET /classroom/my-class": (_body, query) => ({ classes: mine, open: mine.length === 0 ? null : ROSTERS[query.get("classId") ?? mine[0].classId] }),
    "GET /classroom/my-class/students/p1": () => DETAIL,
    "GET /classroom/my-class/students/p5": () => BASIC,
    "GET /classroom/my-class/attendance": () => CAME,
    ...extra,
  });
  const router = createMemoryRouter([{ path: "/my-class", element: <MyClassPage /> }], { initialEntries: [at] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { calls, router, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  signOut();
  for (const slice of allApiSlices) store.dispatch(slice.util.resetApiState());
});

const table = () => within(screen.getByRole("table", { name: "Students" }));
const paths = (calls: { method: string; path: string }[]) => calls.map((c) => `${c.method} ${c.path}`);
const chooseClass = async (user: ReturnType<typeof userEvent.setup>, label: string) => {
  await user.click(screen.getByRole("button", { name: /Choose a class/ }));
  await user.click(await screen.findByRole("option", { name: new RegExp(`^${label}`) }));
};

describe("My class", () => {
  it("names the class and its teachers, counts it and shows the students as the school's Students page does, with one request", async () => {
    const { calls } = openPage([NURSERY_REF]);
    expect(await screen.findByRole("heading", { name: "Nursery - A" })).toBeInTheDocument();
    expect(screen.getByText("Mother teacher: Vivek Jain")).toBeInTheDocument();
    expect(screen.getByText("Helper teacher: Savita Pandey")).toBeInTheDocument();
    const glance = within(screen.getByRole("region", { name: "My class at a glance" }));
    for (const label of ["Students", "Boys", "Girls"]) expect(glance.getByText(label)).toBeInTheDocument();
    for (const heading of ["Student", "Class and section", "Primary parent", "Admitted"]) expect(table().getByRole("columnheader", { name: heading })).toBeInTheDocument();
    const first = table().getByRole("row", { name: /Aarav Mishra/ });
    expect(first).toHaveTextContent("ADM-p1");
    expect(first).toHaveTextContent("Roll 4");
    expect(first).toHaveTextContent("Mishra Papa");
    // One class: nothing to choose. Students and Attendance are its two views.
    expect(screen.queryByRole("button", { name: /Choose a class/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Students", "Attendance"]);
    expect(paths(calls)).toEqual(["GET /classroom/my-class"]);
  });

  it("writes the class's name in the list and in a student's window: no section letter when the class has one section", async () => {
    const one: MyClassRef = { ...NURSERY_REF, label: "Nursery" };
    const { user } = openPage([one], { extra: { "GET /classroom/my-class": () => ({ classes: [one], open: { ...NURSERY, label: "Nursery" } }) } });
    const first = within(await screen.findByRole("table", { name: "Students" })).getByRole("row", { name: /Aarav Mishra/ });
    expect(first).toHaveTextContent("Nursery");
    expect(first).not.toHaveTextContent("Nursery - A");
    await user.click(within(first).getByRole("button", { name: "Aarav Mishra, ADM-p1, Nursery" }));
    const window = await screen.findByRole("dialog", { name: "Aarav Mishra" });
    expect(within(window).getByText("Nursery · Roll 4")).toBeInTheDocument();
  });

  it("filters between every class the teacher holds or teaches, their own first, and says what they are there", async () => {
    const { user, calls } = openPage([NURSERY_REF, FIVE_REF]);
    await screen.findByRole("heading", { name: "Nursery - A" });
    await chooseClass(user, "Class 5");
    expect(await screen.findByRole("heading", { name: "Class 5" })).toBeInTheDocument();
    await waitFor(() => expect(within(screen.getByRole("list", { name: "You teach" })).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["English"]));
    expect(screen.getByText("Class teacher: Anil Jain")).toBeInTheDocument();
    expect(table().getByText("Riya Sharma")).toBeInTheDocument();
    // Not their class: no phone in the list.
    expect(table().getByRole("row", { name: /Riya Sharma/ })).not.toHaveTextContent("90417");
    expect(calls.at(-1)?.query).toBe("?classId=c5&sectionId=none");
    expect(calls).toHaveLength(2);
  });

  it("tells a helper the Mother teacher of a class kept that way", async () => {
    openPage([LKG_REF], { extra: { "GET /classroom/my-class": () => ({ classes: [LKG_REF], open: { ...LKG, motherWay: true } }) } });
    expect(await screen.findByText("Mother teacher: Anil Jain")).toBeInTheDocument();
    expect(screen.queryByText("Class teacher: Anil Jain")).not.toBeInTheDocument();
  });

  it("a card of Boys or Girls shows only them, the Students card everyone, and the list says how many of the class are shown", async () => {
    const { user, calls } = openPage([NURSERY_REF]);
    await screen.findByRole("table", { name: "Students" });
    const glance = within(screen.getByRole("region", { name: "My class at a glance" }));
    expect(screen.getByText("Showing 2 of 2 students")).toBeInTheDocument();
    expect(glance.getByRole("button", { name: /^Students/ })).toHaveAttribute("aria-pressed", "true");
    await user.click(glance.getByRole("button", { name: /^Girls/ }));
    expect(glance.getByRole("button", { name: /^Girls/ })).toHaveAttribute("aria-pressed", "true");
    expect(table().queryByText("Aarav Mishra")).not.toBeInTheDocument();
    expect(table().getByText("Aarohi Singh")).toBeInTheDocument();
    expect(screen.getByText("Showing 1 of 2 students")).toBeInTheDocument();
    await user.click(glance.getByRole("button", { name: /^Students/ }));
    expect(table().getByText("Aarav Mishra")).toBeInTheDocument();
    // The list in hand is filtered: nothing more is asked.
    expect(calls).toHaveLength(1);
  });

  it("a parent's number can be rung from the list without opening the student", async () => {
    const { user } = openPage([NURSERY_REF]);
    await screen.findByRole("table", { name: "Students" });
    const call = table().getAllByRole("link", { name: /90417/ })[0];
    expect(call).toHaveAttribute("href", "tel:9041700001");
    await user.click(call);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("a search finds a student by name or admission number", async () => {
    const { user } = openPage([NURSERY_REF]);
    await screen.findByRole("table", { name: "Students" });
    await user.type(screen.getByRole("textbox", { name: "Search my class" }), "aarohi");
    expect(table().queryByText("Aarav Mishra")).not.toBeInTheDocument();
    expect(table().getByText("Aarohi Singh")).toBeInTheDocument();
    await user.clear(screen.getByRole("textbox", { name: "Search my class" }));
    await user.type(screen.getByRole("textbox", { name: "Search my class" }), "ADM-p1");
    expect(table().getByText("Aarav Mishra")).toBeInTheDocument();
    await user.clear(screen.getByRole("textbox", { name: "Search my class" }));
    await user.type(screen.getByRole("textbox", { name: "Search my class" }), "zzz");
    expect(screen.getByText("Nobody matches")).toBeInTheDocument();
  });

  it("a click opens that student's details in a window, all of them for their own class", async () => {
    const { calls, router, user } = openPage([NURSERY_REF]);
    await screen.findByRole("table", { name: "Students" });
    await user.click(table().getByRole("button", { name: /Aarav Mishra/ }));
    const dialog = await screen.findByRole("dialog", { name: "Aarav Mishra" });
    await waitFor(() => expect(dialog).toHaveTextContent("Sunita Mishra"));
    for (const text of ["B+", "10 Civil Lines", "Rajesh Mishra", "Peanut allergy"]) expect(dialog).toHaveTextContent(text);
    expect(router.state.location.pathname).toBe("/my-class");
    expect(paths(calls)).toEqual(["GET /classroom/my-class", "GET /classroom/my-class/students/p1"]);
  });

  it("opens the student named in the address (a result of the search on the teacher's home), and closing it leaves them out of the address", async () => {
    const { router, user } = openPage([NURSERY_REF], { at: "/my-class?class=c1:&student=p1" });
    const dialog = await screen.findByRole("dialog", { name: "Aarav Mishra" });
    await user.click(within(dialog).getAllByRole("button", { name: /Close/ })[0]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(router.state.location.search).not.toContain("student");
  });

  it("shows only the names and parents of a student of a class they just teach, with no empty line for what they may not see", async () => {
    const { user } = openPage([FIVE_REF]);
    await screen.findByRole("table", { name: "Students" });
    await user.click(table().getByRole("button", { name: /Riya Sharma/ }));
    const dialog = await screen.findByRole("dialog", { name: "Riya Sharma" });
    await waitFor(() => expect(dialog).toHaveTextContent("Neha Sharma"));
    for (const text of ["ADM-p5", "Roll 1", "Date of birth", "Female", "Mohan Sharma", "Mother"]) expect(dialog).toHaveTextContent(text);
    for (const text of ["Blood group", "Address", "Emergency mobile", "Medical notes", "Not given"]) expect(dialog).not.toHaveTextContent(text);
  });

  it("says so when no class is theirs", async () => {
    openPage([]);
    expect(await screen.findByText("No class is given to you yet")).toBeInTheDocument();
  });
});

describe("My class: who came", () => {
  const list = async () => within(await screen.findByRole("table", { name: "Who came" }));

  it("shows the day's marks to look at, asked for only when the tab is opened, with a way to take it for their own class", async () => {
    const { user, calls } = openPage([NURSERY_REF]);
    await screen.findByRole("table", { name: "Students" });
    await user.click(screen.getByRole("tab", { name: "Attendance" }));
    const came = await list();
    expect(came.getByRole("row", { name: /Aarav Mishra/ })).toHaveTextContent("Present");
    expect(came.getByRole("row", { name: /Aarohi Singh/ })).toHaveTextContent("Absent");
    expect(calls.at(-1)).toMatchObject({ path: "/classroom/my-class/attendance", query: `?classId=c1&sectionId=s1&date=${today}` });
    const glance = within(screen.getByRole("region", { name: "Attendance of the day" }));
    expect(glance.getByText("Present: 1")).toBeInTheDocument();
    expect(glance.getByText("Absent: 1")).toBeInTheDocument();
    // Nothing to change here.
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Save/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Take attendance" })).toHaveAttribute("href", "/class-attendance?class=c1:s1");
  });

  it("any earlier day can be opened; a day not taken says so, and a class they only teach has nothing to take", async () => {
    const { user, calls } = openPage([FIVE_REF], {
      at: "/my-class?view=attendance",
      extra: { "GET /classroom/my-class/attendance": () => ({ ...NOBODY_MARKED, label: "Class 5" }) },
    });
    expect(await screen.findByText("Attendance is not taken for this day yet")).toBeInTheDocument();
    expect((await list()).getAllByText("Not marked")).toHaveLength(2);
    expect(screen.queryByRole("link", { name: "Take attendance" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next day" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Previous day" }));
    await waitFor(() => expect(calls.filter((c) => c.path === "/classroom/my-class/attendance")).toHaveLength(2));
  });

  it("says holiday or school closed instead of a list", async () => {
    openPage([NURSERY_REF], { at: "/my-class?view=attendance", extra: { "GET /classroom/my-class/attendance": () => ({ ...NOBODY_MARKED, holiday: { title: "Diwali" } }) } });
    expect(await screen.findByText("Holiday: Diwali")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Who came" })).not.toBeInTheDocument();
    cleanup();
    for (const slice of allApiSlices) store.dispatch(slice.util.resetApiState());
    openPage([NURSERY_REF], { at: "/my-class?view=attendance", extra: { "GET /classroom/my-class/attendance": () => ({ ...NOBODY_MARKED, closed: true }) } });
    expect(await screen.findByText("The school is closed on this day")).toBeInTheDocument();
  });
});

describe("My class and Attendance in the menu", () => {
  const menu = (user: Partial<AuthUser>) => NAV_ITEMS.filter((i) => navVisible(i, { role: "teacher", permissions: [], ...user } as AuthUser)).map((i) => i.label);

  it("gives every teacher My class; Attendance only to one who holds a class; Time table to one who may see timetables", () => {
    expect(menu({ holdsClass: true, permissions: ["timetable.view"] }).slice(0, 4)).toEqual(["Dashboard", "My class", "Attendance", "Time table"]);
    expect(menu({ permissions: ["timetable.view"] }).slice(0, 3)).toEqual(["Dashboard", "My class", "Time table"]);
    expect(menu({})).toContain("My class");
    expect(menu({})).not.toContain("Attendance");
    expect(menu({})).not.toContain("Time table");
    expect(menu({ role: "school_admin", holdsClass: true })).not.toContain("My class");
  });
});
