import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { yearViewChanged } from "../../../redux/slices/yearViewSlice";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { Exam, ExamDetail, ExamPaper } from "../../../types";
import ExamTimetablePage from "../ExamTimetable";

/**
 * Timetable > Exam timetable for whoever has Test & Exam (2026-12-09, the owner's "Exam Management" reference: "waisa hi UI UX rakho"; the Exam page's
 * Exam Time Table tab is gone): the exam in a list, the figures, the exam itself, the tabs Exam Schedule (a class that opens on the first one, the dates,
 * the class's papers as rows with Edit and Remove, ten to a page, Add another subject) and Instructions. "Today" is Friday 6 Nov 2026.
 */

const C1 = { id: "c1", name: "Class 1", order: 1 };
const C2 = { id: "c2", name: "Class 2", order: 2 };
const EXAM: Exam = {
  id: "e1",
  name: "Unit Test 2",
  type: "unit_test",
  typeLabel: "Unit test",
  full: false,
  startDate: "2026-11-05",
  endDate: "2026-11-27",
  schoolHours: null,
  scope: "classes",
  audience: { label: "Class 1 and Class 2", departments: [], classes: [C1, C2] },
  note: "Bring your own geometry box",
  reportBefore: 45,
  status: "running",
  paperCount: 3,
  classCount: 2,
};
const MATHS = { id: "s1", name: "Mathematics" };
const ENGLISH = { id: "s2", name: "English" };
const paper = (id: string, over: Partial<ExamPaper>): ExamPaper => ({ id, examId: "e1", classIds: ["c1"], classes: [C1], subject: MATHS, date: "2026-11-06", startTime: "09:00", endTime: "09:40", durationMinutes: 40, maxMarks: 50, topic: null, marked: 0, holiday: null, ...over });
const P1 = paper("p1", {});
const P2 = paper("p2", { classIds: ["c1", "c2"], classes: [C1, C2], subject: ENGLISH, date: "2026-11-09", maxMarks: null });
const P3 = paper("p3", { classIds: ["c2"], classes: [C2], subject: MATHS, date: "2026-11-10", topic: "Fractions" });
const detail = (papers: ExamPaper[]): ExamDetail => ({ ...EXAM, audience: EXAM.audience!, papers } as ExamDetail);
const SUBJECTS = { items: [MATHS, ENGLISH, { id: "s3", name: "Lab Practical" }, { id: "s4", name: "Hindi" }, { id: "s5", name: "Science" }].map((s) => ({ ...s, code: null, category: "academic", isActive: true, sections: 1 })) };

function openPage(papers: ExamPaper[] = [P1, P2, P3], extra: Record<string, Handler> = {}, at = "/school/exam-timetable") {
  const calls = fakeApi({
    "GET /exams": () => ({ items: [EXAM], inactive: 0 }),
    "GET /exams/e1": () => detail(papers),
    "GET /academics/structure": () => ({ academicYear: { id: "y", name: "2026-2027" }, settings: { sectionDetailsRequired: false }, departments: [], classes: [{ ...C1, departmentId: null, capacity: null, sections: [] }, { ...C2, departmentId: null, capacity: null, sections: [] }], totals: {} }),
    "GET /subjects": () => SUBJECTS,
    ...extra,
  });
  const router = createMemoryRouter([{ path: "/school/exam-timetable", element: <ExamTimetablePage /> }], { initialEntries: [at] });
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
  signInAs("school_admin");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-06T06:00:00.000Z"));
});

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  store.dispatch(yearViewChanged(null));
  signOut();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET");
const table = (name = "Class 1") => screen.findByRole("table", { name: `Timetable of ${name}` });
// A row is read by its date as the date sheet writes it ("06.11.2026").
const rowOf = (t: HTMLElement, sheetDate: string) => within(t).getByRole("row", { name: new RegExp(sheetDate.replace(/\./g, "\\.")) });
const ALLOTMENTS = {
  rows: [
    { subjectId: "s2", subjectName: "English", subjectActive: true, periodsPerWeek: 5, teacherId: "t2", teacherName: "Dev Patel" },
    { subjectId: "s1", subjectName: "Mathematics", subjectActive: true, periodsPerWeek: 6, teacherId: "t1", teacherName: "Meena Singh" },
    { subjectId: "s4", subjectName: "Hindi", subjectActive: true, periodsPerWeek: 5, teacherId: "t4", teacherName: "Asha Nair" },
    { subjectId: "s5", subjectName: "Science", subjectActive: true, periodsPerWeek: 5 },
  ],
};

const rowNow = (t: HTMLElement) => within(t).getAllByRole("combobox", { name: "Subject" })[0].closest("tr") as HTMLElement;

