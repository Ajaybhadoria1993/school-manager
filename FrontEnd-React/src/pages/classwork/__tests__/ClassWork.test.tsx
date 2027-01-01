import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { sessionStarted, signedOut } from "../../../redux/slices/authSlice";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import type { AttendanceSheet, MyClass, UserRole } from "../../../types";
import { todayInIndia } from "../../../utils/students";
import { addDays } from "../../../utils/calendar";
import DashboardPage from "../../dashboard/Dashboard";
import ClassWorkPage from "../ClassWorkPage";

/** A teacher's classes and a class's work (docs/parent-teacher-flow.md): phase 3, attendance in one Save. */

const FIVE_A: MyClass = { classId: "c5", sectionId: "c5-A", label: "Class 5 - A", isClassTeacher: true, subjects: [{ id: "maths", name: "Mathematics" }] };
const today = todayInIndia();
const SHEET: AttendanceSheet = {
  classId: "c5",
  sectionId: "c5-A",
  label: "Class 5 - A",
  date: today,
  holiday: null,
  saved: false,
  markedBy: null,
  counts: { present: 1, absent: 0, late: 0, half_day: 0, leave: 1 },
  students: [
    { id: "s1", name: "Asha Verma", admissionNumber: "ADM-1", rollNumber: 1, status: "present", reason: null },
    { id: "s2", name: "Kabir Rao", admissionNumber: "ADM-2", rollNumber: 2, status: "leave", reason: null },
  ],
};

function openPage(path: string, role: UserRole = "teacher", extra: Record<string, Handler> = {}) {
  store.dispatch(
    sessionStarted({
      user: { id: "u1", name: "Meena Singh", email: null, username: "meena", role, tenantId: "t1", emailVerifiedAt: null },
      tenant: { id: "t1", name: "Sunrise Public School", approvalStatus: "approved", isActive: true },
    } as never)
  );
  const calls = fakeApi({
    "GET /classroom/my-classes": () => ({ items: [FIVE_A] }),
    "GET /staff/teachers/me": () => new Response(JSON.stringify({ success: false, message: "Not found" }), { status: 404, headers: { "Content-Type": "application/json" } }),
    "GET /subjects": () => ({ items: [] }),
    "GET /classroom/attendance": () => SHEET,
    "PUT /classroom/attendance": (body) => {
      const marks = (body as { marks: { studentId: string; status: string }[] }).marks;
      const students = SHEET.students.map((st) => ({ ...st, status: (marks.find((m) => m.studentId === st.id)?.status ?? "present") as AttendanceSheet["students"][number]["status"] }));
      const count = (s: string) => students.filter((st) => st.status === s).length;
      return { ...SHEET, saved: true, markedBy: { name: "Meena Singh", role: "teacher" }, students, counts: { present: count("present"), absent: count("absent"), late: count("late"), leave: count("leave") } };
    },
    ...extra,
  });
  const router = createMemoryRouter(
    [
      { path: "/dashboard", element: <DashboardPage /> },
      { path: "/class-work/:classId", element: <ClassWorkPage /> },
    ],
    { initialEntries: [path] }
  );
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
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  store.dispatch(signedOut());
  vi.unstubAllGlobals();
});

const puts = (calls: Call[]) => calls.filter((c) => c.method === "PUT");

/** Press Change attendance on a saved day and say yes. */
async function changeSaved(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "Change attendance" }));
  await user.click(within(await screen.findByRole("dialog", { name: "Change attendance?" })).getByRole("button", { name: "Change" }));
}

describe("a teacher's home", () => {
  it("lists My classes: each class, whether they are its class teacher, and their subjects; a class opens its work", async () => {
    const { user, router } = openPage("/dashboard");
    const list = await screen.findByRole("list", { name: "My classes" });
    const item = within(list).getByRole("link", { name: /Class 5 - A/ });
    expect(item).toHaveTextContent("Class teacher");
    expect(item).toHaveTextContent("Mathematics");
    await user.click(item);
    expect(router.state.location.pathname).toBe("/class-work/c5");
    expect(router.state.location.search).toBe("?section=c5-A");
  });
});

