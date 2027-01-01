import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { sessionStarted, signedOut } from "../../../redux/slices/authSlice";
import { yearViewChanged } from "../../../redux/slices/yearViewSlice";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { STRUCTURE } from "../../../test/fixtures";
import type { AcademicStructure, Exam, ExamDetail, ExamPaper } from "../../../types";
import ExamsPage from "../Exams";

/**
 * Exam (2026-11-26: its own row at the top of the menu, was Test & Exam under Manage school): the tab **Exams** with the year's exams and
 * tests, found by whether they have come, each one's page, and "Schedule exam" (for the whole school, some departments or some classes);
 * the tab **Exam Time Table**, where the school decides which class writes what on which day at which time. "Today" is Friday 6 Nov 2026.
 */

const C1 = { id: "c1", name: "Class 1", order: 1 };
const C2 = { id: "c2", name: "Class 2", order: 2 };
const C9 = { id: "c9", name: "Class 9", order: 9 };
const WHOLE = { label: "Whole school", departments: [], classes: [C1, C2, C9] };

const exam = (over: Partial<Exam>): Exam => ({
  id: "e1",
  name: "Half-Yearly Exam",
  type: "half_yearly",
  typeLabel: "Half-yearly exam",
  full: true,
  startDate: "2026-09-15",
  endDate: "2026-09-26",
  schoolHours: { start: "08:00", end: "12:30" },
  scope: "school",
  audience: WHOLE,
  note: null,
  status: "over",
  paperCount: 12,
  classCount: 8,
  ...over,
});
const RUNNING = exam({
  id: "e3",
  name: "Unit Test 2",
  type: "unit_test",
  typeLabel: "Unit test",
  full: false,
  startDate: "2026-11-05",
  endDate: "2026-11-09",
  schoolHours: null,
  scope: "classes",
  audience: { label: "Class 1 and Class 2", departments: [], classes: [C1, C2] },
  status: "running",
  paperCount: 1,
  classCount: 1,
});
const MONTHLY = exam({ id: "e2", name: "Monthly Test - November", type: "monthly_test", typeLabel: "Monthly test", full: false, startDate: "2026-11-30", endDate: "2026-11-30", schoolHours: null, status: "upcoming", paperCount: 0, classCount: 0 });
const HALF = exam({});

const MATHS = { id: "s1", name: "Mathematics" };
const PAPER: ExamPaper = { id: "p1", examId: "e3", classIds: ["c1"], classes: [C1], subject: MATHS, date: "2026-11-06", startTime: "09:00", endTime: "12:00", durationMinutes: 180, maxMarks: 50, topic: null, marked: 0, holiday: null };
const RUNNING_DETAIL: ExamDetail = { ...RUNNING, audience: RUNNING.audience!, papers: [PAPER] };
const MONTHLY_DETAIL: ExamDetail = { ...MONTHLY, audience: MONTHLY.audience!, papers: [] };

const SCHOOL: AcademicStructure = {
  ...STRUCTURE,
  departments: [
    { id: "d1", name: "Primary", classCount: 2 },
    { id: "d2", name: "Secondary", classCount: 1 },
  ],
  classes: [
    { id: "c1", name: "Class 1", order: 1, departmentId: "d1", capacity: null, sections: [] },
    { id: "c2", name: "Class 2", order: 2, departmentId: "d1", capacity: null, sections: [] },
    { id: "c9", name: "Class 9", order: 9, departmentId: "d2", capacity: null, sections: [] },
  ],
};
const SUBJECTS = { items: [{ id: "s1", name: "Mathematics", code: "MAT", category: "academic", isActive: true, sections: 3 }] };

