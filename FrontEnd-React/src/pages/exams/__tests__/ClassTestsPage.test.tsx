import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { ClassTestRow, TestUnit } from "../../../types";
import { addDays } from "../../../utils/calendar";
import { todayInIndia } from "../../../utils/students";
import ClassTestPage from "../ClassTestPage";
import ClassTestsPage from "../ClassTestsPage";
import MyResultPage from "../MyResultPage";
import ResultsPage from "../../school/Results";

/**
 * The Class tests page (2026-12-11, the owner: "class test teacher par depend karta hai, exam mein confusing rahega"): its own page for a teacher and for the
 * school, no longer a tab of Result: the tests of a teacher's classes (all of them for the school), a filter, Add a test and the marks.
 */
const today = todayInIndia();
const test = (id: string, over: Partial<ClassTestRow> = {}): ClassTestRow => ({
  id,
  subjectId: "english",
  subjectName: "English",
  date: addDays(today, 3),
  topic: "Poems",
  maxMarks: 20,
  marked: 0,
  average: null,
  canWrite: true,
  classId: "c5",
  sectionId: null,
  label: "Class 5",
  by: "Dev Patel",
  children: 2,
  ...over,
});
const COMING = test("t1");
const DUE = test("t2", { subjectId: "maths", subjectName: "Mathematics", topic: "Fractions", date: addDays(today, -1), by: "Meena Singh" });
const IN = test("t3", { topic: "Letters", date: addDays(today, -5), marked: 2, average: 80, canWrite: false, label: "Class 8", classId: "c8" });
/** One test as its page reads it: two children, with the marks given ("absent", a number or not yet). */
const sheetOf = (t: ClassTestRow, given: (number | "absent" | null)[]) => ({
  ...t,
  students: [
    { id: "s1", name: "Asha Verma", admissionNumber: "A1", rollNumber: 1 },
    { id: "s2", name: "Kabir Rao", admissionNumber: "A2", rollNumber: 2 },
  ].map((s, i) => ({ ...s, marks: typeof given[i] === "number" ? given[i] : null, absent: given[i] === "absent" })),
});
const UNITS: TestUnit[] = [{ classId: "c5", sectionId: null, label: "Class 5", subjects: [{ id: "english", name: "English" }] }];