describe("the class teacher's Attendance tab is the day's sheet, with the day picked on top (2026-12-01)", () => {
  const yesterday = addDays(today, -1);
  const days = (calls: Call[]) => calls.filter((c) => c.method === "GET" && c.path === "/classroom/attendance").map((c) => new URLSearchParams(c.query).get("date"));

  it("has no week register above it: one filter, the day with its arrows, and then the sheet", async () => {
    const { calls } = openPage("/class-work/c5?section=c5-A");
    const list = await screen.findByRole("list", { name: "Attendance" });
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Filters" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Mark attendance" })).not.toBeInTheDocument();
    expect(calls.some((c) => c.path === "/classroom/attendance/register")).toBe(false);
    const filter = screen.getByRole("search", { name: "Choose the day" });
    expect(within(filter).getByRole("button", { name: "Previous day" })).toBeEnabled();
    // No day after today can be taken.
    expect(within(filter).getByRole("button", { name: "Next day" })).toBeDisabled();
    // The filter comes before the sheet.
    expect(filter.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // It stands on the page itself, in no card.
    expect(filter.className).not.toMatch(/bg-surface|shadow|border/);
  });

  it("the left arrow opens the day before, and Today comes back", async () => {
    const { calls, user } = openPage("/class-work/c5?section=c5-A");
    await screen.findByRole("list", { name: "Attendance" });
    expect(screen.queryByRole("button", { name: "Today" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Previous day" }));
    await waitFor(() => expect(days(calls)).toContain(yesterday));
    await user.click(screen.getByRole("button", { name: "Today" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Today" })).not.toBeInTheDocument());
  });

  it("a day not saved yet says so beside Save; a saved one says who saved it", async () => {
    openPage("/class-work/c5?section=c5-A");
    const summary = () => within(screen.getByRole("region", { name: "Summary of the day" }));
    await screen.findByRole("list", { name: "Attendance" });
    expect(summary().getByText("Not saved yet")).toBeInTheDocument();
    cleanup();
    for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
    openPage("/class-work/c5?section=c5-A", "teacher", { "GET /classroom/attendance": () => ({ ...SHEET, saved: true, markedBy: { name: "Meena Singh", role: "teacher" } }) });
    await screen.findByRole("list", { name: "Attendance" });
    expect(summary().getByText("Saved by Meena Singh")).toBeInTheDocument();
    expect(summary().queryByText("Not saved yet")).not.toBeInTheDocument();
  });

  it("a teacher who is not the class teacher has no attendance here", async () => {
    openPage("/class-work/c5?section=c5-A", "teacher", { "GET /classroom/my-classes": () => ({ items: [{ ...FIVE_A, isClassTeacher: false }] }) });
    await screen.findByRole("heading", { name: "Class 5 - A", level: 1 });
    expect(screen.queryByRole("search", { name: "Choose the day" })).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Attendance" })).not.toBeInTheDocument();
  });
});

describe("a class's attendance", () => {
  it("opens on today: every child with their mark (approved leave already Leave)", async () => {
    const { calls } = openPage("/class-work/c5?section=c5-A");
    expect(await screen.findByRole("heading", { name: "Class 5 - A", level: 1 })).toBeInTheDocument();
    const list = await screen.findByRole("list", { name: "Attendance" });
    expect(within(within(list).getByRole("listitem", { name: "Asha Verma" })).getByRole("radio", { name: "Present" })).toBeChecked();
    expect(within(within(list).getByRole("listitem", { name: "Kabir Rao" })).getByRole("radio", { name: "Leave" })).toBeChecked();
    expect(calls.find((c) => c.path === "/classroom/attendance")?.query).toBe(`?classId=c5&sectionId=c5-A&date=${today}`);
  });

  it("one click makes a child Absent, one Save keeps the day, and a window says how many were present", async () => {
    const { calls, user } = openPage("/class-work/c5?section=c5-A");
    const list = await screen.findByRole("list", { name: "Attendance" });
    await user.click(within(within(list).getByRole("listitem", { name: "Asha Verma" })).getByRole("radio", { name: "Absent" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await user.click(screen.getByRole("button", { name: "Save attendance" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Are you sure?" })).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect(puts(calls)[0].body).toEqual({
      classId: "c5",
      sectionId: "c5-A",
      date: today,
      marks: [
        { studentId: "s1", status: "absent" },
        { studentId: "s2", status: "leave" },
      ],
    });
    const done = await screen.findByRole("dialog", { name: "Attendance saved" });
    expect(done).toHaveTextContent("0 present");
    expect(done).toHaveTextContent("1 absent");
    expect(done).toHaveTextContent("1 on leave");
  });

  it("a holiday says so and has nothing to save", async () => {
    openPage("/class-work/c5?section=c5-A", "teacher", { "GET /classroom/attendance": () => ({ ...SHEET, holiday: { title: "Diwali" } }) });
    expect(await screen.findByText("Holiday: Diwali")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save attendance" })).not.toBeInTheDocument();
  });

  it("a teacher who is not the class teacher has no attendance here", async () => {
    openPage("/class-work/c5?section=c5-A", "teacher", { "GET /classroom/my-classes": () => ({ items: [{ ...FIVE_A, isClassTeacher: false }] }) });
    expect(await screen.findByRole("heading", { name: "Class 5 - A", level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Attendance" })).not.toBeInTheDocument();
  });
});

describe("the reason of an absence (2026-11-06)", () => {
  const asha = () => within(screen.getByRole("listitem", { name: "Asha Verma" }));

  it("a child marked Absent or Late gets a Reason box; a child Present has none", async () => {
    const { user } = openPage("/class-work/c5?section=c5-A");
    await screen.findByRole("list", { name: "Attendance" });
    expect(asha().queryByRole("textbox", { name: "Reason for Asha Verma" })).not.toBeInTheDocument();
    await user.click(asha().getByRole("radio", { name: "Absent" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    expect(asha().getByRole("textbox", { name: "Reason for Asha Verma" })).toHaveAttribute("maxlength", "200");
    await user.click(asha().getByRole("radio", { name: "Late" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    expect(asha().getByRole("textbox", { name: "Reason for Asha Verma" })).toBeInTheDocument();
    await user.click(asha().getByRole("radio", { name: "Present" }));
    expect(asha().queryByRole("textbox", { name: "Reason for Asha Verma" })).not.toBeInTheDocument();
  });

  it("the reason is sent with the mark when the day is saved; the children with none send none", async () => {
    const { calls, user } = openPage("/class-work/c5?section=c5-A");
    await screen.findByRole("list", { name: "Attendance" });
    await user.click(asha().getByRole("radio", { name: "Absent" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await user.type(asha().getByRole("textbox", { name: "Reason for Asha Verma" }), "  Fever, doctor's advice ");
    await user.click(screen.getByRole("button", { name: "Save attendance" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Are you sure?" })).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect(puts(calls)[0].body).toEqual({
      classId: "c5",
      sectionId: "c5-A",
      date: today,
      marks: [
        { studentId: "s1", status: "absent", reason: "Fever, doctor's advice" },
        { studentId: "s2", status: "leave" },
      ],
    });
  });

  it("a reason already saved is in the box when the day is opened, and changing the child back to Present drops it", async () => {
    const withReason = { ...SHEET, saved: true, students: [{ ...SHEET.students[0], status: "absent" as const, reason: "Wedding" }, SHEET.students[1]] };
    const { calls, user } = openPage("/class-work/c5?section=c5-A", "teacher", { "GET /classroom/attendance": () => withReason });
    await screen.findByRole("list", { name: "Attendance" });
    await changeSaved(user);
    await waitFor(() => expect(asha().getByRole("textbox", { name: "Reason for Asha Verma" })).toHaveValue("Wedding"));
    await user.click(asha().getByRole("radio", { name: "Present" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await user.click(screen.getByRole("button", { name: "Save attendance" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Are you sure?" })).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect((puts(calls)[0].body as { marks: object[] }).marks[0]).toEqual({ studentId: "s1", status: "present" });
  });

  it("a reason typed and then the child changed to Late keeps what was typed", async () => {
    const { calls, user } = openPage("/class-work/c5?section=c5-A");
    await screen.findByRole("list", { name: "Attendance" });
    await user.click(asha().getByRole("radio", { name: "Absent" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await user.type(asha().getByRole("textbox", { name: "Reason for Asha Verma" }), "Bus");
    await user.click(asha().getByRole("radio", { name: "Late" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await user.click(screen.getByRole("button", { name: "Save attendance" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Are you sure?" })).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect((puts(calls)[0].body as { marks: object[] }).marks[0]).toEqual({ studentId: "s1", status: "late", reason: "Bus" });
  });
});

describe("the marking sheet in the look of the reference pictures (2026-11-22)", () => {
  const row = (name: string) => within(screen.getByRole("listitem", { name }));
  const summary = () => within(screen.getByRole("region", { name: "Summary of the day" }));
  /** "Absent1": the name of a count and its number, as the summary writes them. */
  const countOf = (label: string) => summary().getByText(label).parentElement!.textContent;
  async function open(extra: Record<string, Handler> = {}) {
    const page = openPage("/class-work/c5?section=c5-A", "teacher", extra);
    await screen.findByRole("list", { name: "Attendance" });
    return page;
  }

  it("each child has four short buttons, P, A, L and Lv, and the lit one is a solid colour (the full words are for a screen reader)", async () => {
    await open();
    const asha = row("Asha Verma");
    for (const letter of ["P", "A", "L", "Lv"]) expect(asha.getByText(letter)).toBeInTheDocument();
    expect(asha.getByRole("radio", { name: "Present" }).closest("label")!.className).toContain("bg-success");
    expect(asha.getByRole("radio", { name: "Absent" }).closest("label")!.className).not.toContain("bg-danger");
    expect(row("Kabir Rao").getByRole("radio", { name: "Leave" }).closest("label")!.className).toContain("bg-info");
  });

  it("Today's summary: a ring and the four counts, which follow every click", async () => {
    const { user } = await open();
    expect(summary().getByRole("heading", { name: "Today's summary" })).toBeInTheDocument();
    expect(summary().getByRole("img", { name: "50% came to school" })).toBeInTheDocument();
    expect([countOf("Present"), countOf("Absent"), countOf("Late"), countOf("On leave")]).toEqual(["Present1", "Absent0", "Late0", "On leave1"]);
    await user.click(row("Asha Verma").getByRole("radio", { name: "Absent" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    expect([countOf("Present"), countOf("Absent"), countOf("On leave")]).toEqual(["Present0", "Absent1", "On leave1"]);
    expect(summary().getByRole("img", { name: "0% came to school" })).toBeInTheDocument();
    await user.click(row("Asha Verma").getByRole("radio", { name: "Late" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    // A child who came late came: late is there.
    expect(summary().getByRole("img", { name: "50% came to school" })).toBeInTheDocument();
  });

  it("Mark all present puts every child to Present except the one on an approved leave, and takes their reasons away", async () => {
    const { calls, user } = await open();
    await user.click(row("Asha Verma").getByRole("radio", { name: "Absent" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await user.type(row("Asha Verma").getByRole("textbox", { name: "Reason for Asha Verma" }), "Fever");
    await user.click(screen.getByRole("button", { name: "Mark all present" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    expect(row("Asha Verma").getByRole("radio", { name: "Present" })).toBeChecked();
    expect(row("Asha Verma").queryByRole("textbox", { name: "Reason for Asha Verma" })).not.toBeInTheDocument();
    expect(row("Kabir Rao").getByRole("radio", { name: "Leave" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Save attendance" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Are you sure?" })).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect((puts(calls)[0].body as { marks: object[] }).marks).toEqual([
      { studentId: "s1", status: "present" },
      { studentId: "s2", status: "leave" },
    ]);
  });

  it("Reset goes back to what the day was when it was opened (the saved marks and reasons)", async () => {
    const saved = { ...SHEET, saved: true, students: [{ ...SHEET.students[0], status: "absent" as const, reason: "Wedding" }, SHEET.students[1]] };
    const { user } = await open({ "GET /classroom/attendance": () => saved });
    await changeSaved(user);
    await waitFor(() => expect(row("Asha Verma").getByRole("textbox", { name: "Reason for Asha Verma" })).toHaveValue("Wedding"));
    await user.click(row("Asha Verma").getByRole("radio", { name: "Present" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await user.click(row("Kabir Rao").getByRole("radio", { name: "Absent" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await user.click(screen.getByRole("button", { name: "Reset" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    expect(row("Asha Verma").getByRole("radio", { name: "Absent" })).toBeChecked();
    expect(row("Asha Verma").getByRole("textbox", { name: "Reason for Asha Verma" })).toHaveValue("Wedding");
    expect(row("Kabir Rao").getByRole("radio", { name: "Leave" })).toBeChecked();
  });

  it("a search finds a child by name, roll number or admission number; the summary and the Save are still of the whole class", async () => {
    const { calls, user } = await open();
    await user.type(screen.getByRole("textbox", { name: "Search the children" }), "kab");
    expect(screen.queryByRole("listitem", { name: "Asha Verma" })).not.toBeInTheDocument();
    expect(screen.getByRole("listitem", { name: "Kabir Rao" })).toBeInTheDocument();
    expect(countOf("Present")).toBe("Present1");
    // Nobody matching says so, and does not look like an empty class.
    await user.clear(screen.getByRole("textbox", { name: "Search the children" }));
    await user.type(screen.getByRole("textbox", { name: "Search the children" }), "zzz");
    expect(screen.getByText("Nobody matches")).toBeInTheDocument();
    await user.clear(screen.getByRole("textbox", { name: "Search the children" }));
    await user.type(screen.getByRole("textbox", { name: "Search the children" }), "ADM-1");
    expect(screen.getByRole("listitem", { name: "Asha Verma" })).toBeInTheDocument();
    expect(screen.queryByRole("listitem", { name: "Kabir Rao" })).not.toBeInTheDocument();
    // Saved while only Asha is on screen: both children are sent.
    await user.click(screen.getByRole("button", { name: "Save attendance" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Are you sure?" })).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect((puts(calls)[0].body as { marks: object[] }).marks).toHaveLength(2);
  });

  it("Save attendance is the orange main button, and it is in the summary", async () => {
    await open();
    const save = screen.getByRole("button", { name: "Save attendance" });
    expect(save.className).toContain("bg-orange");
    expect(summary().getByRole("button", { name: "Save attendance" })).toBe(save);
  });

  it("the tabs of a class's work are the page tabs: the open one has the orange bar", async () => {
    await open();
    expect(screen.getByRole("tab", { name: "Attendance" }).className).toContain("after:scale-x-100");
    expect(screen.getByRole("tab", { name: "Diary" }).className).not.toContain("after:scale-x-100");
  });
});

// A class whose class teacher is away: the school gave today's attendance to another teacher (2026-11-24, Leave & arrangements).
describe("the teacher given today's attendance of a class (2026-11-24)", () => {
  const COVER: MyClass = { classId: "c5", sectionId: "c5-A", label: "Class 5 - A", isClassTeacher: false, coversToday: true, subjects: [] };
  const asCover = (items: MyClass[] = [COVER]): Record<string, Handler> => ({ "GET /classroom/my-classes": () => ({ items }) });

  it("their home lists the class with Takes attendance today, and it is not marked as theirs", async () => {
    openPage("/dashboard", "teacher", asCover());
    const item = within(await screen.findByRole("list", { name: "My classes" })).getByRole("link", { name: /Class 5 - A/ });
    expect(item).toHaveTextContent("Takes attendance today");
    expect(item).not.toHaveTextContent("Class teacher");
  });

  it("the class page has the Attendance tab only: today's sheet to take and save, no other day to pick", async () => {
    const { calls, user } = openPage("/class-work/c5?section=c5-A", "teacher", asCover());
    expect(await screen.findByRole("heading", { name: "Class 5 - A", level: 1 })).toBeInTheDocument();
    const list = await screen.findByRole("list", { name: "Attendance" });
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Attendance"]);
    // Today's sheet is the day given: no filter to go to another day.
    expect(screen.queryByRole("search", { name: "Choose the day" })).not.toBeInTheDocument();
    expect(calls.find((c) => c.path === "/classroom/attendance")?.query).toBe(`?classId=c5&sectionId=c5-A&date=${today}`);
    await user.click(within(within(list).getByRole("listitem", { name: "Asha Verma" })).getByRole("radio", { name: "Absent" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await user.click(screen.getByRole("button", { name: "Save attendance" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Are you sure?" })).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect(puts(calls)[0].body).toMatchObject({ classId: "c5", sectionId: "c5-A", date: today });
  });

  it("a teacher who also teaches a subject in the class keeps its Diary and Tests tabs", async () => {
    openPage("/class-work/c5?section=c5-A", "teacher", asCover([{ ...COVER, subjects: [{ id: "maths", name: "Mathematics" }] }]));
    await screen.findByRole("heading", { name: "Class 5 - A", level: 1 });
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(expect.arrayContaining(["Attendance", "Diary", "Tests"]));
  });

  it("a class they were not given has no attendance tab (coversToday false)", async () => {
    openPage("/class-work/c5?section=c5-A", "teacher", asCover([{ ...COVER, coversToday: false, subjects: [{ id: "maths", name: "Mathematics" }] }]));
    await screen.findByRole("heading", { name: "Class 5 - A", level: 1 });
    expect(screen.queryByRole("tab", { name: "Attendance" })).not.toBeInTheDocument();
  });
});

describe("the helper teacher of a Pre-Primary class (2026-12-03)", () => {
  const HELPER: MyClass = { classId: "c5", sectionId: "c5-A", label: "Class 5 - A", isClassTeacher: false, isHelper: true, subjects: [] };
  const asHelper = { "GET /classroom/my-classes": () => ({ items: [HELPER] }) };

  it("sees the class on their home, marked Helper teacher", async () => {
    openPage("/dashboard", "teacher", asHelper);
    const item = within(await screen.findByRole("list", { name: "My classes" })).getByRole("link", { name: /Class 5 - A/ });
    expect(item).toHaveTextContent("Helper teacher");
    expect(item).not.toHaveTextContent("Class teacher");
  });

  it("opens the class's children and saves the day like the class teacher, and has no other tab", async () => {
    const { calls, user } = openPage("/class-work/c5?section=c5-A", "teacher", asHelper);
    const list = await screen.findByRole("list", { name: "Attendance" });
    expect(list).toHaveTextContent("Asha Verma");
    expect(list).toHaveTextContent("Kabir Rao");
    expect(screen.queryByRole("tab", { name: "Diary" })).not.toBeInTheDocument();
    // Any day, not only today (a teacher covering for one day gets today alone).
    expect(screen.getByRole("button", { name: "Previous day" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: /^Save/ }));
    await user.click(within(await screen.findByRole("dialog", { name: "Are you sure?" })).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(puts(calls).map((c) => c.path)).toEqual(["/classroom/attendance"]));
  });
});

describe("a class post the school took Take attendance from (Permissions, 2026-12-03)", () => {
  const post = (attendance: "see" | "none"): MyClass => ({ classId: "c5", sectionId: "c5-A", label: "Class 5 - A", isClassTeacher: false, isHelper: true, subjects: [], attendance });

  it("only looks: the sheet is there with nothing to save", async () => {
    openPage("/class-work/c5?section=c5-A", "teacher", { "GET /classroom/my-classes": () => ({ items: [post("see")] }) });
    expect(await screen.findByRole("tab", { name: "Attendance" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Save/ })).not.toBeInTheDocument();
  });

  it("has no Attendance tab when it may not even look", async () => {
    openPage("/class-work/c5?section=c5-A", "teacher", { "GET /classroom/my-classes": () => ({ items: [post("none")] }) });
    expect(await screen.findByText("You are not allowed to open the work of a class. Ask the school.")).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Attendance" })).not.toBeInTheDocument();
  });
});
