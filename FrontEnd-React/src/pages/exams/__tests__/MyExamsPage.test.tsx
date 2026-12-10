import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { ChaptersState, Exam, MyExamPaper, TeacherExam, TeacherExamPaper, TeacherExams } from "../../../types";
import MyExamsPage from "../MyExamsPage";

/**
 * A teacher's Exams page (2026-12-03, user: "har teacher waha time table dekh paye, aur room ka tab"; 2026-12-04: "class teacher ko ek aur tab, apni
 * class ke saare exam; sab time table view mein", with a board's printed date sheet as the reference; later that day: "school ka time table poora, aur
 * jo subject wo padhata hai uss class ka highlight ho"); 2026-12-09 My papers: "sirf uss teacher ka ... date, etne bje tk, room number ... apne
 * chapters likh pau"; 2026-12-10: "koe cheez send to admin nhi ... wo edit bhi kr paye").
 * "Today" is Monday 15 February 2027.
 */

const exam = (id: string, name: string): Exam => ({
  id,
  name,
  type: "half_yearly",
  typeLabel: "Half-yearly exam",
  full: true,
  startDate: "2027-02-15",
  endDate: "2027-02-26",
  schoolHours: null,
  scope: "school",
  note: null,
  reportBefore: 30,
  status: "running",
  paperCount: 2,
  classCount: 2,
});

const C5 = { id: "c5", name: "Class 5", order: 5 };
const C8 = { id: "c8", name: "Class 8", order: 8 };

const paper = (id: string, date: string, subject: string, classes: (typeof C5)[], over: Partial<TeacherExamPaper> = {}): TeacherExamPaper => ({
  id,
  subject: { id: `s-${id}`, name: subject },
  date,
  startTime: "09:00",
  endTime: "12:00",
  reportTime: "08:30",
  durationMinutes: 180,
  topic: null,
  maxMarks: 50,
  classIds: classes.map((c) => c.id),
  classes,
  myClassIds: [],
  holiday: null,
  ...over,
});

// The teacher teaches English in Class 5 (not in Class 8), and holds Class 5.
const ENGLISH = paper("p1", "2027-02-15", "English", [C5, C8], { topic: "Chapters 1 to 4", myClassIds: ["c5"] });
const SCIENCE = paper("p3", "2027-02-17", "Science", [C8]);
const MATHS = paper("p2", "2027-02-16", "Mathematics", [C5]);

const NONE: ChaptersState = { approved: null };
const mine = (paperId: string, subject: string, date: string, chapters: ChaptersState = NONE, over: Partial<MyExamPaper> = {}): MyExamPaper => ({
  paperId,
  classId: "c5",
  className: "Class 5",
  subject: { id: `s-${paperId}`, name: subject },
  date,
  startTime: "09:00",
  endTime: "12:00",
  reportTime: "08:30",
  holiday: null,
  rooms: ["Room 101"],
  chapters,
  ...over,
});
const MY_ENGLISH = mine("p1", "English", "2027-02-15");

const HALF: TeacherExam = {
  ...exam("e1", "Half-Yearly Exam"),
  note: "Bring a pencil",
  papers: [ENGLISH, MATHS, SCIENCE],
  myClasses: [{ id: "c5", name: "Class 5", papers: [{ ...ENGLISH, classIds: ["c5"], classes: [C5] }, MATHS] }],
  rooms: [
    { room: "Room 101", mine: true, teachers: [{ id: "t1", name: "Kiran Rao" }], seats: [{ place: "Class 1", fromRoll: 1, toRoll: 10, students: 1 }, { place: "Class 5", fromRoll: 1, toRoll: 30, students: 2 }], students: 3 },
    { room: "Room 102", mine: false, teachers: [], seats: [{ place: "Class 5", fromRoll: 31, toRoll: 60, students: 0 }], students: 0 },
  ],
  myPapers: [MY_ENGLISH],
};
const ANNUAL: TeacherExam = { ...exam("e2", "Annual Exam"), papers: [], myClasses: [], rooms: [], myPapers: [] };
const ITEMS = [exam("e1", "Half-Yearly Exam"), exam("e2", "Annual Exam")];