function openPage(items: Exam[] = [RUNNING, MONTHLY, HALF], extra: Record<string, Handler> = {}, at = "/school/exams") {
  const school = { id: "t1", name: "Sunrise Public School", approvalStatus: "approved", isActive: true };
  store.dispatch(sessionStarted({ user: { id: "u1", name: "Anuj", email: "a@school.example", username: null, role: "school_admin", tenantId: "t1", emailVerifiedAt: null }, tenant: school } as never));
  const calls = fakeApi({
    "GET /exams": () => ({ items }),
    "GET /exams/e3": () => RUNNING_DETAIL,
    "GET /exams/e2": () => MONTHLY_DETAIL,
    "GET /academics/structure": () => SCHOOL,
    "GET /subjects": () => SUBJECTS,
    "POST /exams": (body) => exam({ id: "e9", paperCount: 0, classCount: 0, status: "upcoming", ...(body as object), typeLabel: "Half-yearly exam" } as Partial<Exam>),
    "POST /exams/e3/papers": () => ({ items: [PAPER] }),
    ...extra,
  });
  const router = createMemoryRouter([{ path: "/school/exams", element: <ExamsPage /> }, { path: "/school/exams/:id", element: <p>The page of an exam</p> }, { path: "/school/exam-timetable", element: <p>The exam timetable</p> }], { initialEntries: [at] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { calls, router, user: userEvent.setup() };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-06T06:00:00.000Z"));
});

afterEach(() => {
  cleanup();
  store.dispatch(signedOut());
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

type User = ReturnType<typeof userEvent.setup>;
const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET");
const reads = (calls: Call[]) => calls.filter((c) => c.method === "GET").map((c) => c.path);

describe("the Exam page and its tabs (2026-11-26)", () => {
  it("is called Exam and opens on the Exams tab (with how many there are, like the Students tabs); Students and Rooms are the other tabs, and there is no Exam Time Table tab (2026-12-09: it is under Timetable)", async () => {
    const { router, user } = openPage();
    expect(await screen.findByRole("heading", { name: "Exam", level: 1 })).toBeInTheDocument();
    const tabs = screen.getByRole("tablist", { name: "Exam" });
    // 2026-11-27: Students (roll numbers) and Rooms too.
    await waitFor(() => expect(within(tabs).getAllByRole("tab").map((t) => t.textContent)).toEqual(["Exams3", "Students", "Rooms"]));
    expect(within(tabs).getByRole("tab", { name: /Exams/ })).toHaveAttribute("aria-selected", "true");
    await user.click(within(tabs).getByRole("tab", { name: "Rooms" }));
    expect(router.state.location.search).toBe("?tab=rooms");
  });

  it("an old link to the Exam Time Table tab lands on Timetable > Exam timetable, on the same exam and class", async () => {
    const { router } = openPage(undefined, {}, "/school/exams?tab=timetable&exam=e3&class=c1");
    await waitFor(() => expect(router.state.location.pathname).toBe("/school/exam-timetable"));
    expect(router.state.location.search).toBe("?exam=e3&class=c1");
  });
});

describe("the year's exams", () => {
  it("lists each exam with what it is, whom it is for, its days, whether it has come, how many papers and classes, and the school hours an older exam kept", async () => {
    openPage();
    const cards = await screen.findAllByRole("article", { name: /Exam|Test/ });
    expect(cards.map((c) => within(c).getByRole("heading").textContent)).toEqual(["Unit Test 2", "Monthly Test - November", "Half-Yearly Exam"]);

    const half = screen.getByRole("article", { name: /Half-Yearly Exam/ });
    expect(half).toHaveTextContent("Half-yearly exam");
    expect(half).toHaveTextContent("Whole school");
    expect(half).toHaveTextContent("15 Sep to 26 Sep 2026");
    expect(half).toHaveTextContent("Over");
    expect(half).toHaveTextContent("12 papers");
    expect(half).toHaveTextContent("8 classes");
    expect(half).toHaveTextContent("School 8:00 AM to 12:30 PM");
    expect(within(half).queryByRole("link")).not.toBeInTheDocument();

    const unit = screen.getByRole("article", { name: /Unit Test 2/ });
    expect(unit).toHaveTextContent("Running");
    expect(unit).toHaveTextContent("Class 1 and Class 2");
    expect(unit).toHaveTextContent("1 class");
    expect(unit).not.toHaveTextContent("School ");
    const monthly = screen.getByRole("article", { name: /Monthly Test - November/ });
    expect(monthly).toHaveTextContent("Upcoming");
    expect(monthly).toHaveTextContent("No timetable yet");
    expect(monthly).toHaveTextContent("30 Nov 2026");
  });

  it("filters by whether they have come, from the one list already read", async () => {
    const { calls, user } = openPage();
    await screen.findByRole("article", { name: /Half-Yearly Exam/ });
    const filter = screen.getByRole("radiogroup", { name: "Show" });
    await user.click(within(filter).getByRole("radio", { name: "Upcoming" }));
    expect(screen.getAllByRole("article").map((l) => l.textContent).join(" ")).toContain("Monthly Test - November");
    expect(screen.queryByRole("article", { name: /Half-Yearly Exam/ })).not.toBeInTheDocument();
    await user.click(within(filter).getByRole("radio", { name: "Over" }));
    expect(screen.getByRole("article", { name: /Half-Yearly Exam/ })).toBeInTheDocument();
    expect(screen.queryByRole("article", { name: /Monthly Test/ })).not.toBeInTheDocument();
    await user.click(within(filter).getByRole("radio", { name: "Running" }));
    expect(screen.getByRole("article", { name: /Unit Test 2/ })).toBeInTheDocument();
    await user.click(within(filter).getByRole("radio", { name: "All" }));
    expect(screen.getAllByRole("article", { name: /Exam|Test/ })).toHaveLength(3);
    expect(reads(calls)).toEqual(["/exams"]);
  });

  it("reads the inactive ones only when asked for them, and shows no Inactive filter when there are none", async () => {
    const old = exam({ id: "e7", name: "Old Class Test", status: "over", active: false });
    const { calls, user } = openPage([], {
      "GET /exams": (_body, query) => ({ items: query.get("status") === "inactive" ? [old] : [RUNNING], inactive: 1 }),
    });
    await screen.findByRole("article", { name: /Unit Test 2/ });
    expect(reads(calls)).toEqual(["/exams"]);
    await user.click(within(screen.getByRole("radiogroup", { name: "Show" })).getByRole("radio", { name: "Inactive" }));
    const card = await screen.findByRole("article", { name: /Old Class Test/ });
    expect(card).toHaveTextContent("Inactive");
    expect(card).not.toHaveTextContent("Over");
    expect(screen.queryByRole("article", { name: /Unit Test 2/ })).not.toBeInTheDocument();
    expect(calls.map((c) => c.query).filter(Boolean)).toEqual(["?status=inactive"]);
    cleanup();
    for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
    openPage([RUNNING]);
    await screen.findByRole("article", { name: /Unit Test 2/ });
    expect(screen.queryByRole("radio", { name: "Inactive" })).not.toBeInTheDocument();
  });

  it("still reaches the inactive ones when no exam is active", async () => {
    openPage([], { "GET /exams": () => ({ items: [], inactive: 1 }) });
    expect(await screen.findByText("No exams or tests yet")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Inactive" })).toBeInTheDocument();
  });

  it("says so when there are none, and offers to schedule the first", async () => {
    openPage([]);
    expect(await screen.findByText("No exams or tests yet")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Schedule exam" }).length).toBeGreaterThan(0);
  });

  it("says why when the list could not be read", async () => {
    openPage([], { "GET /exams": () => new Response(JSON.stringify({ success: false, message: "The list is busy" }), { status: 400, headers: { "Content-Type": "application/json" } }) });
    expect(await screen.findByText("The list is busy")).toBeInTheDocument();
  });
});

describe("scheduling an exam", () => {
  async function openDialog(user: User) {
    await user.click(await screen.findByRole("button", { name: "Schedule exam" }));
    return screen.findByRole("dialog", { name: "Schedule exam" });
  }

  it("a kind is one click and offers its usual name; it is for the whole school unless chosen; the time is set in the Exam Time Table, not here; saving opens the exam timetable on the new exam", async () => {
    const { calls, router, user } = openPage();
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("radio", { name: "Half-yearly exam" }));
    expect(within(dialog).getByLabelText(/^Name/)).toHaveValue("Half-Yearly Exam");
    expect(within(dialog).getByRole("radio", { name: "Whole school" })).toBeChecked();
    expect(within(dialog).queryByLabelText("School starts")).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Today" }));
    await user.click(within(dialog).getByRole("button", { name: "Same day" }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({
      method: "POST",
      path: "/exams",
      body: { name: "Half-Yearly Exam", type: "half_yearly", startDate: "2026-11-06", endDate: "2026-11-06", scope: "school", departmentIds: [], classIds: [], schoolStart: null, schoolEnd: null, note: null, reportBefore: null },
    });
    await waitFor(() => expect(router.state.location.pathname).toBe("/school/exam-timetable"));
    // The school's classes and departments are read only for a choice of departments or classes.
    expect(reads(calls)).not.toContain("/academics/structure");
  });

  it("for some departments: the departments are chosen, and sent", async () => {
    const { calls, user } = openPage();
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("radio", { name: "Half-yearly exam" }));
    await user.click(within(dialog).getByRole("button", { name: "Today" }));
    await user.click(within(dialog).getByRole("button", { name: "Same day" }));
    await user.click(within(dialog).getByRole("radio", { name: "Departments" }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("Choose the departments")).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
    await user.click(within(dialog).getByRole("button", { name: /Select departments/ }));
    await user.click(await screen.findByRole("option", { name: "Primary" }));
    await user.keyboard("{Escape}");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body).toMatchObject({ scope: "departments", departmentIds: ["d1"], classIds: [] });
  });

  it("for some classes: the classes are chosen, and sent", async () => {
    const { calls, user } = openPage();
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("radio", { name: "Unit test" }));
    await user.click(within(dialog).getByRole("button", { name: "Tomorrow" }));
    await user.click(within(dialog).getByRole("button", { name: "Same day" }));
    await user.click(within(dialog).getByRole("radio", { name: "Classes" }));
    await user.click(within(dialog).getByRole("button", { name: /Select classes/ }));
    await user.click(await screen.findByRole("option", { name: "Class 9" }));
    await user.keyboard("{Escape}");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body).toMatchObject({ type: "unit_test", startDate: "2026-11-07", scope: "classes", departmentIds: [], classIds: ["c9"] });
  });

  it("how long before to come is chosen from a list and sent; left alone, none is", async () => {
    const { calls, user } = openPage();
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("radio", { name: "Unit test" }));
    await user.click(within(dialog).getByRole("button", { name: "Today" }));
    await user.click(within(dialog).getByRole("button", { name: "Same day" }));
    await user.click(document.getElementById("exam-report")!);
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["Not set", "15 min before", "30 min before", "45 min before", "1 h before", "1 h 30 min before"]);
    await user.click(screen.getByRole("option", { name: "30 min before" }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body).toMatchObject({ reportBefore: 30 });
  });

  it("the name comes first with the kinds as small chips right under it, then Start date and End date side by side", async () => {
    const { user } = openPage();
    const dialog = await openDialog(user);
    const name = within(dialog).getByLabelText(/^Name/);
    const kinds = within(dialog).getByRole("radiogroup", { name: "Kind of exam" });
    expect(within(kinds).getAllByRole("radio").map((r) => (r as HTMLInputElement).value)).toEqual(["half_yearly", "annual", "quarterly", "pre_board", "unit_test", "monthly_test", "other"]);
    expect(name.compareDocumentPosition(kinds) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(dialog).queryByText("What is it")).not.toBeInTheDocument();
    const start = document.getElementById("exam-start")!;
    const end = document.getElementById("exam-end")!;
    expect(kinds.compareDocumentPosition(start) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(start.closest(".grid")).toBe(end.closest(".grid"));
    expect(within(dialog).getByText("Start date")).toBeInTheDocument();
    expect(within(dialog).getByText("End date")).toBeInTheDocument();
    // The last day is asked for like the first (no "optional" beside it).
    expect(within(dialog).queryByText("(optional)", { selector: "[id=exam-end-label] *" })).not.toBeInTheDocument();
  });

  it("does not offer a day the school has off, and says so when one is typed (2026-12-13)", async () => {
    const { calls, user } = openPage(undefined, { "GET /classroom/days-off": () => ({ items: [{ date: "2026-11-07", reason: "Founders Day" }] }) });
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("radio", { name: "Unit test" }));
    await waitFor(() => expect(within(dialog).queryByRole("button", { name: "Tomorrow" })).not.toBeInTheDocument());
    const boxes = within(document.getElementById("exam-start")!).getAllByRole("spinbutton");
    for (const [i, text] of ["07", "11", "2026"].entries()) await user.type(boxes[i], text);
    // Said at once, before Save is pressed (2026-12-31).
    expect((await within(dialog).findAllByText("No school that day (Founders Day): choose another day")).length).toBeGreaterThan(0);
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(writes(calls)).toHaveLength(0);
  });

  it("changing the kind changes the offered name but not one the school typed", async () => {
    const { user } = openPage();
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("radio", { name: "Monthly test" }));
    expect(within(dialog).getByLabelText(/^Name/)).toHaveValue("Monthly Test");
    const name = within(dialog).getByLabelText(/^Name/);
    await user.clear(name);
    await user.type(name, "Monthly Test - December");
    await user.click(within(dialog).getByRole("radio", { name: "Unit test" }));
    expect(name).toHaveValue("Monthly Test - December");
  });

  it("asks for what is missing and sends nothing: the kind, a name and the first day", async () => {
    const { calls, user } = openPage();
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("Choose what it is")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("radio", { name: "Annual exam" }));
    await user.clear(within(dialog).getByLabelText(/^Name/));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("Enter the exam name")).toBeInTheDocument();
    expect(within(dialog).getByText("Choose the first day")).toBeInTheDocument();
    expect(within(dialog).getByText("Choose the last day")).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
  });

  it("takes no day that has passed (2026-12-13): typed behind today, it says so and sends nothing", async () => {
    const { calls, user } = openPage();
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("radio", { name: "Unit test" }));
    // Today is 6 Nov: the 3rd is behind it. Day, month, year of the start date, then of the end date.
    const boxes = within(dialog).getAllByRole("spinbutton");
    for (const [i, text] of ["03", "11", "2026", "03", "11", "2026"].entries()) await user.type(boxes[i], text);
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findAllByText("That day has passed: choose today or a later day")).toHaveLength(2);
    expect(writes(calls)).toHaveLength(0);
  });

  it("says a day off under its date, not only that the request was wrong", async () => {
    const { user } = openPage(undefined, {
      "POST /exams": () =>
        new Response(JSON.stringify({ success: false, message: "Invalid request data", code: "VALIDATION_ERROR", details: [{ path: "startDate", message: "8 Nov is a Sunday: choose another day" }] }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }),
    });
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("radio", { name: "Unit test" }));
    await user.click(within(dialog).getByRole("button", { name: "Today" }));
    await user.click(within(dialog).getByRole("button", { name: "Same day" }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("8 Nov is a Sunday: choose another day")).toBeInTheDocument();
    expect(within(dialog).queryByText("Invalid request data")).not.toBeInTheDocument();
  });

  it("says in words what the server refused, and stays open", async () => {
    const { user } = openPage(undefined, {
      "POST /exams": () => new Response(JSON.stringify({ success: false, message: "There is already an exam called Half-Yearly Exam this year", code: "EXAM_EXISTS" }), { status: 409, headers: { "Content-Type": "application/json" } }),
    });
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("radio", { name: "Unit test" }));
    await user.click(within(dialog).getByRole("button", { name: "Today" }));
    await user.click(within(dialog).getByRole("button", { name: "Same day" }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("There is already an exam called Half-Yearly Exam this year")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Schedule exam" })).toBeInTheDocument();
  });
});