describe("Exam timetable for the one who runs the exams (2026-12-09)", () => {
  it("has Schedule exam at the top, which goes to the Exam page with its window asked for", async () => {
    const { router, user } = openPage();
    await table();
    expect(screen.queryByRole("link", { name: "Go to Exams" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Schedule exam" }));
    expect(router.state.location.pathname + router.state.location.search).toBe("/school/exams?schedule=1");
  });

  it("is low: the exam and the class on one line at the left, then the class's date sheet, with no tab, cards or banner above", async () => {
    openPage();
    const t = await table();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    // No printed heading over the table (the school, the exam, "Examination Schedule"): the class at the left, the time at the right, then the table.
    expect(screen.queryByText("Examination Schedule")).not.toBeInTheDocument();
    const sheet = screen.getByRole("region", { name: /Date sheet/ });
    expect(within(sheet).getByText("Class 1")).toBeInTheDocument();
    expect(within(sheet).getByText(/^Time: 9:00 AM to 9:40 AM/)).toBeInTheDocument();
    for (const gone of ["Total Exams", "Academic Year", "Total Subjects", "Edit Exam"]) expect(screen.queryByText(gone)).not.toBeInTheDocument();
    const filters = screen.getByRole("combobox", { name: "Class" }).closest("[data-filters]")!;
    expect(within(filters as HTMLElement).getByText("Exam")).toBeInTheDocument();
    // The first class is chosen (not all classes); only the days with a paper are rows, and the Saturday left out between them says Gap.
    expect(screen.getByRole("combobox", { name: "Class" })).toHaveValue("Class 1");
    expect(within(t).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["No.", "Day", "Date", "Subject", "Teacher", "Marks", "Syllabus", "Change"]);
    expect(rowOf(t, "06.11.2026")).toHaveTextContent("Mathematics");
    expect(rowOf(t, "09.11.2026")).toHaveTextContent("English");
    expect(rowOf(t, "07.11.2026")).toHaveTextContent("Gap");
    // The heading, Fri 6, the gap (Sat 7; Sun 8 is a day off), Mon 9: not every day of the exam.
    expect(within(t).getAllByRole("row")).toHaveLength(4);
  });

  it("arrows at the sides of the class box go to the class before and the class after; none before the first or after the last", async () => {
    const { router, user } = openPage();
    await table();
    const prev = screen.getByRole("button", { name: "Previous class" });
    const next = screen.getByRole("button", { name: "Next class" });
    expect(prev).toBeDisabled();
    await user.click(next);
    const t = await table("Class 2");
    expect(within(rowOf(t, "10.11.2026")).getByRole("button", { name: "Syllabus" })).toBeInTheDocument();
    expect(router.state.location.search).toBe("?class=c2");
    expect(screen.getByRole("combobox", { name: "Class" })).toHaveValue("Class 2");
    expect(screen.getByRole("button", { name: "Next class" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Previous class" }));
    await table("Class 1");
    expect(screen.getByRole("combobox", { name: "Class" })).toHaveValue("Class 1");
  });

  it("another class is chosen on the left and shows its own days, kept in the address", async () => {
    const { router, user } = openPage();
    await table();
    await user.click(screen.getByRole("combobox", { name: "Class" }));
    await user.click(await screen.findByRole("option", { name: /^Class 2/ }));
    const t = await table("Class 2");
    expect(within(rowOf(t, "10.11.2026")).getByRole("button", { name: "Syllabus" })).toBeInTheDocument();
    expect(router.state.location.search).toBe("?class=c2");
  });

  it("Add another subject puts a row on the next day: the subject the class studies, the time, the marks (optional)", async () => {
    const { calls, user } = openPage(undefined, { "POST /exams/e1/papers": () => ({ items: [] }), "GET /subjects/allotments": () => ALLOTMENTS });
    const t = await table();
    await user.click(screen.getByRole("button", { name: "Add another subject" }));
    const editing = within(t).getAllByRole("combobox", { name: "Subject" })[0].closest("tr") as HTMLElement;
    // The row has its number at once, the next one (two papers are on the sheet), not a dash that becomes 3 after Save.
    expect(within(editing).getAllByRole("cell")[0]).toHaveTextContent(/^3$/);
    // The time is not changed in the row (no clock, no time boxes): the paper takes the class's time, sent below.
    expect(within(editing).queryByRole("button", { name: "Change the time" })).not.toBeInTheDocument();
    expect(within(editing).queryByLabelText("Starts")).not.toBeInTheDocument();
    // What Class 1 studies and has not got in this exam yet (Mathematics and English are already on its sheet), and nothing else in the list.
    expect(within(editing).queryByRole("button", { name: "Other subject" })).not.toBeInTheDocument();
    await user.click(within(editing).getByRole("combobox", { name: "Subject" }));
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["Hindi", "Science"]);
    await user.keyboard("{Escape}");
    // A subject the school has but this class does not study (a practical), typed in full: Add this picks that same subject, no new one is made.
    await user.click(within(editing).getByRole("combobox", { name: "Subject" }));
    await user.keyboard("Lab Practical");
    await user.click(await screen.findByRole("option", { name: "Add “Lab Practical”" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({
      method: "POST",
      path: "/exams/e1/papers",
      body: { classIds: ["c1"], papers: [{ subjectId: "s3", date: "2026-11-10", startTime: "09:00", durationMinutes: 40, maxMarks: null }] },
    });
  });

  it("says which class tests stand on the days saved: their teachers are told to move them", async () => {
    const { user } = openPage(undefined, {
      "POST /exams/e1/papers": () => ({ items: [], testsThatDay: [{ label: "Class 1", subjectName: "Hindi", date: "2026-11-11" }] }),
      "GET /subjects/allotments": () => ALLOTMENTS,
    });
    const t = await table();
    await user.click(screen.getByRole("button", { name: "Add another subject" }));
    await user.click(within(rowNow(t)).getByRole("combobox", { name: "Subject" }));
    await user.click(await screen.findByRole("option", { name: "Hindi" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Class 1 has a Hindi class test on 11 Nov. Its teacher is told to move it.")).toBeInTheDocument();
  });

  it("a subject typed that the school does not have is offered in the dropdown as Add this, and is made and picked", async () => {
    const { calls, user } = openPage(undefined, {
      "POST /exams/e1/papers": () => ({ items: [] }),
      "GET /subjects/allotments": () => ALLOTMENTS,
      "POST /subjects": () => ({ id: "s9", name: "Drawing", code: null, category: "academic", isActive: true, sections: 0 }),
    });
    const t = await table();
    await user.click(screen.getByRole("button", { name: "Add another subject" }));
    const editing = within(t).getAllByRole("combobox", { name: "Subject" })[0].closest("tr") as HTMLElement;
    await user.click(within(editing).getByRole("combobox", { name: "Subject" }));
    await user.keyboard("Drawing");
    await user.click(await screen.findByRole("option", { name: "Add “Drawing”" }));
    await waitFor(() => expect(within(rowNow(t)).getByRole("combobox", { name: "Subject" })).toHaveValue("Drawing"));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls).filter((c) => c.path === "/exams/e1/papers")).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "POST", path: "/subjects", body: { name: "Drawing" } });
    expect(writes(calls)[1].body).toMatchObject({ papers: [{ subjectId: "s9" }] });
  });

  it("the day of the paper (the next day, put by itself) can be changed in its row, only inside the exam and not to a day off", async () => {
    const { calls, user } = openPage(undefined, { "POST /exams/e1/papers": () => ({ items: [] }), "GET /subjects/allotments": () => ALLOTMENTS });
    const t = await table();
    await user.click(screen.getByRole("button", { name: "Add another subject" }));
    const editing = within(t).getAllByRole("combobox", { name: "Subject" })[0].closest("tr") as HTMLElement;
    await user.click(within(editing).getByRole("combobox", { name: "Subject" }));
    await user.click(await screen.findByRole("option", { name: "Hindi" }));
    // The icon opens the calendar (the day boxes are not drawn); a day picked there is the paper's day.
    await user.click(within(editing).getByRole("button", { name: /Change the day/ }));
    await user.click(await screen.findByRole("button", { name: /12/ }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body).toMatchObject({ papers: [{ subjectId: "s4", date: "2026-11-12" }] });
  });

  it("a paper's row has no Add another subject link; Edit and Remove are icons; the topic has its own column after the marks", async () => {
    const withChapters = { ...P3, chapters: [{ classId: "c2", text: "Ch 1 to 3" }] } as ExamPaper;
    const { user } = openPage([P1, P2, withChapters]);
    const t = await table();
    const row = rowOf(t, "06.11.2026");
    expect(within(row).queryByRole("button", { name: /Add another subject on/ })).not.toBeInTheDocument();
    expect(within(row).getByRole("button", { name: "Change Mathematics" })).toHaveTextContent("");
    expect(within(row).getByRole("button", { name: "Take Mathematics off Class 1" })).toHaveTextContent("");
    expect(within(row).getAllByRole("cell").map((c) => c.textContent)).toEqual(["1", "Friday", "06.11.2026", "Mathematics", "–", "50", "–", ""]);
    await user.click(screen.getByRole("combobox", { name: "Class" }));
    await user.click(await screen.findByRole("option", { name: /^Class 2/ }));
    const t2 = await table("Class 2");
    const cell = within(rowOf(t2, "10.11.2026")).getAllByRole("cell")[6];
    expect(cell.textContent).toBe("Syllabus");
    await user.click(within(cell).getByRole("button", { name: "Syllabus" }));
    const window = await screen.findByRole("dialog", { name: "Syllabus: Mathematics" });
    expect(window).toHaveTextContent("Fractions");
    expect(window).toHaveTextContent("Ch 1 to 3");
  });

  it("the marks box takes digits only, four at most", async () => {
    const { user } = openPage(undefined, { "GET /subjects/allotments": () => ALLOTMENTS });
    const t = await table();
    await user.click(screen.getByRole("button", { name: "Add another subject" }));
    const marks = within(t).getByLabelText("Marks");
    await user.type(marks, "12a345");
    expect(marks).toHaveValue("1234");
  });

  it("a paper is changed from its row: its subject, time and marks are there", async () => {
    const { calls, user } = openPage(undefined, { "PATCH /exams/e1/papers/p1": (body) => ({ ...P1, ...(body as object) }) });
    const t = await table();
    await user.click(within(rowOf(t, "06.11.2026")).getByRole("button", { name: "Change Mathematics" }));
    const editing = within(t).getAllByRole("combobox", { name: "Subject" })[0].closest("tr") as HTMLElement;
    expect(within(editing).getByLabelText("Marks")).toHaveValue("50");
    await user.clear(within(editing).getByLabelText("Marks"));
    await user.type(within(editing).getByLabelText("Marks"), "40");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "PATCH", path: "/exams/e1/papers/p1", body: { maxMarks: 40, date: "2026-11-06" } });
  });

  it("a paper is split into lines of the school's own (Written, Oral, a Rhymes grade): the paper is out of what they add up to, and the lines are sent", async () => {
    const { calls, user } = openPage(undefined, { "PATCH /exams/e1/papers/p1": (body) => ({ ...P1, ...(body as object) }) });
    const t = await table();
    await user.click(within(rowOf(t, "06.11.2026")).getByRole("button", { name: "Change Mathematics" }));
    await user.click(within(t).getByRole("button", { name: "Lines" }));
    // The box's 50 is the first line's marks; the paper's own box gives way to the total.
    expect(within(t).getByLabelText("Line 1 marks")).toHaveValue("50");
    await user.type(within(t).getByLabelText("Line 1 name"), "Written");
    await user.clear(within(t).getByLabelText("Line 1 marks"));
    await user.type(within(t).getByLabelText("Line 1 marks"), "40");
    await user.type(within(t).getByLabelText("Line 2 name"), "Oral");
    await user.type(within(t).getByLabelText("Line 2 marks"), "10");
    await user.click(within(t).getByRole("button", { name: "Add line" }));
    await user.type(within(t).getByLabelText("Line 3 name"), "Rhymes");
    await user.click(within(t).getByLabelText("Line 3 takes a grade only"));
    expect(within(t).getByLabelText("Line 3 marks")).toBeDisabled();
    expect(within(t).getByLabelText("Marks")).toHaveTextContent("50");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "PATCH", path: "/exams/e1/papers/p1", body: { maxMarks: 50, parts: [{ name: "Written", max: 40 }, { name: "Oral", max: 10 }, { name: "Rhymes", max: null }] } });
  });

  it("says what is wrong with the lines before anything is sent (an unnamed line), and 'One box, no lines' goes back to a marks box", async () => {
    const { calls, user } = openPage();
    const t = await table();
    await user.click(within(rowOf(t, "06.11.2026")).getByRole("button", { name: "Change Mathematics" }));
    await user.click(within(t).getByRole("button", { name: "Lines" }));
    await user.type(within(t).getByLabelText("Line 1 name"), "Written");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await within(t).findByText("Name every line")).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
    await user.click(within(t).getByRole("button", { name: "One box, no lines" }));
    expect(within(t).queryByLabelText("Line 1 name")).not.toBeInTheDocument();
    expect(within(t).getByLabelText("Marks")).toHaveValue("50");
  });

  it("shows the lines of a saved paper under its marks", async () => {
    openPage([paper("p1", { maxMarks: 50, parts: [{ name: "Written", max: 40 }, { name: "Oral", max: 10 }, { name: "Rhymes", max: null }] }), P2, P3]);
    const t = await table();
    expect(within(rowOf(t, "06.11.2026")).getByText("Written 40 · Oral 10 · Rhymes (grade)")).toBeInTheDocument();
  });

  it("Edit keeps the table's look: the subject becomes a dropdown, the day and the time wait behind icons, the topic is a growing text box", async () => {
    const { calls, user } = openPage(undefined, { "PATCH /exams/e1/papers/p3": (body) => ({ ...P3, ...(body as object) }) });
    await table();
    await user.click(screen.getByRole("combobox", { name: "Class" }));
    await user.click(await screen.findByRole("option", { name: /^Class 2/ }));
    const t = await table("Class 2");
    await user.click(within(rowOf(t, "10.11.2026")).getByRole("button", { name: "Change Mathematics" }));
    const editing = within(t).getByRole("combobox", { name: "Subject" }).closest("tr") as HTMLElement;
    expect(within(t).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["No.", "Day", "Date", "Subject", "Teacher", "Marks", "Syllabus", "Change"]);
    expect(editing).toHaveTextContent("10.11.2026");
    expect(editing.querySelectorAll("input[type=text]").length).toBeGreaterThan(0);
    expect(within(editing).queryByLabelText("Starts")).not.toBeInTheDocument();
    const topic = within(editing).getByLabelText("Topic");
    expect(topic.tagName).toBe("TEXTAREA");
    expect(topic).toHaveValue("Fractions");
    await user.type(topic, " and decimals, then ratio");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "PATCH", path: "/exams/e1/papers/p3", body: { topic: "Fractions and decimals, then ratio", date: "2026-11-10" } });
  });

  it("taken off the class: a paper of this class alone is made inactive (never deleted); one it shares only loses this class", async () => {
    const { calls, user } = openPage(undefined, { "POST /exams/e1/papers/p1/deactivate": () => P1, "PATCH /exams/e1/papers/p2": () => ({ ...P2, classIds: ["c2"], classes: [C2] }) });
    const t = await table();
    await user.click(within(rowOf(t, "09.11.2026")).getByRole("button", { name: "Take English off Class 1" }));
    const ask = await screen.findByRole("dialog", { name: "Take English off Class 1?" });
    await user.click(within(ask).getByRole("button", { name: "Take off" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "PATCH", path: "/exams/e1/papers/p2", body: { classIds: ["c2"] } });

    await user.click(within(rowOf(t, "06.11.2026")).getByRole("button", { name: "Take Mathematics off Class 1" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Take Mathematics off Class 1?" })).getByRole("button", { name: "Take off" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(2));
    expect(writes(calls)[1]).toMatchObject({ method: "POST", path: "/exams/e1/papers/p1/deactivate" });
  });

  it("a paper that has marks can be taken off too: the window says its marks stay safe, and the paper is made inactive, not deleted", async () => {
    const { calls, user } = openPage([paper("p1", { marked: 12 }), P2, P3], { "POST /exams/e1/papers/p1/deactivate": () => P1 });
    const t = await table();
    await user.click(within(rowOf(t, "06.11.2026")).getByRole("button", { name: "Take Mathematics off Class 1" }));
    const ask = await screen.findByRole("dialog", { name: "Take Mathematics off Class 1?" });
    expect(ask).toHaveTextContent("Its marks stay safe. You can bring it back.");
    await user.click(within(ask).getByRole("button", { name: "Take off" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "POST", path: "/exams/e1/papers/p1/deactivate" });
  });

  describe("the papers taken off the class", () => {
    const OFF = paper("p9", { subject: { id: "s4", name: "Hindi" }, date: "2026-11-12", marked: 12 });
    const ELSEWHERE = paper("p8", { classIds: ["c2"], classes: [C2], subject: { id: "s5", name: "Science" }, date: "2026-11-13" });
    const withOff = (extra: Record<string, Handler> = {}) => openPage(undefined, { "GET /exams/e1": () => ({ ...detail([P1, P2, P3]), inactivePapers: [OFF, ELSEWHERE] }), ...extra });

    it("are listed under the table with how many are marked, and Bring back puts one back; another class's are not there", async () => {
      const { calls, user } = withOff({ "POST /exams/e1/papers/p9/reactivate": () => OFF });
      const list = await screen.findByRole("region", { name: "Taken off Class 1" });
      expect(list).toHaveTextContent("Hindi");
      expect(list).toHaveTextContent("12 marked");
      expect(list).not.toHaveTextContent("Science");
      await user.click(within(list).getByRole("button", { name: "Bring Hindi back to Class 1" }));
      await waitFor(() => expect(writes(calls)).toHaveLength(1));
      expect(writes(calls)[0]).toMatchObject({ method: "POST", path: "/exams/e1/papers/p9/reactivate" });
    });

    it("are not listed when there are none", async () => {
      openPage();
      await table();
      expect(screen.queryByRole("region", { name: "Taken off Class 1" })).not.toBeInTheDocument();
    });

    it("a paper that cannot come back says why and stays listed", async () => {
      const why = "Hindi cannot be brought back: Class 1 already has English from 9:00 AM to 9:40 AM on 12 Nov (Unit Test 2)";
      const { calls, user } = withOff({ "POST /exams/e1/papers/p9/reactivate": () => new Response(JSON.stringify({ success: false, message: why, code: "PAPER_CANNOT_RESTORE" }), { status: 409, headers: { "Content-Type": "application/json" } }) });
      const list = await screen.findByRole("region", { name: "Taken off Class 1" });
      await user.click(within(list).getByRole("button", { name: "Bring Hindi back to Class 1" }));
      expect(await screen.findByText(why)).toBeInTheDocument();
      expect(writes(calls)).toHaveLength(1);
      expect(screen.getByRole("region", { name: "Taken off Class 1" })).toHaveTextContent("Hindi");
    });
  });

  it("Add another subject (the button at the right of the line) opens a row below the last paper: the next school day, the time of the class's papers", async () => {
    const { calls, user } = openPage(undefined, { "POST /exams/e1/papers": () => ({ items: [] }), "GET /subjects/allotments": () => ALLOTMENTS });
    const t = await table();
    expect(screen.queryByRole("button", { name: "Add Exam Schedule" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add another subject" }));
    // Class 1's last paper is Monday 9 Nov: the row opens on Tuesday 10 Nov.
    const editing = within(t).getAllByRole("combobox", { name: "Subject" })[0].closest("tr") as HTMLElement;
    expect(editing).toBe(within(t).getAllByRole("row")[within(t).getAllByRole("row").indexOf(rowOf(t, "09.11.2026")) + 1]);
    await user.click(within(editing).getByRole("combobox", { name: "Subject" }));
    await user.click(await screen.findByRole("option", { name: "Hindi" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body).toMatchObject({ classIds: ["c1"], papers: [{ subjectId: "s4", date: "2026-11-10", startTime: "09:00", durationMinutes: 40 }] });
  });

  it("one Save under the table sends every open row: Add another subject twice gives the next day, then the day after, in one request", async () => {
    const { calls, user } = openPage(undefined, { "POST /exams/e1/papers": () => ({ items: [] }), "GET /subjects/allotments": () => ALLOTMENTS });
    const t = await table();
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Add another subject" }));
    await user.click(screen.getByRole("button", { name: "Add another subject" }));
    expect(save).toBeEnabled();
    const boxes = within(t).getAllByRole("combobox", { name: "Subject" });
    expect(boxes).toHaveLength(2);
    expect(boxes.map((b) => within(b.closest("tr") as HTMLElement).getAllByRole("cell")[0].textContent)).toEqual(["3", "4"]);
    await user.click(boxes[0]);
    await user.click(await screen.findByRole("option", { name: "Hindi" }));
    await user.click(within(t).getAllByRole("combobox", { name: "Subject" })[1]);
    // Hindi is in the first open row: the second is not offered it again.
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["Science"]);
    await user.click(screen.getByRole("option", { name: "Science" }));
    expect(writes(calls)).toHaveLength(0);
    await user.click(save);
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body).toMatchObject({
      classIds: ["c1"],
      papers: [
        { subjectId: "s4", date: "2026-11-10" },
        { subjectId: "s5", date: "2026-11-11" },
      ],
    });
  });

  it("Save does not send while a row has no subject: it says so, and Cancel drops the open rows", async () => {
    const { calls, user } = openPage(undefined, { "GET /subjects/allotments": () => ALLOTMENTS });
    const t = await table();
    await user.click(screen.getByRole("button", { name: "Add another subject" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await within(t).findByText("Choose the subject")).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(within(t).queryByRole("combobox", { name: "Subject" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("skips a day only this class has off, its weekly off say (2026-12-13)", async () => {
    const { user } = openPage(undefined, { "GET /exams/e1": () => ({ ...detail([P1, P2, P3]), holidays: [], classHolidays: [{ classId: "c1", date: "2026-11-10", name: "Weekly off" }] }), "GET /subjects/allotments": () => ALLOTMENTS });
    const t = await table();
    await user.click(screen.getByRole("button", { name: "Add another subject" }));
    const editing = within(t).getAllByRole("combobox", { name: "Subject" })[0].closest("tr") as HTMLElement;
    expect(editing).toHaveTextContent("11.11.2026");
    await user.click(within(editing).getByRole("button", { name: /Change the day/ }));
    expect(await screen.findByRole("button", { name: /10 November 2026/ })).toHaveAttribute("aria-disabled", "true");
  });

  it("no exam on a Sunday or a holiday: Add another subject skips them, and the calendar does not offer them", async () => {
    const { user } = openPage(undefined, { "GET /exams/e1": () => ({ ...detail([P1, P2, P3]), holidays: [{ date: "2026-11-10", name: "Diwali" }] }), "GET /subjects/allotments": () => ALLOTMENTS });
    const t = await table();
    // Class 1's last paper is Monday 9 Nov: the next day is the holiday, so the new row opens on Wednesday 11 Nov.
    await user.click(screen.getByRole("button", { name: "Add another subject" }));
    const editing = within(t).getAllByRole("combobox", { name: "Subject" })[0].closest("tr") as HTMLElement;
    expect(editing).toHaveTextContent("11.11.2026");
    await user.click(within(editing).getByRole("button", { name: /Change the day/ }));
    expect(await screen.findByRole("button", { name: /10 November 2026/ })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: /15 November 2026/ })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: /12 November 2026/ })).not.toHaveAttribute("aria-disabled");
  });

  it("a day that already has a paper (saved, or in another open row) cannot be picked again; a row from Add another subject takes only days after the ones above", async () => {
    const { user } = openPage(undefined, { "GET /subjects/allotments": () => ALLOTMENTS });
    const t = await table();
    await user.click(screen.getByRole("button", { name: "Add another subject" }));
    await user.click(screen.getByRole("button", { name: "Add another subject" }));
    const [first, second] = within(t).getAllByRole("combobox", { name: "Subject" }).map((x) => x.closest("tr") as HTMLElement);
    expect(first).toHaveTextContent("10.11.2026");
    expect(second).toHaveTextContent("11.11.2026");
    const disabled = async (name: RegExp) => (await screen.findByRole("button", { name })).getAttribute("aria-disabled") === "true";
    await user.click(within(second).getByRole("button", { name: /Change the day/ }));
    // Fri 6 and Mon 9 have papers; Tue 10 is the row above: none of them again, nor anything before. Thu 12 is free.
    for (const day of [/, 6 November 2026/, /, 9 November 2026/, /, 10 November 2026/]) expect(await disabled(day)).toBe(true);
    expect(await disabled(/, 12 November 2026/)).toBe(false);
    await user.click(screen.getByRole("button", { name: /, 12 November 2026/ }));
    expect(within(t).getAllByRole("combobox", { name: "Subject" })[1].closest("tr")).toHaveTextContent("12.11.2026");
  });

  it("nothing goes past the exam's last day: Add another subject stops there (no second row on the last day), is then off, and the calendar offers no later day", async () => {
    const { user } = openPage(undefined, { "GET /exams/e1": () => ({ ...detail([P1, P2, P3]), endDate: "2026-11-12" }), "GET /subjects/allotments": () => ALLOTMENTS });
    const t = await table();
    const add = screen.getByRole("button", { name: "Add another subject" });
    // Class 1's last paper is Mon 9 Nov and the exam ends Thu 12 Nov: three days are left, 10, 11 and 12.
    for (let i = 0; i < 3; i++) {
      expect(add).toBeEnabled();
      await user.click(add);
    }
    expect(add).toBeDisabled();
    await user.click(add);
    const rows = within(t).getAllByRole("combobox", { name: "Subject" }).map((x) => x.closest("tr") as HTMLElement);
    expect(rows).toHaveLength(3);
    ["10.11.2026", "11.11.2026", "12.11.2026"].forEach((day, i) => expect(rows[i]).toHaveTextContent(day));
    await user.click(within(rows[2]).getByRole("button", { name: /Change the day/ }));
    expect(await screen.findByRole("button", { name: /, 13 November 2026/ })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: /, 12 November 2026/ })).not.toHaveAttribute("aria-disabled");
    // Cancel gives the days back.
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Add another subject" })).toBeEnabled();
  });

  it("Add another subject after a Saturday paper skips the Sunday: Monday", async () => {
    const { user } = openPage([paper("p8", { date: "2026-11-07" })]);
    const t = await table();
    await user.click(screen.getByRole("button", { name: "Add another subject" }));
    expect(within(t).getAllByRole("combobox", { name: "Subject" })[0].closest("tr")).toHaveTextContent("09.11.2026");
  });

  it("a day left out between two papers says Gap (and has Add subject); a Sunday or a holiday between is not a gap and has no row", async () => {
    openPage([P1, paper("p9", { subject: ENGLISH, date: "2026-11-11", maxMarks: 20 })], { "GET /exams/e1": () => ({ ...detail([P1, paper("p9", { subject: ENGLISH, date: "2026-11-11", maxMarks: 20 })]), holidays: [{ date: "2026-11-07", name: "Founders Day" }] }) });
    const t = await table();
    // Fri 6 and Wed 11: Sat 7 is a holiday, Sun 8 a Sunday (no rows); Mon 9 and Tue 10 are gaps.
    expect(within(t).queryByRole("row", { name: /07.11.2026/ })).not.toBeInTheDocument();
    expect(within(t).queryByRole("row", { name: /08.11.2026/ })).not.toBeInTheDocument();
    for (const day of ["09.11.2026", "10.11.2026"]) expect(rowOf(t, day)).toHaveTextContent("Gap");
    expect(within(rowOf(t, "09.11.2026")).getByRole("button", { name: "Add subject on Mon, 9 Nov" })).toBeInTheDocument();
    expect(within(t).getAllByRole("row")).toHaveLength(1 + 4);
  });

  it("a subject the class already has in the exam is not offered; typing it says so and picks nothing", async () => {
    const { user } = openPage(undefined, { "GET /subjects/allotments": () => ALLOTMENTS });
    const t = await table();
    await user.click(screen.getByRole("button", { name: "Add another subject" }));
    const editing = within(t).getAllByRole("combobox", { name: "Subject" })[0].closest("tr") as HTMLElement;
    const box = within(editing).getByRole("combobox", { name: "Subject" });
    await user.click(box);
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).not.toContain("Mathematics");
    await user.keyboard("Mathematics");
    await user.click(await screen.findByRole("option", { name: "Add “Mathematics”" }));
    expect(await screen.findByText("Mathematics is already in this timetable: a subject is written once")).toBeInTheDocument();
    expect(within(t).getAllByRole("combobox", { name: "Subject" })[0]).toHaveValue("");
  });

  it("with no paper yet the button says Add subject and opens today, the exam's first day having passed; no earlier day is offered", async () => {
    const { calls, user } = openPage([], { "POST /exams/e1/papers": () => ({ items: [] }), "GET /subjects/allotments": () => ALLOTMENTS });
    const t = await table();
    await user.click(screen.getByRole("button", { name: "Add subject" }));
    const editing = within(t).getAllByRole("combobox", { name: "Subject" })[0].closest("tr") as HTMLElement;
    await user.click(within(editing).getByRole("combobox", { name: "Subject" }));
    await user.click(await screen.findByRole("option", { name: "English" }));
    // The exam began yesterday, Thu 5 Nov (today is 6 Nov).
    await user.click(within(editing).getByRole("button", { name: /Change the day/ }));
    expect(await screen.findByRole("button", { name: /, 5 November 2026/ })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: /, 7 November 2026/ })).not.toHaveAttribute("aria-disabled");
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body).toMatchObject({ papers: [{ subjectId: "s2", date: "2026-11-06" }] });
  });

  it("the instructions are under the table (no tab); the pencil at their right changes them right there, and Save sends only them", async () => {
    const { calls, user } = openPage(undefined, { "PATCH /exams/e1": (body) => ({ ...EXAM, ...(body as object) }) });
    await table();
    expect(screen.queryByRole("tab", { name: "Instructions" })).not.toBeInTheDocument();
    expect(screen.getByText("Come 45 minutes before the exam")).toBeInTheDocument();
    expect(screen.getByText("Bring your own geometry box")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit instructions" }));
    expect(screen.queryByRole("button", { name: "Edit instructions" })).not.toBeInTheDocument();
    const note = screen.getByLabelText("Note");
    expect(note).toHaveValue("Bring your own geometry box");
    await user.clear(note);
    await user.type(note, "Bring a blue pen");
    await user.click(screen.getByRole("button", { name: "Save instructions" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "PATCH", path: "/exams/e1", body: { note: "Bring a blue pen", reportBefore: 45 } });
    expect(Object.keys(writes(calls)[0].body as object).sort()).toEqual(["note", "reportBefore"]);
  });

  it("the Save and Cancel of the time table are at the bottom of the sheet, under the instructions", async () => {
    const { user } = openPage(undefined, { "GET /subjects/allotments": () => ALLOTMENTS });
    await table();
    await user.click(screen.getByRole("button", { name: "Add another subject" }));
    const sheet = screen.getByRole("region", { name: /Date sheet/ });
    const instructions = within(sheet).getByText("Instructions");
    const save = within(sheet).getByRole("button", { name: "Save" });
    expect(instructions.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("with no exam at all it says to schedule one first", async () => {
    openPage([], { "GET /exams": () => ({ items: [], inactive: 0 }) });
    expect(await screen.findByText("Schedule an exam first: its timetable is made here")).toBeInTheDocument();
  });

  it("a year that is over is only looked at: no Add, Edit or Remove", async () => {
    store.dispatch(yearViewChanged({ id: "old", name: "2025-2026", status: "closed" } as never));
    openPage();
    const t = await table();
    expect(screen.queryByRole("button", { name: /^Add (another )?subject$/ })).not.toBeInTheDocument();
    expect(within(t).queryByRole("button", { name: /^Change / })).not.toBeInTheDocument();
    expect(within(t).queryByRole("button", { name: /^Add subject/ })).not.toBeInTheDocument();
  });

  it("someone with only the timetable (the reception) still gets the look-only sheets, with nothing to change", async () => {
    signOut();
    signInAs("receptionist", ["timetable.edit"]);
    openPage(undefined, { "GET /exams/class": () => ({ label: "Class 1", items: [], week: { from: "2026-11-02", to: "2026-11-08", days: [] } }) });
    expect(await screen.findByText("No exam or test yet")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Add (another )?subject$/ })).not.toBeInTheDocument();
  });
});

describe("The teacher of each paper (2026-12-24, the owner: an oral or a practical that is no subject of the class, and who enters its marks)", () => {
  const KIRAN = { id: "t9", name: "Kiran Rao" };
  const TEACHERS = { items: [{ id: "t1", name: "Meena Singh" }, KIRAN] };

  it("says beside each saved paper who teaches its subject in the class, or the teacher the paper itself names", async () => {
    const oral = paper("p4", { subject: { id: "s3", name: "Maths Oral" }, date: "2026-11-12", teacher: KIRAN, maxMarks: 20 });
    openPage([P1, P2, oral], { "GET /subjects/allotments": () => ALLOTMENTS });
    const t = await table();
    await waitFor(() => expect(rowOf(t, "06.11.2026")).toHaveTextContent("Meena Singh"));
    expect(rowOf(t, "09.11.2026")).toHaveTextContent("Dev Patel");
    expect(rowOf(t, "12.11.2026")).toHaveTextContent("Maths Oral");
    expect(rowOf(t, "12.11.2026")).toHaveTextContent("Kiran Rao");
  });

  it("a subject the class studies shows its teacher in the row and asks for no teacher; the paper is sent with none", async () => {
    const { calls, user } = openPage(undefined, { "POST /exams/e1/papers": () => ({ items: [] }), "GET /subjects/allotments": () => ALLOTMENTS, "GET /staff/teachers": () => TEACHERS });
    const t = await table();
    await user.click(screen.getByRole("button", { name: "Add another subject" }));
    const editing = rowNow(t);
    expect(within(editing).queryByRole("combobox", { name: "Teacher" })).not.toBeInTheDocument();
    await user.click(within(editing).getByRole("combobox", { name: "Subject" }));
    await user.click(await screen.findByRole("option", { name: "Hindi" }));
    expect(within(editing).getByText("Asha Nair")).toBeInTheDocument();
    expect(within(editing).queryByRole("combobox", { name: "Teacher" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body).toMatchObject({ papers: [{ subjectId: "s4", teacherId: null }] });
  });

  it("a subject the class does not study (an oral, a practical) asks who enters its marks, and sends that teacher", async () => {
    const { calls, user } = openPage(undefined, { "POST /exams/e1/papers": () => ({ items: [] }), "GET /subjects/allotments": () => ALLOTMENTS, "GET /staff/teachers": () => TEACHERS });
    const t = await table();
    await user.click(screen.getByRole("button", { name: "Add another subject" }));
    const editing = rowNow(t);
    await user.click(within(editing).getByRole("combobox", { name: "Subject" }));
    await user.keyboard("Lab Practical");
    await user.click(await screen.findByRole("option", { name: "Add “Lab Practical”" }));
    await user.click(await within(editing).findByRole("combobox", { name: "Teacher" }));
    await user.click(await screen.findByRole("option", { name: "Kiran Rao" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body).toMatchObject({ papers: [{ subjectId: "s3", teacherId: "t9" }] });
  });

  it("a class has up to 15 papers in an exam: with 15 the Add button is off", async () => {
    const days = Array.from({ length: 15 }, (_, i) => `2026-11-${String(i + 6).padStart(2, "0")}`);
    const subjects = days.map((d, i) => paper(`q${i}`, { subject: { id: `x${i}`, name: `Paper ${i + 1}` }, date: d }));
    openPage(subjects, { "GET /subjects/allotments": () => ALLOTMENTS });
    await table();
    expect(screen.getByRole("button", { name: "Add another subject" })).toBeDisabled();
  });
});
