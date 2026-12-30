import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { DayDiary, DayDiaryItem } from "../../../types";
import { addDays } from "../../../utils/calendar";
import { todayInIndia } from "../../../utils/students";
import ClassDiaryPage from "../ClassDiaryPage";
import SyllabusTargetPage from "../SyllabusTargetPage";

/** CW & Homework (2026-12-03): the teacher's day in one place to write; the class teacher's class beside it, every teacher's entry. */

const today = todayInIndia();
const ITEM: DayDiaryItem = {
  classId: "c8",
  sectionId: null,
  classLabel: "Class 8",
  subjectId: "hindi",
  subjectName: "Hindi",
  teacherId: "t1",
  teacherName: "Amit Pandey",
  teacherAway: null,
  times: [{ start: "09:10", end: "09:50" }],
  due: true,
  over: true,
  canWrite: true,
  chapters: [],
  entry: null,
};
const WRITTEN: DayDiaryItem = {
  ...ITEM,
  classId: "c11",
  classLabel: "Class 11 Arts",
  times: [{ start: "10:00", end: "10:40" }],
  entry: { taught: "Kabir ke dohe", homework: "Learn two dohe", chapterId: null, writtenBy: { name: "Amit Pandey", role: "teacher" }, writtenAt: "2026-12-06T05:02:00.000Z", editedAt: "2026-12-06T05:02:00.000Z" },
};
const NOT_TODAY: DayDiaryItem = { ...ITEM, classId: "c9", classLabel: "Class 9", times: [], due: false };
const MINE: DayDiary = { date: today, holiday: null, items: [ITEM, WRITTEN, NOT_TODAY] };
const CLASS: DayDiary = {
  date: today,
  holiday: null,
  items: [
    { ...ITEM, classId: "c1", sectionId: "a", classLabel: "Class 1 - A", subjectId: "maths", subjectName: "Mathematics", teacherName: "Poonam Verma" },
    { ...WRITTEN, classId: "c1", sectionId: "a", classLabel: "Class 1 - A", subjectId: "english", subjectName: "English", teacherName: "Dev Patel", teacherAway: null, entry: { taught: "Poem", homework: "", chapterId: null, writtenBy: { name: "Dev Patel", role: "teacher" }, writtenAt: "2026-12-06T05:02:00.000Z", editedAt: "2026-12-06T05:02:00.000Z" } },
    { ...NOT_TODAY, classId: "c1", sectionId: "a", classLabel: "Class 1 - A", subjectId: "art", subjectName: "Art", teacherName: "Ravi" },
  ],
};

function openPage({ at = "/class-diary", holdsClass = false, extra = {} as Record<string, Handler> } = {}) {
  signInAs("teacher", ["classwork.view", "classwork.manage"], { holdsClass });
  const calls = fakeApi({
    "GET /classroom/day-diary": (_body, query) => (query.get("view") === "class" ? CLASS : MINE),
    "PUT /classroom/diary": () => ({}),
    ...extra,
  });
  const router = createMemoryRouter([{ path: "/class-diary", element: <ClassDiaryPage /> }, { path: "/my-syllabus", element: <SyllabusTargetPage /> }], { initialEntries: [at] });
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
  signOut();
  vi.unstubAllGlobals();
});

const asked = (calls: Call[]) => calls.filter((c) => c.method === "GET").map((c) => `${c.path}${c.query}`);