function openTests({ at = "/class-tests", page = <ClassTestsPage />, path = "/class-tests", role = "teacher", extra = {} as Record<string, Handler>, classes = UNITS } = {}) {
  signInAs(role as "teacher", ["exams.view", "exams.manage", "classwork.view", "classwork.manage"]);
  const calls = fakeApi({
    "GET /classroom/tests/all": () => ({ items: [COMING, DUE, IN], classes }),
    "GET /exams/teacher": () => ({ items: [], exam: null }),
    "GET /exams": () => ({ items: [] }),
    ...extra,
  });
  const router = createMemoryRouter([{ path, element: page }, { path: `${path}/:testId`, element: <ClassTestPage /> }], { initialEntries: [at] });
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

/** A test's row of the table (cards until 2027-01-01). */
const card = (name: RegExp) => screen.findByRole("row", { name });
const rows = () => within(screen.getByRole("table", { name: "Class tests" })).getAllByRole("row").slice(1);

describe("the Class tests page", () => {
  it("lists every test of the teacher's classes with its class, who set it and where its marks stand", async () => {
    openTests();
    const coming = await card(/English: Poems, Class 5/);
    expect(coming).toHaveTextContent(/^Class 5English: Poems.*Dev Patel20–Coming$/);
    expect(within(coming).getByText("Coming")).toBeInTheDocument();
    expect(within(await card(/Mathematics: Fractions/)).getByText("Marks due")).toBeInTheDocument();
    expect(within(await card(/English: Letters, Class 8/)).getByText("Average 80%")).toBeInTheDocument();
    // Marks due: its teacher enters them; marks in and not theirs: only read.
    expect(within(await card(/Mathematics: Fractions/)).getByRole("button", { name: "Enter marks" })).toBeInTheDocument();
    expect(within(await card(/English: Letters/)).queryByRole("button")).not.toBeInTheDocument();
    expect(within(coming).queryByRole("button", { name: "Enter marks" })).not.toBeInTheDocument();
  });

  it.each([
    ["a teacher's", "/my-results", <MyResultPage />, "teacher"],
    ["the school's", "/school/results", <ResultsPage />, "school_admin"],
  ] as const)("is not inside %s Result any more", async (_who, path, page, role) => {
    const { calls } = openTests({ at: path, path, page, role });
    expect(await screen.findByText("The school has not scheduled an exam yet")).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Class tests" })).not.toBeInTheDocument();
    expect(calls.some((c) => c.path.startsWith("/classroom/tests"))).toBe(false);
  });

  it("filters by status and by class", async () => {
    const { user } = openTests();
    await card(/English: Poems/);
    await user.click(screen.getByRole("radio", { name: "Marks due" }));
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent("Fractions");
    await user.click(screen.getByRole("radio", { name: "Coming" }));
    expect(rows()[0]).toHaveTextContent("Poems");
    await user.click(screen.getByRole("radio", { name: "Marks in" }));
    expect(rows()[0]).toHaveTextContent("Letters");
    await user.click(screen.getByRole("radio", { name: "All" }));
    expect(rows()).toHaveLength(3);
  });

  it("Add a test: the class and subject of the teacher, the day, the topic and what it is out of", async () => {
    const { calls, user } = openTests({ extra: { "POST /classroom/tests": () => ({ ...COMING, id: "t9", topic: "Decimals" }) } });
    await user.click(await screen.findByRole("button", { name: "Add a test" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a test" });
    await user.click(within(dialog).getByRole("button", { name: "Tomorrow" }));
    await user.type(within(dialog).getByLabelText(/^Topic/), "Decimals");
    await user.type(within(dialog).getByLabelText(/^Out of/), "25");
    await user.click(within(dialog).getByRole("button", { name: "Add test" }));
    await waitFor(() => expect(calls.filter((c) => c.method === "POST")).toHaveLength(1));
    expect(calls.find((c) => c.method === "POST")?.body).toMatchObject({ classId: "c5", sectionId: null, subjectId: "english", topic: "Decimals", maxMarks: 25 });
    expect(await screen.findByRole("dialog", { name: "Test added" })).toBeInTheDocument();
  });

  it("the school reads every class's tests; a test opens on its page with the marks as written, and it sets and marks none", async () => {
    const { user, router } = openTests({
      at: "/school/class-tests",
      path: "/school/class-tests",
      page: <ClassTestsPage />,
      role: "school_admin",
      classes: [],
      extra: { "GET /classroom/tests/all": () => ({ items: [{ ...COMING, canWrite: false }, { ...DUE, canWrite: false }, IN], classes: [] }), "GET /classroom/tests/t3": () => sheetOf(IN, [18, "absent"]) },
    });
    await card(/English: Poems/);
    expect(screen.queryByRole("button", { name: "Add a test" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Enter marks" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Take away/ })).not.toBeInTheDocument();
    // Any cell of the row opens it.
    await user.click(within(await card(/English: Letters/)).getByText("Dev Patel"));
    expect(router.state.location.pathname).toBe("/school/class-tests/t3");
    const facts = (await screen.findByText("Teacher")).closest("dl")!;
    expect(facts).toHaveTextContent(/^ClassClass 8Date.*TeacherDev PatelOut of20Marks given2 of 2 \(1 absent\)Class average80%$/);
    const table = await screen.findByRole("table", { name: "Children for English: Letters" });
    expect(within(table).getByRole("row", { name: /Asha Verma/ })).toHaveTextContent("18 / 20");
    expect(within(table).getByRole("row", { name: /Kabir Rao/ })).toHaveTextContent("Absent");
    expect(screen.queryByLabelText(/Marks of Asha/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save marks" })).not.toBeInTheDocument();
  });

  it("a click on a test opens its page, where its subject's teacher writes each child's marks and saves once", async () => {
    const { user, router, calls } = openTests({
      extra: { "GET /classroom/tests/t2": () => sheetOf(DUE, [null, null]), "PUT /classroom/tests/t2/marks": () => ({ ...sheetOf(DUE, [15, "absent"]), average: 75 }) },
    });
    await user.click(within(await card(/Mathematics: Fractions/)).getByRole("link", { name: "Mathematics: Fractions" }));
    expect(router.state.location.pathname).toBe("/class-tests/t2");
    const save = await screen.findByRole("button", { name: "Save marks" });
    expect(save).toBeDisabled();
    await user.type(await screen.findByLabelText("Marks of Asha Verma"), "25");
    expect(screen.getByRole("alert")).toHaveTextContent("Marks are out of 20");
    expect(save).toBeDisabled();
    await user.clear(screen.getByLabelText("Marks of Asha Verma"));
    await user.type(screen.getByLabelText("Marks of Asha Verma"), "15");
    // Ticking Absent and unticking it again keeps what was typed (2026-12-23); ticked, only "absent" is sent.
    await user.type(screen.getByLabelText("Marks of Kabir Rao"), "7");
    await user.click(screen.getByLabelText("Kabir Rao was absent"));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    expect(screen.getByLabelText("Marks of Kabir Rao")).toBeDisabled();
    await user.click(screen.getByLabelText("Kabir Rao was absent"));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    expect(screen.getByLabelText("Marks of Kabir Rao")).toHaveValue("7");
    await user.click(screen.getByLabelText("Kabir Rao was absent"));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await user.click(save);
    await user.click(within(await screen.findByRole("dialog", { name: "Are you sure?" })).getByRole("button", { name: "Yes, save" }));
    await waitFor(() => expect(calls.filter((c) => c.method === "PUT")).toHaveLength(1));
    expect(calls.find((c) => c.method === "PUT")?.body).toEqual({ marks: [{ studentId: "s1", marks: 15, absent: false }, { studentId: "s2", marks: null, absent: true }] });
    expect(await screen.findByRole("dialog", { name: "Marks saved" })).toHaveTextContent("75%");
    expect(router.state.location.pathname).toBe("/class-tests/t2");
  });

  it("marks in are changed for 15 minutes; Save asks first, sends only the child changed, and the record is behind Changed once (2026-12-29)", async () => {
    const held = { ...DUE, marked: 2, detailsOpen: false };
    const till = new Date(Date.now() + 5 * 60_000).toISOString();
    const sheet = sheetOf(held, [15, 12]);
    const line = (from: string | null, to: string, at: string) => ({ from, to, at, by: "Meena Singh", role: "teacher" });
    const history = [line(null, "14 / 20", "2026-12-06T05:02:00.000Z"), line("14 / 20", "15 / 20", "2026-12-06T05:10:00.000Z")];
    const students = sheet.students.map((s, i) => ({ ...s, locked: false, changeableUntil: till, history: i === 0 ? history : [] }));
    const { user, calls } = openTests({
      extra: { "GET /classroom/tests/t2": () => ({ ...sheet, canMark: true, students }), "PUT /classroom/tests/t2/marks": () => ({ ...sheetOf(held, [16, 12]), canMark: true }) },
      at: "/class-tests/t2",
    });
    const box = await screen.findByLabelText("Marks of Asha Verma");
    expect(screen.getByText(/^Change till \d/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Changed once: marks of Asha Verma" }));
    const record = await screen.findByRole("dialog", { name: "Marks of Asha Verma" });
    expect(within(record).getAllByRole("listitem").map((l) => l.textContent)).toEqual(["Entered 14 / 206 Dec, 10:32 am by Meena Singh", "14 / 20 → 15 / 206 Dec, 10:40 am by Meena Singh"]);
    await user.click(within(record).getAllByRole("button", { name: "Close" })[0]);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Marks of Asha Verma" })).not.toBeInTheDocument());
    await user.clear(box);
    await user.type(box, "16");
    await user.click(screen.getByRole("button", { name: "Save marks" }));
    const ask = await screen.findByRole("dialog", { name: "Are you sure?" });
    expect(ask).toHaveTextContent("15 minutes");
    await user.click(within(ask).getByRole("button", { name: "Yes, save" }));
    await waitFor(() => expect(calls.filter((c) => c.method === "PUT")).toHaveLength(1));
    expect(calls.find((c) => c.method === "PUT")?.body).toEqual({ marks: [{ studentId: "s1", marks: 16, absent: false }] });
  });

  it("marks past their 15 minutes cannot be typed over and have a Request; a child with no mark yet still can be filled in (2026-12-29)", async () => {
    const held = { ...DUE, marked: 1, detailsOpen: false };
    const sheet = sheetOf(held, [15, null]);
    openTests({
      extra: { "GET /classroom/tests/t2": () => ({ ...sheet, canMark: true, students: sheet.students.map((s, i) => ({ ...s, locked: i === 0, history: [] })) }), "GET /requests/mine": () => ({ items: [], pending: 0 }) },
      at: "/class-tests/t2",
    });
    expect(await screen.findByRole("button", { name: "Request to change Marks of Asha Verma" })).toBeInTheDocument();
    expect(await screen.findByLabelText("Marks of Asha Verma")).toBeDisabled();
    expect(screen.getByLabelText("Asha Verma was absent")).toBeDisabled();
    expect(screen.getByLabelText("Marks of Kabir Rao")).toBeEnabled();
  });

  it("a test still to come opens with the children's names only", async () => {
    const { user, router } = openTests({ extra: { "GET /classroom/tests/t1": () => sheetOf(COMING, [null, null]) } });
    await user.click(await card(/English: Poems/));
    expect(router.state.location.pathname).toBe("/class-tests/t1");
    const table = await screen.findByRole("table", { name: "Children for English: Poems" });
    expect(within(table).getByText("Asha Verma")).toBeInTheDocument();
    expect(within(table).queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save marks" })).not.toBeInTheDocument();
    expect(screen.getByText(/Marks are entered from/)).toBeInTheDocument();
  });

  it("a test with marks has no Take away: it can only be changed", async () => {
    openTests({ extra: { "GET /classroom/tests/all": () => ({ items: [DUE, { ...IN, canWrite: true }], classes: UNITS }) } });
    const marked = await card(/English: Letters/);
    expect(within(marked).queryByRole("button", { name: /Take away/ })).not.toBeInTheDocument();
    expect(within(marked).getByRole("button", { name: "Change English: Letters, Class 8" })).toBeInTheDocument();
    expect(within(await card(/Mathematics: Fractions/)).getByRole("button", { name: /Take away/ })).toBeInTheDocument();
  });

  it("the subject's teacher changes a test's day, topic and marks; the class and the subject stay", async () => {
    const { calls, user } = openTests({ extra: { "PATCH /classroom/tests/t2": () => ({ ...DUE, topic: "Decimals" }) } });
    await user.click(within(await card(/Mathematics: Fractions/)).getByRole("button", { name: "Change Mathematics: Fractions, Class 5" }));
    const dialog = await screen.findByRole("dialog", { name: "Change test" });
    expect(within(dialog).queryByLabelText(/^Subject/)).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Out of/)).toHaveValue("20");
    const topic = within(dialog).getByLabelText(/^Topic/);
    expect(topic).toHaveValue("Fractions");
    await user.clear(topic);
    await user.type(topic, "Decimals");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.filter((c) => c.method === "PATCH")).toHaveLength(1));
    expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ date: DUE.date, topic: "Decimals", maxMarks: 20 });
    expect(await screen.findByRole("dialog", { name: "Test changed" })).toBeInTheDocument();
  });

  it("says under the day what the server refused about it", async () => {
    const { user } = openTests({
      extra: {
        "POST /classroom/tests": () =>
          new Response(JSON.stringify({ success: false, message: "Invalid request data", code: "VALIDATION_ERROR", details: [{ path: "date", message: "That day is not in the school year" }] }), { status: 400, headers: { "Content-Type": "application/json" } }),
      },
    });
    await user.click(await screen.findByRole("button", { name: "Add a test" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a test" });
    await user.click(within(dialog).getByRole("button", { name: "Tomorrow" }));
    await user.type(within(dialog).getByLabelText(/^Topic/), "Decimals");
    await user.type(within(dialog).getByLabelText(/^Out of/), "25");
    await user.click(within(dialog).getByRole("button", { name: "Add test" }));
    expect(await within(dialog).findByText("That day is not in the school year")).toBeInTheDocument();
    expect(within(dialog).queryByText("Invalid request data")).not.toBeInTheDocument();
  });

  it("takes no day that has passed (2026-12-13): typed behind today, it says so and sends nothing", async () => {
    const { calls, user } = openTests();
    await user.click(await screen.findByRole("button", { name: "Add a test" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a test" });
    const [year, month, day] = addDays(today, -3).split("-");
    const boxes = within(dialog).getAllByRole("spinbutton");
    for (const [i, text] of [day, month, year].entries()) await user.type(boxes[i], text);
    await user.type(within(dialog).getByLabelText(/^Topic/), "Decimals");
    await user.type(within(dialog).getByLabelText(/^Out of/), "25");
    await user.click(within(dialog).getByRole("button", { name: "Add test" }));
    expect(await within(dialog).findByText("That day has passed: choose today or a later day")).toBeInTheDocument();
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });

  it("says a holiday declared since on the test, and keeps a test whose only marked child has left (2026-12-13)", async () => {
    const coming = test("t1", { holiday: "Heavy rain" });
    const left = test("t2", { subjectId: "maths", subjectName: "Mathematics", topic: "Fractions", date: addDays(today, -1), marked: 0, hasMarks: true, average: 60, children: 1 });
    openTests({ extra: { "GET /classroom/tests/all": () => ({ items: [coming, left], classes: UNITS }) } });
    expect(within(await card(/English: Poems/)).getByText("Holiday: Heavy rain")).toBeInTheDocument();
    const held = await card(/Mathematics: Fractions/);
    expect(within(held).getByText("Average 60%")).toBeInTheDocument();
    expect(within(held).getByText("0 of 1")).toBeInTheDocument();
    expect(within(held).queryByRole("button", { name: /Take away/ })).not.toBeInTheDocument();
  });

  it("does not offer a day without school for a test, and says so when one is typed (2026-12-13)", async () => {
    const off = addDays(today, 4);
    const { calls, user } = openTests({ extra: { "GET /classroom/days-off": () => ({ items: [{ date: today, reason: "Sunday" }, { date: off, reason: "Founders Day" }] }) } });
    await user.click(await screen.findByRole("button", { name: "Add a test" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a test" });
    // Today is off: it is not offered in one click.
    await waitFor(() => expect(within(dialog).queryByRole("button", { name: "Today" })).not.toBeInTheDocument());
    const [year, month, day] = off.split("-");
    const boxes = within(dialog).getAllByRole("spinbutton");
    for (const [i, text] of [day, month, year].entries()) await user.type(boxes[i], text);
    await user.type(within(dialog).getByLabelText(/^Topic/), "Decimals");
    await user.type(within(dialog).getByLabelText(/^Out of/), "25");
    await user.click(within(dialog).getByRole("button", { name: "Add test" }));
    expect(await within(dialog).findByText("No school that day (Founders Day): choose another day")).toBeInTheDocument();
    expect(calls.filter((x) => x.method === "POST")).toHaveLength(0);
    expect(calls.find((x) => x.path === "/classroom/days-off")?.query).toBe("?classId=c5&for=test");
  });

  it("says an event or an exam day in the server's words and asks for another day (2026-12-18)", async () => {
    const off = addDays(today, 4);
    const { calls, user } = openTests({ extra: { "GET /classroom/days-off": () => ({ items: [{ date: off, reason: "Sports Day", message: "19 Dec has Sports Day" }] }) } });
    await user.click(await screen.findByRole("button", { name: "Add a test" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a test" });
    const [year, month, day] = off.split("-");
    const boxes = within(dialog).getAllByRole("spinbutton");
    for (const [i, text] of [day, month, year].entries()) await user.type(boxes[i], text);
    await user.type(within(dialog).getByLabelText(/^Topic/), "Decimals");
    await user.type(within(dialog).getByLabelText(/^Out of/), "25");
    await user.click(within(dialog).getByRole("button", { name: "Add test" }));
    expect(await within(dialog).findByText("19 Dec has Sports Day: choose another day")).toBeInTheDocument();
    expect(calls.filter((x) => x.method === "POST")).toHaveLength(0);
  });

  it("has no pencil on a test whose day, topic and size are closed: held, with marks in (2026-12-18)", async () => {
    openTests({ extra: { "GET /classroom/tests/all": () => ({ items: [{ ...DUE, detailsOpen: false }, { ...COMING, detailsOpen: true }], classes: UNITS }) } });
    expect(within(await card(/Mathematics: Fractions/)).queryByRole("button", { name: /^Change Mathematics/ })).not.toBeInTheDocument();
    expect(within(await card(/English: Poems/)).getByRole("button", { name: "Change English: Poems, Class 5" })).toBeInTheDocument();
  });

  it("says so when there is no class test yet", async () => {
    openTests({ extra: { "GET /classroom/tests/all": () => ({ items: [], classes: [] }) } });
    expect(await screen.findByText("No class test yet")).toBeInTheDocument();
  });
});