function openPage({ at = "/my-exams", extra = {} as Record<string, Handler> } = {}) {
  signInAs("teacher", ["exams.view"]);
  const calls = fakeApi({
    "GET /exams/teacher": (_body, query): TeacherExams => ({ items: ITEMS, exam: query.get("examId") === "e2" ? ANNUAL : HALF }),
    ...extra,
  });
  const router = createMemoryRouter([{ path: "/my-exams", element: <MyExamsPage /> }], { initialEntries: [at] });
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
  vi.setSystemTime(new Date("2027-02-15T03:00:00.000Z"));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  signOut();
  for (const slice of allApiSlices) store.dispatch(slice.util.resetApiState());
});

const sheet = (name: string) => screen.getByRole("region", { name: `Date sheet: ${name}` });
const rowsOf = (name: string) =>
  within(within(sheet(name)).getByRole("table"))
    .getAllByRole("row")
    .map((r) => [...r.querySelectorAll("th, td")].map((c) => c.textContent));

/** What is highlighted in a sheet: the class names marked, row by row ("" for a row with nothing of the teacher's). */
const marked = (name: string) =>
  within(within(sheet(name)).getByRole("table"))
    .getAllByRole("row")
    .slice(1)
    .map((r) => [...r.querySelectorAll("mark")].map((m) => m.textContent).join(", "));

