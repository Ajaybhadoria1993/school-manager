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
import type { ClassResult, Exam, MarksSheet, ReportState, TeacherMarksheet } from "../../../types";
import MyResultPage from "../MyResultPage";

/**
 * The teacher's Result page (2026-12-04; a tab of Exams at first, then its own row of the menu under Exams: user: "har teacher ke paas marksheet aa jaye blank; exam hote hi sab bachchon ki list; kitne marks aaye aur
 * kitne mein se, dono dynamic; har teacher apne subject ke liye"): one marksheet per paper and class they teach, the children listed, marks and
 * out-of written, one Save.
 */

const exam: Exam = {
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
};
/** An exam with no paper yet, first in the list: Result opens on the one that has papers. */
const BARE: Exam = { ...exam, id: "e0", name: "Annual Exam", paperCount: 0, classCount: 0 };

const row = (paperId: string, classId: string, label: string, subject: string, over: Partial<TeacherMarksheet> = {}): TeacherMarksheet => ({
  paperId,
  classId,
  sectionId: null,
  label,
  subject: { id: `s-${subject}`, name: subject },
  date: "2027-02-15",
  startTime: "09:00",
  topic: null,
  held: true,
  maxMarks: 50,
  children: 2,
  marked: 0,
  ...over,
});
const FIVE = row("p1", "c5", "Class 5", "English");
const EIGHT = row("p1", "c8", "Class 8", "English", { marked: 2 });
const LATER = row("p2", "c5", "Class 5", "Hindi", { date: "2027-02-20", held: false });

/** Hindi is still to come in Class 5, so its report cards are not ready (2026-12-17). */
const WAITING: ReportState = { ready: false, waiting: [{ subject: "Hindi", left: 2 }], canPublish: true, published: null };

const CLASS5: ClassResult & { report: ReportState } = {
  report: WAITING,
  classId: "c5",
  sectionId: null,
  label: "Class 5",
  papers: [
    { id: "p1", subject: { id: "s-English", name: "English" }, date: "2027-02-15", held: true, maxMarks: 50, marked: 2 },
    { id: "p2", subject: { id: "s-Hindi", name: "Hindi" }, date: "2027-02-20", held: false, maxMarks: 50, marked: 0 },
  ],
  students: [
    { id: "a", name: "Asha Verma", admissionNumber: "A1", rollNumber: 1, results: [{ marks: 40, absent: false, outOf: 50 }, null], total: 40, outOf: 50, percent: 80 },
    { id: "k", name: "Kabir Rao", admissionNumber: "A2", rollNumber: 2, results: [{ marks: null, absent: true, outOf: 50 }, null], total: 0, outOf: 50, percent: 0 },
  ],
};

const marks = (r: TeacherMarksheet, over: Partial<MarksSheet> = {}): MarksSheet => ({
  paperId: r.paperId,
  label: r.label,
  exam: { id: "e1", name: exam.name },
  subject: r.subject,
  date: r.date,
  startTime: r.startTime,
  endTime: "12:00",
  maxMarks: r.maxMarks,
  topic: null,
  held: r.held,
  canWrite: true,
  marked: 0,
  average: null,
  students: [
    { id: "a", name: "Asha Verma", admissionNumber: "A1", rollNumber: 1, marks: null, absent: false },
    { id: "k", name: "Kabir Rao", admissionNumber: "A2", rollNumber: 2, marks: null, absent: false },
  ],
  ...over,
});

