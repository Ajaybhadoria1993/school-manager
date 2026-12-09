import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { ClassResult, ClassSummary, Exam } from "../../../types";
import ResultsPage from "../Results";

/** The Result page (2026-12-04; a tab of Exam at first, then its own row of the menu under Exam: user: "admin side bhi Result tab: sab bachchon ka result, kis class ka kaisa gaya"). */

const AUDIENCE = {
  label: "Whole school",
  departments: [],
  classes: [
    { id: "c1", name: "Class 1", order: 1 },
    { id: "c5", name: "Class 5", order: 5 },
  ],
};
const EXAM: Exam = {
  id: "e1",
  name: "Half-Yearly Exam",
  type: "half_yearly",
  typeLabel: "Half-yearly exam",
  full: true,
  startDate: "2027-02-15",
  endDate: "2027-02-26",
  schoolHours: null,
  scope: "school",
  note: null,
  reportBefore: null,
  status: "running",
  paperCount: 2,
  classCount: 2,
  audience: AUDIENCE,
};
/** An exam with no paper yet, first in the list: Result opens on the one that has papers. */
const BARE: Exam = { ...EXAM, id: "e0", name: "Annual Exam", paperCount: 0, classCount: 0 };

const CLASSES: ClassSummary[] = [
  { classId: "c1", sectionId: null, label: "Class 1", students: 1, subjects: 1, done: 0, average: null, highest: null },
  { classId: "c5", sectionId: "a", label: "Class 5", students: 2, subjects: 2, done: 1, average: 64, highest: 87 },
];
const FIVE: ClassResult = {
  classId: "c5",
  sectionId: "a",
  label: "Class 5",
  papers: [
    { id: "p1", subject: { id: "s1", name: "English" }, date: "2027-02-15", held: true, maxMarks: 20, marked: 2 },
    { id: "p2", subject: { id: "s2", name: "Mathematics" }, date: "2027-02-20", held: false, maxMarks: 100, marked: 0 },
  ],
  students: [
    { id: "a", name: "Asha Verma", admissionNumber: "A1", rollNumber: 1, results: [{ marks: 18, absent: false, outOf: 20 }, null], total: 18, outOf: 20, percent: 90 },
    { id: "k", name: "Kabir Rao", admissionNumber: "A2", rollNumber: 2, results: [{ marks: null, absent: true, outOf: 20 }, null], total: 0, outOf: 20, percent: 0 },
  ],
};