describe("a teacher's Exams page", () => {
  it("opens on the whole timetable as a date sheet, with the teacher's own subject and class highlighted, from one reading", async () => {
    const { calls } = openPage();
    await screen.findByRole("region", { name: "Date sheet: All classes" });
    expect(screen.getByRole("heading", { name: "Exams" })).toBeInTheDocument();
    for (const words of ["Sunrise Public School", "Half-Yearly Exam", "Examination Schedule", "Time: 9:00 AM to 12:00 PM · Come by 8:30 AM"]) expect(sheet("All classes")).toHaveTextContent(words);
    expect(rowsOf("All classes")).toEqual([
      ["No.", "Day", "Date", "Subject", "Class", "Marks"],
      ["1", "MondayToday", "15.02.2027", "EnglishYou teachTopic", "Class 5, Class 8", "50"],
      ["2", "Tuesday", "16.02.2027", "Mathematics", "Class 5", "50"],
      ["3", "Wednesday", "17.02.2027", "Science", "Class 8", "50"],
    ]);
    expect(marked("All classes")).toEqual(["Class 5", "", ""]);
    expect(sheet("All classes")).toHaveTextContent("Come 30 minutes before the exam");
    expect(sheet("All classes")).toHaveTextContent("Bring a pencil");
    expect(calls.map((c) => `${c.method} ${c.path}${c.query}`)).toEqual(["GET /exams/teacher"]);
  });

  it("the same paper set class by class is one row; one the whole exam writes says All classes, the teacher's own still named", async () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ id: `k${i + 1}`, name: `Class ${i + 1}`, order: i + 1 }));
    const half = (id: string, classes: typeof many, mine: string[]) => paper(id, "2027-02-15", "English", classes, { subject: { id: "s-eng", name: "English" }, myClassIds: mine });
    const audience = { label: "Whole school", departments: [], classes: many };
    openPage({ extra: { "GET /exams/teacher": () => ({ items: ITEMS, exam: { ...HALF, audience, papers: [half("a", many.slice(4), ["k7"]), half("b", many.slice(0, 4), ["k2"])], myClasses: [] } }) } });
    await screen.findByRole("region", { name: "Date sheet: All classes" });
    expect(rowsOf("All classes").slice(1)).toEqual([["1", "MondayToday", "15.02.2027", "EnglishYou teach", "All classesClass 2, Class 7", "50"]]);
    expect(marked("All classes")).toEqual(["Class 2, Class 7"]);
  });

  it("a class teacher has a tab with every exam of their class, with what they teach there highlighted", async () => {
    const { router, user } = openPage();
    await screen.findByRole("tab", { name: "My class exams" });
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Time table", "My papers", "My class exams", "Rooms"]);
    await user.click(screen.getByRole("tab", { name: "My class exams" }));
    expect(router.state.location.search).toBe("?tab=class");
    expect(rowsOf("Class 5")).toEqual([
      ["No.", "Day", "Date", "Subject", "Marks"],
      ["1", "MondayToday", "15.02.2027", "EnglishYou teachTopic", "50"],
      ["2", "Tuesday", "16.02.2027", "Mathematics", "50"],
    ]);
    const english = within(sheet("Class 5")).getByRole("row", { name: /English/ });
    expect(english).toHaveAttribute("data-mine", "true");
    expect(within(sheet("Class 5")).getByRole("row", { name: /Mathematics/ })).not.toHaveAttribute("data-mine");
  });

  it("a teacher who holds no class has no class tab; papers at different times get a Time column, and a holiday is said", async () => {
    const later = paper("p4", "2027-02-18", "English", [C8], { startTime: "10:00", endTime: "11:00", reportTime: "09:30", holiday: "Heavy rain", maxMarks: null });
    openPage({ extra: { "GET /exams/teacher": () => ({ items: ITEMS, exam: { ...HALF, papers: [ENGLISH, later], myClasses: [] } }) } });
    await screen.findByRole("region", { name: "Date sheet: All classes" });
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Time table", "My papers", "Rooms"]);
    expect(sheet("All classes")).not.toHaveTextContent("Time:");
    const rows = rowsOf("All classes");
    expect(rows[0]).toEqual(["No.", "Day", "Date", "Subject", "Class", "Time", "Marks"]);
    expect(rows[2]).toEqual(["2", "Thursday", "18.02.2027", "EnglishHoliday: Heavy rain", "Class 8", "10:00 AM to 11:00 AMCome by 9:30 AM", "–"]);
  });

  it("says when no paper has been set", async () => {
    openPage({ extra: { "GET /exams/teacher": () => ({ items: ITEMS, exam: { ...HALF, papers: [], myClasses: [{ id: "c5", name: "Class 5", papers: [] }] } }) } });
    expect(await screen.findByText("No paper has been set yet")).toBeInTheDocument();
  });

  it("the Rooms tab says each room's teachers and roll numbers, and marks the teacher's own duty", async () => {
    const { user } = openPage();
    await screen.findByRole("tab", { name: "Rooms" });
    await user.click(screen.getByRole("tab", { name: "Rooms" }));
    const table = screen.getByRole("table", { name: "Rooms" });
    const mine = within(table).getByRole("row", { name: /Room 101/ });
    for (const words of ["Your duty", "Kiran Rao", "Class 1 · 1 to 10", "Class 5 · 1 to 30", "3"]) expect(mine).toHaveTextContent(words);
    expect(within(table).getByRole("row", { name: /Room 102/ })).not.toHaveTextContent("Your duty");
  });

  it("another exam is chosen at the top and read; the bell's link opens on Rooms", async () => {
    const { calls, user } = openPage({ at: "/my-exams?tab=rooms" });
    expect(await screen.findByRole("table", { name: "Rooms" })).toBeInTheDocument();
    await user.click(document.getElementById("my-exam")!);
    await user.click(await screen.findByRole("option", { name: /Annual Exam/ }));
    expect(await screen.findByText("The school has not set the rooms of this exam yet")).toBeInTheDocument();
    expect(calls.at(-1)?.query).toBe("?examId=e2");
    await user.click(screen.getByRole("tab", { name: "Time table" }));
    expect(screen.getByText("No paper has been set yet")).toBeInTheDocument();
  });

  it("says when the school has no exam", async () => {
    openPage({ extra: { "GET /exams/teacher": () => ({ items: [], exam: null }) } });
    expect(await screen.findByText("The school has not scheduled an exam yet")).toBeInTheDocument();
  });
});