describe("a year that is over is open (read only)", () => {
  it("a card has no page inside it: the pencil changes the exam and Make inactive keeps it with its papers, asked first and told after", async () => {
    const { calls, user } = openPage(undefined, { "PATCH /exams/e1": () => ({ ...HALF }), "POST /exams/e1/deactivate": () => ({ ...HALF, active: false }) });
    const half = await screen.findByRole("article", { name: "Half-Yearly Exam" });
    expect(within(half).queryByRole("link")).not.toBeInTheDocument();
    await user.click(within(half).getByRole("button", { name: "Change Half-Yearly Exam" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("textbox", { name: /Name/ })).toHaveValue("Half-Yearly Exam");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls).map((c) => `${c.method} ${c.path}`)).toEqual(["PATCH /exams/e1"]));
    expect(await screen.findByText("Half-Yearly Exam is changed.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(within(screen.getByRole("article", { name: "Half-Yearly Exam" })).getByRole("button", { name: "Make Half-Yearly Exam inactive" }));
    const ask = await screen.findByRole("dialog");
    expect(ask).toHaveTextContent("Its papers and all marks are kept");
    expect(writes(calls)).toHaveLength(1);
    await user.click(within(ask).getByRole("button", { name: "Make inactive" }));
    await waitFor(() => expect(writes(calls).map((c) => `${c.method} ${c.path}`)).toEqual(["PATCH /exams/e1", "POST /exams/e1/deactivate"]));
    expect(await screen.findByText("Half-Yearly Exam is inactive. Nothing was removed.")).toBeInTheDocument();
  });

  it("an inactive exam's card has Make active only, which brings it back at once", async () => {
    const old = exam({ id: "e7", name: "Old Class Test", status: "over", active: false });
    const { calls, user } = openPage([], {
      "GET /exams": (_body, query) => ({ items: query.get("status") === "inactive" ? [old] : [RUNNING], inactive: 1 }),
      "POST /exams/e7/reactivate": () => ({ ...old, active: true }),
    });
    await screen.findByRole("article", { name: "Unit Test 2" });
    await user.click(within(screen.getByRole("radiogroup", { name: "Show" })).getByRole("radio", { name: "Inactive" }));
    const card = await screen.findByRole("article", { name: "Old Class Test" });
    expect(within(card).queryByRole("button", { name: /Change|inactive/ })).not.toBeInTheDocument();
    await user.click(within(card).getByRole("button", { name: "Make Old Class Test active" }));
    await waitFor(() => expect(writes(calls).map((c) => `${c.method} ${c.path}`)).toEqual(["POST /exams/e7/reactivate"]));
    expect(await screen.findByText("Old Class Test is back, with its papers and marks.")).toBeInTheDocument();
  });

  it("lists the year's exams, with no Schedule exam (the server would refuse it)", async () => {
    store.dispatch(yearViewChanged("y26"));
    openPage();
    expect(await screen.findByText("Half-Yearly Exam")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Schedule exam" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Change|inactive/ })).not.toBeInTheDocument();
  });

  it("an empty year says so and offers nothing to add", async () => {
    store.dispatch(yearViewChanged("y26"));
    openPage([]);
    expect(await screen.findByText("No exams or tests yet")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Schedule exam" })).not.toBeInTheDocument();
  });
});
