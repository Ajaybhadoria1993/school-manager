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
import type { ClassResult, ClassSummary, Exam, ReleaseSheet, ReportCard, ReportState } from "../../../types";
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

const READY: ReportState = { ready: true, waiting: [], canPublish: true, published: null };
const WAITING_ONE: ReportState = { ready: false, waiting: [{ subject: "English", left: 1 }], canPublish: true, published: null };
const WAITING_TWO: ReportState = { ready: false, waiting: [{ subject: "Mathematics", left: 2 }], canPublish: true, published: null };
const PUBLISHED: ReportState = { ready: true, waiting: [], canPublish: true, published: { at: "2026-12-17T08:30:00.000Z", by: "Meena Singh" } };

const classes = (five: ReportState): ClassSummary[] => [
  { classId: "c1", sectionId: null, label: "Class 1", students: 1, subjects: 1, done: 0, average: null, highest: null, report: WAITING_ONE },
  { classId: "c5", sectionId: "a", label: "Class 5", students: 2, subjects: 2, done: 1, average: 64, highest: 87, report: five },
];
const CLASSES = classes(WAITING_TWO);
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
    // No tabs: class tests have a page of their own (2026-12-11) and the exams are not tabs of it.
    expect(screen.queryAllByRole("tab")).toEqual([]);
    expect(rowsOf(table)).toEqual([
      ["Class", "Students", "Subjects marked", "Class average", "Highest", "Report cards"],
      ["Class 1", "1", "0 of 1", "–", "–", "Waiting"],
      ["Class 5", "2", "1 of 2", "64%", "87%", "Waiting"],
    ]);
  });

  it("opens a class from its row: every child with their marks, total and percent", async () => {
    const { calls, router, user } = openPage();
    await screen.findByRole("table", { name: "How each class did" });
    await user.click(screen.getByRole("button", { name: "Class 5" }));
    const table = await screen.findByRole("table", { name: "Result of Class 5" });
    expect(router.state.location.search).toContain("class=c5");
    expect(router.state.location.search).toContain("section=a");
    expect(calls.filter((c) => c.path !== "/students/tags").at(-1)?.query).toBe("?classId=c5&sectionId=a");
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

const SCHOOL = { name: "Sunrise Public School", address: null, phone: null, email: null, board: "CBSE", affiliationNumber: null, logoUrl: "" };
const card = (id: string, name: string): ReportCard => ({
  school: SCHOOL,
  year: { name: "2026-2027" },
  exam: { id: "e1", name: "Half-Yearly Exam", kind: "half_yearly", startDate: "2027-02-15", endDate: "2027-02-26" },
  student: { id, name, admissionNumber: "A1", rollNumber: 1, className: "Class 5", sectionName: null, sectionCount: 0, dateOfBirth: null, gender: null, fatherName: null, motherName: null, photo: null },
  subjects: [{ subject: "English", marks: 18, outOf: 20, absent: false, percent: 90, grade: "A", passed: true }],
  totals: { marks: 18, outOf: 20, percent: 90, grade: "A", result: "pass" },
  attendance: { present: 80, absent: 10, late: 5, half_day: 0, leave: 5, days: 100, percent: 85 },
  classTeacher: "Meena Singh",
  passPercent: 33,
  gradeBands: [{ min: 0, grade: "E" }],
  remark: null,
  principalName: null,
  generatedOn: "2026-12-17",
});

/**
 * The school publishes a class too (2026-12-17, the owner: "admin ke liye bhi publish button"): the list says where each class's report cards stand, and a class opened
 * from it has the same bar as the class teacher's: what still waits, Preview, Take back. Its one button for the
 * parents is Send to parent app, which publishes the class too (2027-01-01): no Publish beside it.
 */
describe("the school's report cards on the Result page", () => {
  /** A server that keeps where Class 5 stands: publishing and taking back change it, and the list is read again. */
  function openWith(initial: ReportState) {
    let five = initial;
    return openPage({
      at: "/school/results?class=c5&section=a",
      extra: {
        "GET /exams/e1/results": () => ({ classes: classes(five) }),
        "GET /exams/e1/class-report-cards": () => ({ report: five, canRemark: true, items: [card("a", "Asha Verma"), card("k", "Kabir Rao")] }),
        "POST /exams/e1/unpublish": () => (five = READY),
      },
    });
  }
  const bar = () => screen.findByRole("group", { name: "Report cards of Class 5" });

  it("shows where every class stands in a column of the list: Waiting, Published", async () => {
    openPage({ extra: { "GET /exams/e1/results": () => ({ classes: classes(PUBLISHED) }) } });
    const table = await screen.findByRole("table", { name: "How each class did" });
    expect(rowsOf(table).map((r) => r.at(-1))).toEqual(["Report cards", "Waiting", "Published"]);
  });

  it("says Ready for a class whose every mark is in and that is not published yet", async () => {
    openPage({ extra: { "GET /exams/e1/results": () => ({ classes: classes(READY) }) } });
    expect(rowsOf(await screen.findByRole("table", { name: "How each class did" })).map((r) => r.at(-1))).toEqual(["Report cards", "Waiting", "Ready"]);
  });

  it("says which subjects still wait when a class is opened, with no Preview and no Publish yet", async () => {
    openWith(WAITING_TWO);
    const b = await bar();
    expect(b).toHaveTextContent("Marks still to come: Mathematics (2 left)");
    // The school's own marksheet fills as the marks come in, so it is there already.
    expect(within(b).getByRole("button", { name: "Marksheets" })).toBeInTheDocument();
    expect(within(b).queryByRole("button", { name: "Preview report cards" })).not.toBeInTheDocument();
    expect(within(b).queryByRole("button", { name: "Publish" })).not.toBeInTheDocument();
  });

  it("previews every child's card, and offers Send to parent app with no Publish beside it", async () => {
    const { calls, user } = openWith(READY);
    const b = await bar();
    await user.click(within(b).getByRole("button", { name: "Preview report cards" }));
    const dialog = await screen.findByRole("dialog", { name: "Report cards · Class 5" });
    expect(await within(dialog).findByRole("article", { name: "Report card of Asha Verma" })).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(within(await bar()).getByRole("button", { name: "Send to parent app" })).toBeInTheDocument();
    expect(within(await bar()).queryByRole("button", { name: "Publish" })).not.toBeInTheDocument();
    expect(within(await bar()).queryByRole("button", { name: "Take back" })).not.toBeInTheDocument();
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("takes a published class back after asking", async () => {
    const { calls, user } = openWith(PUBLISHED);
    await user.click(within(await bar()).getByRole("button", { name: "Take back" }));
    const ask = await screen.findByRole("dialog", { name: "Take back the report cards of Class 5?" });
    await user.click(within(ask).getByRole("button", { name: "Take back" }));
    expect(await screen.findByText("All marks are in")).toBeInTheDocument();
    expect(within(await bar()).queryByRole("button", { name: "Take back" })).not.toBeInTheDocument();
    expect(calls.find((c) => c.method === "POST")).toMatchObject({ path: "/exams/e1/unpublish", body: { classId: "c5", sectionId: "a" } });
  });

  it("offers a staff member who only reads the results the state and Preview, not Publish", async () => {
    openPage({
      at: "/school/results?class=c5&section=a",
      extra: {
        "GET /exams/e1/results": () => ({ classes: classes({ ...READY, canPublish: false }) }),
        "GET /exams/e1/class-report-cards": () => ({ report: { ...READY, canPublish: false }, canRemark: false, items: [card("a", "Asha Verma")] }),
      },
    });
    const b = await bar();
    expect(within(b).getByRole("button", { name: "Preview report cards" })).toBeInTheDocument();
    expect(within(b).queryByRole("button", { name: "Publish" })).not.toBeInTheDocument();
  });

  it("shows no bar for the whole school, only for a class that is opened", async () => {
    openPage();
    await screen.findByRole("table", { name: "How each class did" });
    expect(screen.queryByRole("group", { name: /Report cards of/ })).not.toBeInTheDocument();
  });
});

/**
 * Send to parent app (2026-12-22, the owner: "by default parent nahi dekh sakta; school fees dekh kar bhej sakta hai, ya kisi bhi condition mein"): the school opens
 * the class, sees what each child owes, and sends whom it chooses.
 */
describe("sending a class's results to the parents' app", () => {
  const SHEET: ReleaseSheet = {
    exam: { id: "e1", name: "Half-Yearly Exam" },
    label: "Class 5",
    ready: true,
    waiting: [],
    published: { at: "2026-12-22T08:30:00.000Z", by: "Meena Singh" },
    everyoneSees: false,
    children: [
      { id: "a", name: "Asha Verma", admissionNumber: "A1", rollNumber: 1, fees: { dueNow: 0, due: 0, hasAccount: true }, sent: null },
      { id: "k", name: "Kabir Rao", admissionNumber: "A2", rollNumber: 2, fees: { dueNow: 1500, due: 1500, hasAccount: true }, sent: null },
      { id: "m", name: "Mira Das", admissionNumber: "A3", rollNumber: 3, fees: { dueNow: 0, due: 0, hasAccount: true }, sent: { at: "2026-12-22T09:00:00.000Z", by: "Anita Rao", withDues: 0 } },
    ],
  };
  const open = (sheet: ReleaseSheet = SHEET) =>
    openPage({
      at: "/school/results?class=c5&section=a",
      extra: {
        "GET /exams/e1/results": () => ({ classes: classes({ ...PUBLISHED, sent: { count: 1, of: 3 } }) }),
        "GET /exams/e1/release": () => sheet,
        "POST /exams/e1/release": () => ({ sent: 1 }),
        "POST /exams/e1/release/withdraw": () => ({ withdrawn: 1 }),
      },
    });
  const dialog = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole("button", { name: "Send to parent app" }));
    // The window is made again when the class has loaded, so take it only after its table is there.
    await screen.findByRole("table", { name: "Results of Class 5 for the parent app" });
    return screen.findByRole("dialog", { name: "Send to parent app · Class 5" });
  };

  it("says on the bar how many parents have it", async () => {
    open();
    expect(await screen.findByText("Sent to the parent app: 1 of 3")).toBeInTheDocument();
  });

  it("ticks the children with no due, asks about who owes with a blank box, and sends only the ticked", async () => {
    const { calls, user } = open();
    const d = await dialog(user);
    expect(await within(d).findByRole("checkbox", { name: "Send Asha Verma" })).toBeChecked();
    expect(within(d).queryByRole("checkbox", { name: "Send Kabir Rao" })).not.toBeInTheDocument();
    expect(within(d).queryByRole("checkbox", { name: "Send Mira Das" })).not.toBeInTheDocument();
    expect(d).toHaveTextContent("Sent 22 Dec by Anita Rao");
    await user.click(within(d).getByRole("button", { name: "Send to parent app" }));
    const ask = await screen.findByRole("dialog", { name: "Send results of Class 5?" });
    expect(ask).toHaveTextContent("The marks and report card of 1 child will go to their parents' app.");
    expect(within(ask).getByRole("checkbox", { name: "Send Kabir Rao" })).not.toBeChecked();
    expect(ask).toHaveTextContent("₹1,500 due");
    await user.click(within(ask).getByRole("button", { name: "Send 1" }));
    await screen.findByText("1 child is sent to the parent app.");
    expect(calls.find((c) => c.method === "POST")).toMatchObject({ path: "/exams/e1/release", body: { classId: "c5", sectionId: "a", studentIds: ["a"], allowDues: false } });
  });

  it("sends a child who owes too once their box is ticked in the question", async () => {
    const { calls, user } = open();
    const d = await dialog(user);
    await user.click(within(d).getByRole("button", { name: "Send to parent app" }));
    const ask = await screen.findByRole("dialog", { name: "Send results of Class 5?" });
    await user.click(within(ask).getByRole("checkbox", { name: "Send Kabir Rao" }));
    await user.click(within(ask).getByRole("button", { name: "Send 2" }));
    await screen.findByText("2 children are sent to the parent app.");
    expect(calls.find((c) => c.method === "POST")?.body).toMatchObject({ studentIds: ["a", "k"], allowDues: true });
  });

  it("takes one child back", async () => {
    const { calls, user } = open();
    const d = await dialog(user);
    await user.click(await within(d).findByRole("button", { name: "Take back Mira Das" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await screen.findByText("Mira Das is taken back from the parent app.");
    expect(calls.find((c) => c.method === "POST")).toMatchObject({ path: "/exams/e1/release/withdraw", body: { studentIds: ["m"] } });
  });

  it("cannot send while marks are still to come, and says what is left", async () => {
    const { user } = open({ ...SHEET, ready: false, waiting: [{ subject: "Mathematics", left: 2 }] });
    const d = await dialog(user);
    expect(await within(d).findByText(/Mathematics \(2 left\)/)).toBeInTheDocument();
    expect(within(d).getByRole("button", { name: "Send to parent app" })).toBeDisabled();
  });

  it("says a class published the old way is seen by every parent, and offers no sending", async () => {
    const { user } = open({ ...SHEET, everyoneSees: true });
    const d = await dialog(user);
    expect(await within(d).findByText(/Every parent of this class already sees/)).toBeInTheDocument();
    expect(within(d).getByRole("button", { name: "Send to parent app" })).toBeDisabled();
  });
});