describe("My papers: the teacher's own papers and their chapters", () => {
  const card = (name: string) => screen.getByRole("region", { name });

  /** Opens one paper's syllabus window. */
  const open = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
    await user.click(within(await screen.findByRole("region", { name })).getByRole("button", { name: "Syllabus" }));
    return screen.findByRole("dialog", { name: `Syllabus: ${name}` });
  };
  const close = async (user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) => {
    await user.click(within(dialog).getByRole("button", { name: "Close" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  };
  const papersPage = (papers: MyExamPaper[], extra: Record<string, Handler> = {}) =>
    openPage({ at: "/my-exams?tab=mine", extra: { "GET /exams/teacher": () => ({ items: ITEMS, exam: { ...HALF, myPapers: papers } }), ...extra } });

  it("shows each paper of theirs with its date, time and room; the chapters they write are saved at once", async () => {
    const { calls, router, user } = openPage({ extra: { "PUT /exams/papers/p1/chapters": () => ({ approved: "Ch 1 to 4", changesLeft: 2 }) } });
    await user.click(await screen.findByRole("tab", { name: "My papers" }));
    expect(router.state.location.search).toBe("?tab=mine");
    const english = card("English · Class 5");
    for (const words of ["Not written", "Monday, 15.02.2027", "Today", "9:00 AM to 12:00 PM", "Come by 8:30 AM", "Room 101"]) expect(english).toHaveTextContent(words);
    // Nothing written yet: the window opens ready to write.
    const dialog = await open(user, "English · Class 5");
    expect(dialog).not.toHaveTextContent(/admin/i);
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(within(dialog).getByText("Write the chapters or add a photo")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Chapters of English · Class 5"), "  Ch 1 to 4 ");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(calls.find((c) => c.method === "PUT")).toMatchObject({ path: "/exams/papers/p1/chapters", body: { classId: "c5", text: "Ch 1 to 4" } });
    expect(screen.getByText("Chapters saved.")).toBeInTheDocument();
    // The list is read again after saving.
    await vi.waitFor(() => expect(calls.filter((c) => c.path === "/exams/teacher")).toHaveLength(2));
  });

  it("keeps the chapters in the window, not on the card; they can be changed; the cards can be filtered", async () => {
    const papers = [mine("p1", "English", "2027-02-15", { approved: "Ch 1 to 4", changesLeft: 2 }), mine("p2", "Mathematics", "2027-02-16", NONE, { rooms: [] })];
    const { user, calls } = papersPage(papers, { "PUT /exams/papers/p1/chapters": () => papers[0].chapters });
    expect(await screen.findByRole("region", { name: "English · Class 5" })).toHaveTextContent("Written");
    expect(card("English · Class 5")).not.toHaveTextContent("Ch 1 to 4");
    expect(card("Mathematics · Class 5")).not.toHaveTextContent("Room");

    const english = await open(user, "English · Class 5");
    expect(english).toHaveTextContent("Ch 1 to 4");
    expect(english).toHaveTextContent("2 changes left");
    await user.click(within(english).getByRole("button", { name: "Change" }));
    const box = within(english).getByLabelText("Chapters of English · Class 5");
    expect(box).toHaveValue("Ch 1 to 4");
    await user.clear(box);
    await user.type(box, "Ch 1 to 5");
    await user.click(within(english).getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(calls.find((c) => c.method === "PUT")?.body).toEqual({ classId: "c5", text: "Ch 1 to 5" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    const cards = () => screen.getAllByRole("region").map((r) => r.getAttribute("aria-label"));
    expect(cards()).toEqual(["English · Class 5", "Mathematics · Class 5"]);
    await user.click(screen.getByRole("button", { name: /Chapters status/ }));
    await user.click(await screen.findByRole("option", { name: "Not written" }));
    expect(cards()).toEqual(["Mathematics · Class 5"]);
  });

  it("only reads: after two changes, or for a subject whose chapters are another teacher's", async () => {
    const used = mine("p1", "English", "2027-02-15", { approved: "Ch 1 to 6", changesLeft: 0 });
    const others = mine("p2", "Mathematics", "2027-02-16", NONE, { canWriteChapters: false });
    const { user } = papersPage([used, others]);
    const english = await open(user, "English · Class 5");
    expect(english).toHaveTextContent("Ch 1 to 6");
    expect(english).toHaveTextContent("No more changes");
    expect(within(english).queryByRole("button", { name: /Change|Save/ })).toBeNull();
    await close(user, english);
    const maths = await open(user, "Mathematics · Class 5");
    expect(maths).toHaveTextContent("Not written yet");
    expect(within(maths).queryByRole("textbox")).toBeNull();
    expect(within(maths).queryByRole("button", { name: /Change|Save|Add photo/ })).toBeNull();
  });

  it("takes photos of the syllabus, shows the saved ones and sends what is kept with the new", async () => {
    const saved = { id: "f1", name: "old.pdf", contentType: "application/pdf", size: 10 };
    const english = mine("p1", "English", "2027-02-15", { approved: "Ch 1", approvedFiles: [saved], changesLeft: 2 });
    URL.createObjectURL = vi.fn(() => "blob:page");
    URL.revokeObjectURL = vi.fn();
    const { user, calls } = papersPage([english], {
      "GET /exams/chapter-files/f1": () => new Response(new Blob(["%PDF"]), { status: 200, headers: { "Content-Type": "application/pdf" } }),
      "PUT /exams/papers/p1/chapters": () => english.chapters,
    });
    const dialog = await open(user, "English · Class 5");
    expect(await within(dialog).findByTitle("old.pdf")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Change" }));
    await user.click(within(dialog).getByRole("button", { name: "Add photo" }));
    await user.upload(within(dialog).getByLabelText("Choose a photo or PDF"), new File(["%PDF new"], "new.pdf", { type: "application/pdf" }));
    expect(await within(dialog).findByRole("button", { name: "Remove new.pdf" })).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    // A photo makes it a form, which the pretend server only names.
    await vi.waitFor(() => expect(calls.find((c) => c.method === "PUT")?.body).toBe("(a file)"));
  });

  it("the time tables have a Topic button: the topic and the written chapters are behind it", async () => {
    const english = { ...ENGLISH, chapters: [{ classId: "c5", text: "Ch 1 to 4" }] };
    const { user } = openPage({ extra: { "GET /exams/teacher": () => ({ items: ITEMS, exam: { ...HALF, papers: [english, MATHS], myClasses: [{ id: "c5", name: "Class 5", papers: [{ ...english, classIds: ["c5"], classes: [C5] }, MATHS] }] } }) } });
    await screen.findByRole("region", { name: "Date sheet: All classes" });
    expect(rowsOf("All classes")[1][3]).toBe("EnglishYou teachTopic");
    await user.click(screen.getByRole("tab", { name: "My class exams" }));
    await user.click(within(sheet("Class 5")).getByRole("button", { name: "Topic" }));
    const window = await screen.findByRole("dialog", { name: "Topic: English" });
    expect(window).toHaveTextContent("Chapters 1 to 4");
    expect(window).toHaveTextContent("Ch 1 to 4");
  });

  it("a teacher with no paper of theirs has no My papers tab", async () => {
    openPage({ extra: { "GET /exams/teacher": () => ({ items: ITEMS, exam: { ...HALF, myPapers: [] } }) } });
    await screen.findByRole("region", { name: "Date sheet: All classes" });
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Time table", "My class exams", "Rooms"]);
  });
});