describe("CW & Homework", () => {
  it("lists today's classes of the teacher with the time, what is written and what is not, in one request", async () => {
    const { calls } = openPage();
    const hindi = await screen.findByRole("article", { name: "Class 8, Hindi" });
    expect(hindi).toHaveTextContent("9:10 AM to 9:50 AM");
    expect(hindi).toHaveTextContent("Not written yet");
    const arts = screen.getByRole("article", { name: "Class 11 Arts, Hindi" });
    // The words are not on the card: they are behind Preview, so the cards stay short.
    expect(arts).not.toHaveTextContent("Kabir ke dohe");
    expect(arts).not.toHaveTextContent("Learn two dohe");
    expect(arts).toHaveTextContent("Written");
    expect(within(hindi).queryByRole("button", { name: /Preview/ })).not.toBeInTheDocument();
    expect(within(arts).getByRole("button", { name: "Change Class 11 Arts Hindi" })).toBeInTheDocument();
    expect(screen.getByText("1 of 2 written")).toBeInTheDocument();
    // A subject that is not on the day's timetable stands apart.
    expect(within(screen.getByRole("region", { name: "Not on this day's timetable" })).getByRole("article", { name: "Class 9, Hindi" })).toBeInTheDocument();
    // No class of their own: no My class, so no tabs at all, and nothing else read.
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(asked(calls)).toEqual([`/classroom/day-diary?view=mine&date=${today}`]);
  });

  it("a day the teacher was absent says so and has no Write button (QA 2026-12-12)", async () => {
    openPage({ extra: { "GET /classroom/day-diary": () => ({ date: today, holiday: null, items: [{ ...ITEM, teacherAway: "absent", canWrite: false }, { ...WRITTEN, teacherAway: "leave", canWrite: false }] }) } });
    const hindi = await screen.findByRole("article", { name: "Class 8, Hindi" });
    expect(hindi).toHaveTextContent("You were absent on this day, so its class work cannot be written");
    expect(within(hindi).queryByRole("button", { name: /Write/ })).not.toBeInTheDocument();
    expect(screen.getByRole("article", { name: "Class 11 Arts, Hindi" })).toHaveTextContent("You were on leave on this day");
  });

  it("Write: class work and homework in a window, saved into the class's diary", async () => {
    const { calls, user } = openPage();
    await user.click(within(await screen.findByRole("article", { name: "Class 8, Hindi" })).getByRole("button", { name: "Write Class 8 Hindi" }));
    const dialog = await screen.findByRole("dialog", { name: "Hindi, Class 8" });
    await user.type(within(dialog).getByLabelText(/^Class work/), "Surdas ke pad");
    await user.type(within(dialog).getByLabelText(/^Homework/), "Page 12");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Save this?" })).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.filter((c) => c.method === "PUT")).toHaveLength(1));
    expect(calls.find((c) => c.method === "PUT")?.body).toEqual({ classId: "c8", sectionId: null, date: today, subjectId: "hindi", taught: "Surdas ke pad", homework: "Page 12" });
    expect(await screen.findByRole("dialog", { name: "Diary saved" })).toBeInTheDocument();
    // Read again after the save.
    await waitFor(() => expect(asked(calls)).toHaveLength(2));
  });

  it("Preview opens what was written: the class work and the homework", async () => {
    const { user } = openPage();
    await user.click(within(await screen.findByRole("article", { name: "Class 11 Arts, Hindi" })).getByRole("button", { name: "Preview Class 11 Arts Hindi" }));
    const window = await screen.findByRole("dialog", { name: "Class 11 Arts · Hindi" });
    expect(window).toHaveTextContent("Class workKabir ke dohe");
    expect(window).toHaveTextContent("HomeworkLearn two dohe");
  });

  it("opens an earlier day from the arrow, never a day to come", async () => {
    const { calls, user } = openPage();
    await screen.findByRole("article", { name: "Class 8, Hindi" });
    expect(screen.getByRole("button", { name: "Next day" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Previous day" }));
    await waitFor(() => expect(asked(calls)).toContain(`/classroom/day-diary?view=mine&date=${addDays(today, -1)}`));
  });

  it("says so when no subject is given to the teacher, and when the day is a holiday", async () => {
    openPage({ extra: { "GET /classroom/day-diary": () => ({ date: today, holiday: null, items: [] }) } });
    expect(await screen.findByText("No subject is given to you yet")).toBeInTheDocument();
    cleanup();
    for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
    openPage({ extra: { "GET /classroom/day-diary": () => ({ date: today, holiday: "Diwali", items: [NOT_TODAY] }) } });
    expect(await screen.findByText("Holiday: Diwali")).toBeInTheDocument();
  });

  it("gives a class teacher a second tab: every subject of their class with who teaches it and what was written", async () => {
    const { calls, user } = openPage({ holdsClass: true });
    await screen.findByRole("article", { name: "Class 8, Hindi" });
    expect(screen.getByRole("tab", { name: "My subjects" })).toHaveAttribute("aria-selected", "true");
    await user.click(screen.getByRole("tab", { name: "My class" }));
    const table = await screen.findByRole("table", { name: "Class 1 - A" });
    // The Write column is wide enough for its "Change" button: narrower, the table scrolled sideways and cut it (found in the real app).
    expect(within(table).getByRole("columnheader", { name: "Write" })).toHaveClass("w-36");
    const rows = within(table).getAllByRole("row").slice(1);
    // Art is not on the day's timetable and nothing is written for it: it is left out.
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Mathematics");
    expect(rows[0]).toHaveTextContent("Poonam Verma");
    expect(rows[0]).toHaveTextContent("Not written yet");
    expect(rows[1]).toHaveTextContent("Dev Patel");
    expect(rows[1]).not.toHaveTextContent("Poem");
    await user.click(within(rows[1]).getByRole("button", { name: "Preview Class 1 - A English" }));
    const window = await screen.findByRole("dialog", { name: "Class 1 - A · English" });
    expect(window).toHaveTextContent("Poem");
    await user.click(within(window).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    // The class teacher may write any subject of the class.
    expect(within(rows[0]).getByRole("button", { name: "Write Class 1 - A Mathematics" })).toBeInTheDocument();
    expect(asked(calls)).toContain(`/classroom/day-diary?view=class&date=${today}`);
  });

  it("joins periods that follow each other into one time: a Mother teacher's whole day on one subject", async () => {
    const day = [
      { start: "08:30", end: "09:10" },
      { start: "09:10", end: "09:50" },
      { start: "09:50", end: "10:30" },
      { start: "11:00", end: "11:40" },
      { start: "11:40", end: "12:20" },
    ];
    const evs = { ...ITEM, classId: "n", classLabel: "Nursery", subjectId: "evs", subjectName: "EVS", times: day };
    const { user } = openPage({ holdsClass: true, extra: { "GET /classroom/day-diary": () => ({ date: today, holiday: null, items: [evs] }) } });
    const card = await screen.findByRole("article", { name: "Nursery, EVS" });
    expect(within(card).getByText("8:30 AM to 10:30 AM, 11:00 AM to 12:20 PM")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "My class" }));
    const table = await screen.findByRole("table", { name: "Nursery" });
    expect(within(table).getByText("8:30 AM to 10:30 AM")).toBeInTheDocument();
    expect(within(table).getByText("11:00 AM to 12:20 PM")).toBeInTheDocument();
    expect(within(table).queryByText("9:10 AM to 9:50 AM")).not.toBeInTheDocument();
  });

  it("opens on My class for a helper or class teacher who teaches no subject of their own; My subjects stays when it is chosen", async () => {
    const { calls, user } = openPage({ holdsClass: true, extra: { "GET /classroom/day-diary": (_body, query) => (query.get("view") === "class" ? CLASS : { date: today, holiday: null, items: [] }) } });
    expect(await screen.findByRole("table", { name: "Class 1 - A" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "My class" })).toHaveAttribute("aria-selected", "true");
    expect(asked(calls)).toEqual([`/classroom/day-diary?view=mine&date=${today}`, `/classroom/day-diary?view=class&date=${today}`]);
    await user.click(screen.getByRole("tab", { name: "My subjects" }));
    expect(await screen.findByText("No subject is given to you yet")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "My subjects" })).toHaveAttribute("aria-selected", "true");
  });

  it("only looks, for a person who may not write", async () => {
    openPage({ extra: { "GET /classroom/day-diary": () => ({ ...MINE, items: [{ ...ITEM, canWrite: false }] }) } });
    expect(within(await screen.findByRole("article", { name: "Class 8, Hindi" })).queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("Syllabus & Target: Syllabus", () => {
  const chapter = (id: string, number: number, name: string, done = false) => ({ id, number, name, done, completedOn: done ? today : null, plannedOn: null, late: false, days: 0, startedOn: null });
  const row = (subjectId: string, subjectName: string, chapters: unknown[]) => ({ classId: "c8", sectionId: null, classLabel: "Class 8", subjectId, subjectName, teacherId: "t1", teacherName: "Amit Pandey", chapters, current: null, late: 0 });
  const PROGRESS = { rows: [row("hindi", "Hindi", [chapter("a", 1, "Surdas", true), chapter("b", 2, "Kabir")]), row("art", "Art", [chapter("z", 1, "Colours")])] };
  const MY_CLASSES = { items: [{ classId: "c8", sectionId: null, label: "Class 8", isClassTeacher: false, coversToday: false, subjects: [{ id: "hindi", name: "Hindi" }] }] };
  const extra = { "GET /classroom/my-classes": () => MY_CLASSES, "GET /classroom/progress": () => PROGRESS, "PUT /classroom/syllabus": () => ({ chapters: [] }) };
  const card = () => screen.findByRole("region", { name: "Syllabus of Class 8, Hindi" });
  const puts = (calls: Call[]) => calls.filter((c) => c.method === "PUT").map((c) => c.body);

  it("shows each subject the teacher teaches with its chapters, how many are done and left; the day is not read for it", async () => {
    const { calls } = openPage({ at: "/my-syllabus", extra });
    const hindi = await card();
    expect(hindi).toHaveTextContent("1 of 2 chapters done");
    expect(hindi).toHaveTextContent("1 left");
    expect(within(hindi).getByRole("listitem", { name: "Surdas" })).toHaveTextContent("Done");
    expect(within(hindi).getByRole("button", { name: "Complete Kabir" })).toBeInTheDocument();
    // A subject of the class that is someone else's is not listed.
    expect(screen.queryByRole("region", { name: "Syllabus of Class 8, Art" })).not.toBeInTheDocument();
    expect(asked(calls).some((a) => a.startsWith("/classroom/day-diary"))).toBe(false);
    expect(screen.queryByRole("search", { name: "Choose the day" })).not.toBeInTheDocument();
  });

  it("Complete marks that one chapter done and keeps the others as they are", async () => {
    const { calls, user } = openPage({ at: "/my-syllabus", extra });
    await user.click(within(await card()).getByRole("button", { name: "Complete Kabir" }));
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect(puts(calls)[0]).toEqual({ classId: "c8", sectionId: null, subjectId: "hindi", chapters: [{ id: "a", name: "Surdas", done: true }, { id: "b", name: "Kabir", done: true }] });
  });

  it("a chapter is written in the box and added at the end", async () => {
    const { calls, user } = openPage({ at: "/my-syllabus", extra });
    const hindi = await card();
    await user.type(within(hindi).getByRole("textbox", { name: "New chapter of Class 8 Hindi" }), "  Meera ke pad {Enter}");
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect(puts(calls)[0]).toMatchObject({ chapters: [{ id: "a" }, { id: "b", done: false }, { name: "Meera ke pad", done: false }] });
    await waitFor(() => expect(within(hindi).getByRole("textbox", { name: "New chapter of Class 8 Hindi" })).toHaveValue(""));
  });
});

describe("Syllabus & Target: Target", () => {
  const row = (over: object) => ({
    classId: "c8",
    sectionId: null,
    classLabel: "Class 8",
    subjectId: "hindi",
    subjectName: "Hindi",
    teacherName: "Amit Pandey",
    mine: true,
    setBy: { name: "Amit Pandey", at: "2026-12-01T05:00:00.000Z" },
    topicsDone: 1,
    topicsTotal: 6,
    lines: [{ id: "a", chapters: 4, by: "2026-09-30", when: "month_end" }],
    ...over,
  });
  const LIST = {
    classes: [],
    rows: [row({}), row({ subjectId: "english", subjectName: "English", teacherName: "Dev Patel", mine: false, lines: [] })],
  };
  const extra = () => ({
    "GET /classroom/targets": () => LIST,
    "PUT /classroom/targets": () => ({ saved: true }),
  });
  const card = () => screen.findByRole("region", { name: "Targets of Class 8, Hindi" });
  const puts = (calls: Call[]) => calls.filter((c) => c.method === "PUT").map((c) => c.body);

  it("shows the teacher's own subject with its saved target to edit or remove (2026-12-29: no lock), and, for a class teacher, the other subjects of the class to read", async () => {
    const { calls } = openPage({ at: "/my-syllabus?view=targets", holdsClass: true, extra: extra() });
    const hindi = await card();
    expect(hindi).toHaveTextContent("1 of 6 chapters done");
    expect(within(hindi).getByRole("listitem", { name: "4 chapters by 30 Sep" })).toHaveTextContent("Month end");
    expect(within(hindi).queryByRole("button", { name: /^Request/ })).not.toBeInTheDocument();
    expect(asked(calls).some((a) => a.startsWith("/requests"))).toBe(false);
    const myClass = screen.getByRole("region", { name: "Targets of Class 8" });
    expect(within(myClass).getByRole("group", { name: "Class 8 English" })).toHaveTextContent("No target yet");
    expect(asked(calls).some((a) => a.startsWith("/classroom/day-diary"))).toBe(false);
  });

  it("Add target: a window asks from which chapter to which, their names, the date and when; saved with the others", async () => {
    const { calls, user } = openPage({ at: "/my-syllabus?view=targets", extra: extra() });
    await user.click(within(await card()).getByRole("button", { name: "Add target" }));
    const dialog = await screen.findByRole("dialog", { name: "Add target" });
    await user.click(within(dialog).getByRole("button", { name: "Save target" }));
    expect(dialog).toHaveTextContent("Enter the first chapter");
    expect(dialog).toHaveTextContent("Choose when");
    expect(puts(calls)).toHaveLength(0);
    await user.type(within(dialog).getByRole("textbox", { name: /From chapter/ }), "5");
    await user.type(within(dialog).getByRole("textbox", { name: /To chapter/ }), "6");
    await user.click(within(dialog).getByRole("button", { name: "Chapter names (optional)" }));
    await user.type(within(dialog).getByRole("textbox", { name: "Name of chapter 6" }), "Letters");
    await user.click(within(dialog).getAllByRole("spinbutton")[0]);
    await user.keyboard("31102026");
    await user.click(within(dialog).getByRole("radio", { name: "Before half-yearly exam" }));
    await user.click(within(dialog).getByRole("button", { name: "Save target" }));
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect(puts(calls)[0]).toEqual({
      classId: "c8",
      sectionId: null,
      subjectId: "hindi",
      lines: [
        { id: "a", chapters: 4, by: "2026-09-30", when: "month_end" },
        { from: 5, to: 6, names: ["", "Letters"], by: "2026-10-31", when: "before_half_yearly_exam" },
      ],
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("Remove asks first and works only after its box is ticked", async () => {
    const { calls, user } = openPage({ at: "/my-syllabus?view=targets", extra: extra() });
    await user.click(within(await card()).getByRole("button", { name: "Remove 4 chapters by 30 Sep" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove this target?" });
    expect(within(dialog).getByRole("button", { name: "Remove" })).toBeDisabled();
    await user.click(within(dialog).getByRole("checkbox", { name: "Yes, remove this target" }));
    await user.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(puts(calls)).toEqual([{ classId: "c8", sectionId: null, subjectId: "hindi", lines: [] }]));
  });
});
