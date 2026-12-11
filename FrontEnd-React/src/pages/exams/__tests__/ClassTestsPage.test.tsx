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

const card = (name: RegExp) => screen.findByRole("article", { name });

describe("the Class tests page", () => {
  it("lists every test of the teacher's classes with its class, who set it and where its marks stand", async () => {
    openTests();
    const coming = await card(/English: Poems, Class 5/);
    expect(coming).toHaveTextContent("Set by Dev Patel");
    expect(within(coming).getByText("Coming")).toBeInTheDocument();
    expect(within(await card(/Mathematics: Fractions/)).getByText("Marks due")).toBeInTheDocument();
    expect(within(await card(/English: Letters, Class 8/)).getByText("Average 80%")).toBeInTheDocument();
    // Marks due: its teacher enters them; marks in and not theirs: only read.
    expect(within(await card(/Mathematics: Fractions/)).getByRole("button", { name: "Enter marks" })).toBeInTheDocument();
    expect(within(await card(/English: Letters/)).getByRole("button", { name: "View marks" })).toBeInTheDocument();
    expect(within(coming).queryByRole("button", { name: "Enter marks" })).not.toBeInTheDocument();
    // The list of the class's children is there before the test day.
    expect(within(coming).getByRole("button", { name: "View list" })).toBeInTheDocument();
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
    expect(screen.getAllByRole("article")).toHaveLength(1);
    expect(screen.getByRole("article")).toHaveTextContent("Fractions");
    await user.click(screen.getByRole("radio", { name: "Coming" }));
    expect(screen.getByRole("article")).toHaveTextContent("Poems");
    await user.click(screen.getByRole("radio", { name: "Marks in" }));
    expect(screen.getByRole("article")).toHaveTextContent("Letters");
    await user.click(screen.getByRole("radio", { name: "All" }));
    expect(screen.getAllByRole("article")).toHaveLength(3);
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
    await user.click(within(await card(/English: Letters/)).getByRole("button", { name: "View marks" }));
    expect(router.state.location.pathname).toBe("/school/class-tests/t3");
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
    await user.click(screen.getByLabelText("Kabir Rao was absent"));
    await user.click(save);
    await waitFor(() => expect(calls.filter((c) => c.method === "PUT")).toHaveLength(1));
    expect(calls.find((c) => c.method === "PUT")?.body).toEqual({ marks: [{ studentId: "s1", marks: 15, absent: false }, { studentId: "s2", marks: null, absent: true }] });
    expect(await screen.findByRole("dialog", { name: "Marks saved" })).toHaveTextContent("75%");
    expect(router.state.location.pathname).toBe("/class-tests/t2");
  });

  it("a test still to come opens with the children's names only", async () => {
    const { user, router } = openTests({ extra: { "GET /classroom/tests/t1": () => sheetOf(COMING, [null, null]) } });
    await user.click(within(await card(/English: Poems/)).getByRole("button", { name: "View list" }));
    expect(router.state.location.pathname).toBe("/class-tests/t1");
    const table = await screen.findByRole("table", { name: "Children for English: Poems" });
    expect(within(table).getByText("Asha Verma")).toBeInTheDocument();
    expect(within(table).queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save marks" })).not.toBeInTheDocument();
    expect(screen.getByText(/Marks are entered from/)).toBeInTheDocument();
  });

  it("says so when there is no class test yet", async () => {
    openTests({ extra: { "GET /classroom/tests/all": () => ({ items: [], classes: [] }) } });
    expect(await screen.findByText("No class test yet")).toBeInTheDocument();
  });
});
