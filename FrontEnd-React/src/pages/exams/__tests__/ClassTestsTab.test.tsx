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
import MyResultPage from "../MyResultPage";
import ResultsPage from "../../school/Results";

/**
 * The Class tests tab of the Result pages (2026-12-09, the owner: "class test / unit test teacher decide kare; class teacher, admin aur jo teacher le raha hai
 * sabko pata ho; admin side bhi ek tab, wahan bhi number daal paye"): the tests of a teacher's classes (all of them for the school), a filter, Add a test.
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
const UNITS: TestUnit[] = [{ classId: "c5", sectionId: null, label: "Class 5", subjects: [{ id: "english", name: "English" }] }];

function openTests({ at = "/my-results?view=tests", page = <MyResultPage />, path = "/my-results", role = "teacher", extra = {} as Record<string, Handler>, classes = UNITS } = {}) {
  signInAs(role as "teacher", ["exams.view", "exams.manage", "classwork.view", "classwork.manage"]);
  const calls = fakeApi({
    "GET /classroom/tests/all": () => ({ items: [COMING, DUE, IN], classes }),
    "GET /exams/teacher": () => ({ items: [], exam: null }),
    "GET /exams": () => ({ items: [] }),
    ...extra,
  });
  const router = createMemoryRouter([{ path, element: page }], { initialEntries: [at] });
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

describe("the Class tests tab", () => {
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

  it("is a tab of Result: the exam results stay on the first", async () => {
    const { user, router } = openTests({ at: "/my-results" });
    await user.click(await screen.findByRole("tab", { name: "Class tests" }));
    expect(await card(/English: Poems/)).toBeInTheDocument();
    expect(router.state.location.search).toContain("view=tests");
    await user.click(screen.getByRole("tab", { name: "Exam results" }));
    expect(router.state.location.search).not.toContain("view=tests");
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

  it("the school reads every class's tests, with the list of children before the day; it sets and marks none", async () => {
    const sheet = { ...COMING, label: "Class 5", students: [{ id: "s1", name: "Asha Verma", marks: null, absent: false }, { id: "s2", name: "Kabir Rao", marks: null, absent: false }] };
    const { user } = openTests({
      at: "/school/results?view=tests",
      path: "/school/results",
      page: <ResultsPage />,
      role: "school_admin",
      classes: [],
      extra: { "GET /classroom/tests/all": () => ({ items: [{ ...COMING, canWrite: false }, { ...DUE, canWrite: false }, IN], classes: [] }), "GET /classroom/tests/t1": () => sheet },
    });
    await card(/English: Poems/);
    expect(screen.queryByRole("button", { name: "Add a test" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Enter marks" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Take away/ })).not.toBeInTheDocument();
    await user.click(within(await card(/English: Poems/)).getByRole("button", { name: "View list" }));
    const dialog = await screen.findByRole("dialog", { name: "Children for English: Poems" });
    expect(within(dialog).getByText("Asha Verma")).toBeInTheDocument();
    expect(within(dialog).getByText("Kabir Rao")).toBeInTheDocument();
    // Marks come after the test: no boxes, no Save.
    expect(within(dialog).queryByLabelText(/Marks of/)).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Save marks" })).not.toBeInTheDocument();
    await user.click(within(dialog).getAllByRole("button", { name: "Close" }).at(-1)!);
    expect(within(await card(/Mathematics: Fractions/)).getByRole("button", { name: "View marks" })).toBeInTheDocument();
  });

  it("says so when there is no class test yet", async () => {
    openTests({ extra: { "GET /classroom/tests/all": () => ({ items: [], classes: [] }) } });
    expect(await screen.findByText("No class test yet")).toBeInTheDocument();
  });
});