function openPage({ at = "/my-results", sheets = [EIGHT, FIVE, LATER], extra = {} as Record<string, Handler> } = {}) {
  signInAs("teacher", ["exams.view", "exams.marks"]);
  const calls = fakeApi({
    "GET /exams/teacher": () => ({ items: [BARE, exam], exam: null }),
    "GET /exams/teacher/results": () => ({ exam: { id: "e1", name: exam.name }, sheets }),
    "GET /exams/papers/p1/marks": (_b, query) => marks(query.get("classId") === "c8" ? EIGHT : FIVE),
    "GET /exams/papers/p2/marks": () => marks(LATER),
    "PUT /exams/papers/p1/marks": () => marks(FIVE, { average: 80, maxMarks: 100, marked: 2 }),
    ...extra,
  });
  const router = createMemoryRouter([{ path: "/my-results", element: <MyResultPage /> }], { initialEntries: [at] });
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

const table = () => screen.findByRole("table", { name: /Marks of/ });
const box = (name: string) => screen.getByRole("textbox", { name: `Marks of ${name}` });
const outOf = () => screen.getByRole("textbox", { name: "Out of" });
const save = () => screen.getByRole("button", { name: "Save marks" });
const reads = (calls: { method: string; path: string; query: string }[]) => calls.map((c) => `${c.method} ${c.path}${c.query}`);

/** A teacher is asked first (2026-12-08, docs/requests.md): marks saved are changed only with the admin's leave. */
async function yesSave(user: ReturnType<typeof userEvent.setup>) {
  const ask = await screen.findByRole("dialog", { name: "Are you sure?" });
  await user.click(within(ask).getByRole("button", { name: "Yes, save" }));
}

describe("a teacher's Result page", () => {
  it("is called Result, with the exam on the same line as the marksheet", async () => {
    openPage();
    await table();
    expect(screen.getByRole("heading", { name: "Add marks" })).toBeInTheDocument();
    const line = document.querySelector("[data-filters]") as HTMLElement;
    expect(line).toHaveTextContent("Half-Yearly Exam");
    expect(line).toHaveTextContent("Marksheet");
    expect(line).toHaveTextContent("Out of");
  });

  it("opens the first marksheet whose marks are due: every child with a blank box, out of the paper's marks", async () => {
    const { calls } = openPage();
    expect(await table()).toHaveAccessibleName("Marks of English, Class 5");
    expect(box("Asha Verma")).toHaveValue("");
    expect(box("Kabir Rao")).toHaveValue("");
    expect(outOf()).toHaveValue("50");
    expect(save()).toBeDisabled();
    expect(reads(calls).filter((c) => !c.endsWith("/exams/teacher"))).toEqual(["GET /exams/teacher/results?examId=e1", "GET /exams/papers/p1/marks?classId=c5&sectionId=none", "GET /students/tags"]);
  });

  it("saves the marks and the out-of the teacher writes", async () => {
    const { calls, user } = openPage();
    await table();
    await user.clear(outOf());
    await user.type(outOf(), "100");
    await user.type(box("Asha Verma"), "80");
    await user.click(screen.getByRole("checkbox", { name: "Kabir Rao was absent" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    expect(box("Kabir Rao")).toBeDisabled();
    await user.click(save());
    await yesSave(user);
    await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true));
    expect(calls.find((c) => c.method === "PUT")!.body).toEqual({
      classId: "c5",
      sectionId: null,
      maxMarks: 100,
      marks: [
        { studentId: "a", marks: 80, absent: false },
        { studentId: "k", marks: null, absent: true },
      ],
    });
    expect(await screen.findByText(/Class average 80%/)).toBeInTheDocument();
  });

  it("ticking Absent and unticking it again brings back what was typed, and it is saved (2026-12-23)", async () => {
    const { calls, user } = openPage();
    await table();
    await user.type(box("Kabir Rao"), "45");
    await user.click(screen.getByRole("checkbox", { name: "Kabir Rao was absent" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    expect(box("Kabir Rao")).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "Kabir Rao was absent" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    expect(box("Kabir Rao")).toBeEnabled();
    expect(box("Kabir Rao")).toHaveValue("45");
    await user.click(save());
    await yesSave(user);
    await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true));
    expect((calls.find((c) => c.method === "PUT")!.body as { marks: unknown[] }).marks).toContainEqual({ studentId: "k", marks: 45, absent: false });
  });

  it("holds the marks to the out-of before asking the server", async () => {
    const { calls, user } = openPage();
    await table();
    await user.type(box("Asha Verma"), "51");
    expect(screen.getByText("Marks are out of 50")).toBeInTheDocument();
    expect(save()).toBeDisabled();
    await user.clear(box("Asha Verma"));
    await user.type(box("Asha Verma"), "4.2");
    expect(screen.getByText("Marks are whole or half marks")).toBeInTheDocument();
    expect(save()).toBeDisabled();
    await user.clear(outOf());
    expect(screen.getByText("Write what the paper is out of")).toBeInTheDocument();
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
  });

  it("another marksheet is chosen from one list that says where each stands; what is typed is kept until saved", async () => {
    const { router, user } = openPage();
    await table();
    await user.type(box("Asha Verma"), "12");
    await user.click(document.getElementById("result-sheet")!);
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual([
      "Class 8 · English · 15 Feb · 2 of 2 entered",
      "Class 5 · English · 15 Feb · not saved",
      "Class 5 · Hindi · 20 Feb · not held yet",
    ]);
    await user.click(screen.getByRole("option", { name: /Class 8/ }));
    await waitFor(() => expect(screen.getByRole("table", { name: "Marks of English, Class 8" })).toBeInTheDocument());
    expect(box("Asha Verma")).toHaveValue("");
    expect(router.state.location.search).toContain("sheet=p1%3Ac8%3Anone");
    await user.click(document.getElementById("result-sheet")!);
    await user.click(await screen.findByRole("option", { name: /Class 5 · English/ }));
    await waitFor(() => expect(box("Asha Verma")).toHaveValue("12"));
  });

  it("a paper that is not held yet shows its blank sheet, closed", async () => {
    openPage({ sheets: [LATER] });
    expect(await table()).toHaveAccessibleName("Marks of Hindi, Class 5");
    expect(box("Asha Verma")).toBeDisabled();
    expect(outOf()).toBeDisabled();
    expect(screen.getByText("Marks are entered from Sat, 20 Feb")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save marks" })).not.toBeInTheDocument();
  });

  it("shows what is wrong beside the Save button, so the table does not move", async () => {
    const { user } = openPage();
    await table();
    await user.type(box("Asha Verma"), "51");
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Marks are out of 50");
    expect(save().parentElement).toContainElement(alert);
    expect(alert.className).toContain("absolute");
  });

  it("finds a student by name; what is typed for the others stays and is saved with them", async () => {
    const { calls, user } = openPage();
    await table();
    await user.type(box("Asha Verma"), "30");
    await user.type(screen.getByRole("searchbox", { name: "Student" }), "kab");
    expect(screen.queryByRole("textbox", { name: "Marks of Asha Verma" })).not.toBeInTheDocument();
    await user.type(box("Kabir Rao"), "20");
    await user.click(save());
    await yesSave(user);
    await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true));
    expect((calls.find((c) => c.method === "PUT")!.body as { marks: object[] }).marks).toEqual([
      { studentId: "a", marks: 30, absent: false },
      { studentId: "k", marks: 20, absent: false },
    ]);
    await user.type(screen.getByRole("searchbox", { name: "Student" }), "zz");
    expect(screen.getByText("No student on this marksheet matches that")).toBeInTheDocument();
  });

  it("says what the server refuses", async () => {
    const { user } = openPage({ extra: { "PUT /exams/papers/p1/marks": () => new Response(JSON.stringify({ success: false, message: "A child in this list is not in this class.", code: "NOT_IN_CLASS" }), { status: 400, headers: { "Content-Type": "application/json" } }) } });
    await table();
    await user.type(box("Asha Verma"), "10");
    await user.click(save());
    await yesSave(user);
    expect(await screen.findByText("A child in this list is not in this class.")).toBeInTheDocument();
    expect(box("Asha Verma")).toHaveValue("10");
  });

  it("says when the teacher has no paper to mark in the exam", async () => {
    openPage({ sheets: [] });
    expect(await screen.findByText("No paper of this exam is of a subject you teach")).toBeInTheDocument();
    expect(within(document.body).queryByRole("table")).not.toBeInTheDocument();
  });

  it("gives a class teacher a My class tab: every subject a column and every child a row, the subject not held yet blank with its day", async () => {
    const { user, calls } = openPage({
      extra: {
        "GET /exams/teacher/results": () => ({ exam: { id: "e1", name: exam.name }, sheets: [FIVE], heldClasses: 1 }),
        "GET /exams/teacher/class-results": () => ({ exam: { id: "e1", name: exam.name }, classes: [CLASS5] }),
      },
    });
    await table();
    await user.click(screen.getByRole("tab", { name: "My class" }));
    const sheet = await screen.findByRole("table", { name: "Result of Class 5" });
    expect(within(sheet).getByRole("columnheader", { name: /English/ })).toHaveTextContent("out of 50");
    expect(within(sheet).getByRole("columnheader", { name: /Hindi/ })).toHaveTextContent("on 20 Feb");
    const asha = within(sheet).getByRole("row", { name: /Asha Verma/ });
    expect(asha).toHaveTextContent("40");
    expect(asha).toHaveTextContent("40 / 50");
    expect(asha).toHaveTextContent("80%");
    expect(within(sheet).getByRole("row", { name: /Kabir Rao/ })).toHaveTextContent("Absent");
    // Read only: no marks box on it.
    expect(within(sheet).queryByRole("textbox")).not.toBeInTheDocument();
    expect(reads(calls).filter((c) => c.includes("class-results"))).toEqual(["GET /exams/teacher/class-results?examId=e1"]);
  });

  it("has no My class tab for a teacher who holds no class, and opens My class for a class teacher who teaches no subject here", async () => {
    openPage();
    await table();
    expect(screen.queryByRole("tab", { name: "My class" })).not.toBeInTheDocument();
    cleanup();
    openPage({
      sheets: [],
      extra: {
        "GET /exams/teacher/results": () => ({ exam: { id: "e1", name: exam.name }, sheets: [], heldClasses: 1 }),
        "GET /exams/teacher/class-results": () => ({ exam: { id: "e1", name: exam.name }, classes: [CLASS5] }),
      },
    });
    expect(await screen.findByRole("table", { name: "Result of Class 5" })).toBeInTheDocument();
  });

  it("chooses the exam by a click on its name", async () => {
    const { user, calls } = openPage();
    await table();
    await user.click(screen.getByRole("radio", { name: "Annual Exam" }));
    await waitFor(() => expect(reads(calls)).toContain("GET /exams/teacher/results?examId=e0"));
  });
});

describe("a subject with lines on the school's marksheet (Written, Oral)", () => {
  const LINES = [
    { name: "Written", max: 80 },
    { name: "Oral", max: 20 },
  ];
  const lined = () => marks(FIVE, { lines: LINES, maxMarks: 100 });
  const at = "/my-results?sheet=p1:c5:none";

  it("gives each child a box for every line, out of what the lines add up to, and sends them line by line", async () => {
    const { calls, user } = openPage({ at, extra: { "GET /exams/papers/p1/marks": lined, "PUT /exams/papers/p1/marks": lined } });
    await table();
    expect(screen.getByRole("columnheader", { name: "Written / 80" })).toBeInTheDocument();
    expect(outOf()).toHaveValue("100");
    expect(outOf()).toBeDisabled();
    await user.type(screen.getByRole("textbox", { name: "Written of Asha Verma" }), "60");
    expect(screen.getByRole("alert")).toHaveTextContent("Fill every box of a child");
    expect(save()).toBeDisabled();
    await user.type(screen.getByRole("textbox", { name: "Oral of Asha Verma" }), "25");
    expect(screen.getByRole("alert")).toHaveTextContent("Oral is out of 20");
    await user.clear(screen.getByRole("textbox", { name: "Oral of Asha Verma" }));
    await user.type(screen.getByRole("textbox", { name: "Oral of Asha Verma" }), "15");
    await user.click(screen.getByRole("checkbox", { name: "Kabir Rao was absent" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await user.click(save());
    await yesSave(user);
    await waitFor(() => expect(calls.find((c) => c.method === "PUT")).toBeDefined());
    expect(calls.find((c) => c.method === "PUT")!.body).toMatchObject({
      maxMarks: 100,
      marks: [
        { studentId: "a", marks: null, absent: false, parts: [{ name: "Written", marks: 60, grade: null }, { name: "Oral", marks: 15, grade: null }] },
        // Absent in all: each line says it (the server keeps it as absent in the paper).
        { studentId: "k", marks: null, parts: [{ name: "Written", marks: null, absent: true }, { name: "Oral", marks: null, absent: true }] },
      ],
    });
  });

  it("the class's marksheets open from My class, with each child's own marks, and say what was left off", async () => {
    const child = {
      id: "a",
      name: "Asha Verma",
      admissionNumber: "ADM-2026-0001",
      rollNumber: 1,
      fields: [{ label: "Student Name", value: "Asha Verma", size: "full" }],
      sheet: { columns: [{ label: "TERM - I", max: 100 }], rowMax: 100, lines: [{ label: "English Written", cells: ["63"], total: "63" }], graded: [], totalRow: ["63"], percentages: ["79%"], grandTotal: "63", grandPercentage: "79%", groups: [], total: "63", outOf: 80, percent: "79%" },
      summary: [{ label: "Percentage", value: "79%" }],
    };
    const sheets = {
      label: "Class 5",
      school: { name: "Demo Public School", address: null, email: null, phone: null, topLine: null, logoUrl: "", session: "2026-2027" },
      letterhead: { layout: "classic", color: "#1e2a6e", textSize: "medium", title: "REPORT", titleColor: null, showSession: false, fieldStyle: "lines", signaturesInTable: false, watermarkLogo: false, watermarkName: false, name: null, topLine: null, address: null, email: null, phone: null, showLogo: false, signatures: [], footerNote: null },
      boardLogo: null,
      template: { studentFields: [], columns: [{ label: "TERM - I", counts: 100 }], subjects: [], summary: [{ key: "total", label: "Total marks" }], tableTitle: null, totalColumn: null, totalRow: "Total", percentageRow: null, summaryPairs: false },
      unplaced: ["Unit Test 1"],
      students: [child],
    };
    const { calls, user } = openPage({
      extra: {
        "GET /exams/teacher/results": () => ({ exam: { id: "e1", name: exam.name }, sheets: [FIVE], heldClasses: 1 }),
        "GET /exams/teacher/class-results": () => ({ exam: { id: "e1", name: exam.name }, classes: [CLASS5] }),
        "GET /exams/marksheets": () => sheets,
      },
    });
    await user.click(await screen.findByRole("tab", { name: "My class" }));
    // There before every mark is in: it fills as they come.
    await user.click(await screen.findByRole("button", { name: "Marksheets" }));
    const paper = await screen.findByRole("article", { name: "Marksheet of Asha Verma" });
    expect(within(paper).getByRole("row", { name: /English Written/ })).toHaveTextContent("63");
    expect(paper).toHaveTextContent("Demo Public School");
    expect(screen.getByRole("alert")).toHaveTextContent("Not on these sheets, which hold 12 exams: Unit Test 1.");
    expect(calls.some((c) => c.path === "/exams/marksheets")).toBe(true);
  });
});

describe("marks or grades, as the school admin chose", () => {
  const scale = [
    { name: "Star", from: 75, to: 100 },
    { name: "Good", from: 0, to: 74 },
  ];
  const at = "/my-results?sheet=p1:c5:none";
  const opened = (over: Partial<MarksSheet>) => {
    const sheet = () => marks(FIVE, { scale, maxMarks: 100, ...over });
    return openPage({ at, extra: { "GET /exams/papers/p1/marks": sheet, "PUT /exams/papers/p1/marks": sheet } });
  };
  const sent = (calls: { method: string; body?: unknown }[]) => (calls.find((c) => c.method === "PUT")!.body as { marks: unknown[] }).marks;
  const pick = async (user: ReturnType<typeof userEvent.setup>, box: string, option: string) => {
    await user.click(screen.getByRole("button", { name: new RegExp(box) }));
    await user.click(screen.getByRole("option", { name: option }));
  };

  it("grades only: each child takes one of the school's grades, and there is no box for a number", async () => {
    const { calls, user } = opened({ give: "grades" });
    await table();
    expect(screen.getByRole("columnheader", { name: "Grade" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Marks of Asha Verma" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Fill in/ })).not.toBeInTheDocument();
    await pick(user, "Grade of Asha Verma", "Star");
    await user.click(save());
    await yesSave(user);
    await waitFor(() => expect(calls.find((c) => c.method === "PUT")).toBeDefined());
    expect(sent(calls)[0]).toEqual({ studentId: "a", marks: null, grade: "Star", absent: false });
  });

  it("marks only: there is no grade to choose", async () => {
    opened({ give: "marks" });
    await table();
    expect(box("Asha Verma")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Grade of/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Fill in/ })).not.toBeInTheDocument();
  });

  it("the teacher chooses: marks to start with, grades when picked", async () => {
    const { user } = opened({ give: "either" });
    await table();
    expect(box("Asha Verma")).toBeInTheDocument();
    await pick(user, "Fill in", "Grades");
    expect(screen.getByRole("button", { name: /Grade of Asha Verma/ })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Marks of Asha Verma" })).not.toBeInTheDocument();
  });

  it("a number typed over a saved grade says the grade is gone", async () => {
    const students = [{ id: "a", name: "Asha Verma", admissionNumber: "A1", rollNumber: 1, marks: 88, absent: false, grade: "Star" }];
    const { calls, user } = opened({ give: "either", students });
    await table();
    // A sheet with grades in it opens on grades.
    expect(screen.getByRole("button", { name: /Grade of Asha Verma/ })).toHaveTextContent("Star");
    await pick(user, "Fill in", "Marks");
    await user.clear(box("Asha Verma"));
    await user.type(box("Asha Verma"), "70");
    await user.click(save());
    await yesSave(user);
    await waitFor(() => expect(calls.find((c) => c.method === "PUT")).toBeDefined());
    expect(sent(calls)[0]).toEqual({ studentId: "a", marks: 70, absent: false, grade: null });
  });

  it("line by line: every line takes a grade when the school gives grades", async () => {
    const lines = [{ name: "Written", max: 80 }, { name: "Oral", max: 20 }];
    const { calls, user } = opened({ give: "grades", lines });
    await table();
    await pick(user, "Written of Asha Verma", "Star");
    await pick(user, "Oral of Asha Verma", "Good");
    await user.click(save());
    await yesSave(user);
    await waitFor(() => expect(calls.find((c) => c.method === "PUT")).toBeDefined());
    expect(sent(calls)[0]).toMatchObject({ studentId: "a", parts: [{ name: "Written", marks: null, grade: "Star" }, { name: "Oral", marks: null, grade: "Good" }] });
  });
});