function openPage({ at = "/school/results", extra = {} as Record<string, Handler> } = {}) {
  signInAs("school_admin");
  const calls = fakeApi({
    "GET /exams": () => ({ items: [BARE, EXAM] }),
    "GET /exams/e1/results": () => ({ classes: CLASSES }),
    "GET /exams/e1/results/class": () => FIVE,
    ...extra,
  });
  const router = createMemoryRouter([{ path: "/school/results", element: <ResultsPage /> }], { initialEntries: [at] });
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

const rowsOf = (table: HTMLElement) =>
  within(table)
    .getAllByRole("row")
    .map((r) => [...r.querySelectorAll("th, td")].map((c) => c.textContent));

describe("the school's Result page", () => {
  it("says how each class did", async () => {
    openPage();
    const table = await screen.findByRole("table", { name: "How each class did" });
    expect(screen.getByRole("heading", { name: "Result" })).toBeInTheDocument();
    // The page has two tabs since 2026-12-09: Exam results and Class tests (the exams are not tabs of it).
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Exam results", "Class tests"]);
    expect(rowsOf(table)).toEqual([
      ["Class", "Students", "Subjects marked", "Class average", "Highest"],
      ["Class 1", "1", "0 of 1", "–", "–"],
      ["Class 5", "2", "1 of 2", "64%", "87%"],
    ]);
  });

  it("opens a class from its row: every child with their marks, total and percent", async () => {
    const { calls, router, user } = openPage();
    await screen.findByRole("table", { name: "How each class did" });
    await user.click(screen.getByRole("button", { name: "Class 5" }));
    const table = await screen.findByRole("table", { name: "Result of Class 5" });
    expect(router.state.location.search).toContain("class=c5");
    expect(router.state.location.search).toContain("section=a");
    expect(calls.at(-1)?.query).toBe("?classId=c5&sectionId=a");
    expect(rowsOf(table)).toEqual([
      ["Roll no.", "Student", "Englishout of 20", "Mathematicsout of 100on 20 Feb", "Total", "Percent"],
      ["1", "Asha VermaA1", "18", "–", "18 / 20", "90%"],
      ["2", "Kabir RaoA2", "Absent", "–", "0 / 20", "0%"],
    ]);
    expect(screen.getByText("2 students · 1 of 2 subjects marked · Average 64% · Highest 87%")).toBeInTheDocument();
  });

  it("finds a student of any class from the front of the page, in their class's own table", async () => {
    const found = { classes: [{ ...FIVE, students: [FIVE.students[0]] }], more: false };
    const { calls, user } = openPage({ extra: { "GET /exams/e1/results/students": () => found } });
    await screen.findByRole("table", { name: "How each class did" });
    await user.type(screen.getByRole("searchbox", { name: "Student" }), "asha");
    const table = await screen.findByRole("table", { name: "Result of Class 5" });
    expect(rowsOf(table).slice(1)).toEqual([["1", "Asha VermaA1", "18", "–", "18 / 20", "90%"]]);
    expect(screen.queryByRole("table", { name: "How each class did" })).not.toBeInTheDocument();
    // Asked once, after the typing stopped.
    expect(calls.filter((c) => c.path === "/exams/e1/results/students").map((c) => c.query)).toEqual(["?q=asha"]);
    await user.clear(screen.getByRole("searchbox", { name: "Student" }));
    expect(await screen.findByRole("table", { name: "How each class did" })).toBeInTheDocument();
  });

  it("says when no student of the exam has that name", async () => {
    const { user } = openPage({ extra: { "GET /exams/e1/results/students": () => ({ classes: [], more: false }) } });
    await screen.findByRole("table", { name: "How each class did" });
    await user.type(screen.getByRole("searchbox", { name: "Student" }), "zz");
    expect(await screen.findByText("No student of this exam matches that")).toBeInTheDocument();
  });

  it("narrows the open class to the name typed, without asking the server again", async () => {
    const { calls, user } = openPage({ at: "/school/results?class=c5&section=a" });
    const table = await screen.findByRole("table", { name: "Result of Class 5" });
    const before = calls.length;
    await user.type(screen.getByRole("searchbox", { name: "Student" }), "kab");
    expect(rowsOf(table).slice(1).map((r) => r[1])).toEqual(["Kabir RaoA2"]);
    expect(calls).toHaveLength(before);
    await user.type(screen.getByRole("searchbox", { name: "Student" }), "zz");
    expect(screen.getByText("No student of this class matches that")).toBeInTheDocument();
  });

  it("goes back to all classes from the Class list", async () => {
    const { user } = openPage({ at: "/school/results?class=c5&section=a" });
    await screen.findByRole("table", { name: "Result of Class 5" });
    await user.click(screen.getByRole("combobox", { name: "Class" }));
    await user.click(await screen.findByRole("option", { name: "All classes" }));
    expect(await screen.findByRole("table", { name: "How each class did" })).toBeInTheDocument();
  });

  it("asks nothing it does not show: the list of exams and the result", async () => {
    const { calls } = openPage();
    await screen.findByRole("table", { name: "How each class did" });
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(["GET /exams", "GET /exams/e1/results"]);
  });

  it("says when the school has no exam", async () => {
    openPage({ extra: { "GET /exams": () => ({ items: [] }) } });
    expect(await screen.findByText("The school has not scheduled an exam yet")).toBeInTheDocument();
  });

  it("says when no paper has been set", async () => {
    openPage({ extra: { "GET /exams/e1/results": () => ({ classes: [] }) } });
    expect(await screen.findByText("No paper has been set yet")).toBeInTheDocument();
  });
});
