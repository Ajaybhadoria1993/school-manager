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
import type { DayDiary, DayDiaryItem, UserRole } from "../../../types";
import { todayInIndia } from "../../../utils/students";
import TeacherActivityPage from "../TeacherActivityPage";

/** Teacher Daily Report (2026-12-03): the school's day, teacher by teacher: what each taught and the homework, and who has not written. */

const today = todayInIndia();
const entry = (taught: string, homework = "") => ({ taught, homework, chapterId: null, writtenBy: { name: "x", role: "teacher" }, writtenAt: "2026-12-06T05:02:00.000Z", editedAt: "2026-12-06T05:02:00.000Z" });
const item = (classId: string, subjectName: string, teacher: [string, string] | null, over: Partial<DayDiaryItem> = {}): DayDiaryItem => ({
  classId,
  sectionId: null,
  classLabel: `Class ${classId}`,
  subjectId: subjectName.toLowerCase(),
  subjectName,
  teacherId: teacher?.[0] ?? null,
  teacherName: teacher?.[1] ?? null,
  teacherAway: null,
  times: [{ start: "09:10", end: "09:50" }],
  due: true,
  over: true,
  canWrite: false,
  chapters: [],
  entry: null,
  ...over,
});
const AMIT: [string, string] = ["t1", "Amit Pandey"];
const DEV: [string, string] = ["t2", "Dev Patel"];
const DAY: DayDiary = {
  date: today,
  holiday: null,
  items: [
    item("5", "English", DEV, { teacherAway: "absent" }),
    item("8", "Hindi", AMIT, { entry: entry("Kabir ke dohe", "Learn two dohe") }),
    item("9", "Hindi", AMIT),
    // Not of the day and nothing written: not shown.
    item("10", "Hindi", AMIT, { due: false, times: [] }),
  ],
};

function openPage(data: DayDiary = DAY, at = "/teacher-activity", { role = "school_admin" as UserRole, permissions = undefined as string[] | undefined, extra = {} as Record<string, Handler> } = {}) {
  signInAs(role, permissions);
  const calls = fakeApi({ "GET /classroom/day-diary": () => data, ...extra });
  const router = createMemoryRouter([{ path: "/teacher-activity", element: <TeacherActivityPage /> }], { initialEntries: [at] });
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

const teachers = () => screen.getAllByRole("region", { name: /^Teacher / }).map((r) => r.getAttribute("aria-label"));

describe("Teacher Daily Report", () => {
  it("shows each teacher of the day by name with what they taught, the homework and what is not written, in one request", async () => {
    const { calls } = openPage();
    const amit = await screen.findByRole("region", { name: "Teacher Amit Pandey" });
    expect(teachers()).toEqual(["Teacher Amit Pandey", "Teacher Dev Patel"]);
    expect(amit).toHaveTextContent("CW 1 of 2");
    expect(amit).toHaveTextContent("HW 1 of 2");
    const rows = within(amit).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Class 8");
    expect(rows[0]).toHaveTextContent("9:10 AM – 9:50 AM");
    // Closed until pressed: only whether each was given is said.
    expect(within(rows[0]).getAllByText("Given")).toHaveLength(2);
    expect(rows[0]).not.toHaveTextContent("Kabir ke dohe");
    expect(within(rows[1]).getAllByText("Not given")).toHaveLength(2);
    expect(within(rows[1]).queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Teacher Dev Patel" })).toHaveTextContent("Absent");
    // The school looks, it does not write here.
    expect(screen.queryByRole("button", { name: /^Write/ })).not.toBeInTheDocument();
    expect(calls.filter((c) => c.path.startsWith("/classroom")).map((c) => `${c.path}${c.query}`)).toEqual([`/classroom/day-diary?view=school&date=${today}`]);
    // How the day stands.
    const figures = screen.getByRole("region", { name: "About this day" });
    expect(figures).toHaveTextContent("Class work given1 of 3");
    expect(figures).toHaveTextContent("Homework given1 of 3");
    expect(figures).toHaveTextContent("Not given");
  });

  it("a period not over yet is \"Not yet\", not \"Not given\", and is not counted in Not given (QA 2026-12-12)", async () => {
    openPage({ date: today, holiday: null, items: [item("8", "Hindi", AMIT, { over: false }), item("9", "Hindi", AMIT)] });
    const amit = await screen.findByRole("region", { name: "Teacher Amit Pandey" });
    const rows = within(amit).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Not yet");
    expect(rows[0]).not.toHaveTextContent("Not given");
    expect(rows[1]).toHaveTextContent("Not given");
    await waitFor(() => expect(screen.getByRole("region", { name: "About this day" })).toHaveTextContent("Not given1"));
  });

  it("an absent teacher's lessons are Away, counted apart, not as Not given (QA 2026-12-12)", async () => {
    openPage({ date: today, holiday: null, items: [item("5", "English", DEV, { teacherAway: "absent" }), item("9", "Hindi", AMIT)] });
    const dev = await screen.findByRole("region", { name: "Teacher Dev Patel" });
    expect(within(dev).getAllByRole("listitem")[0]).toHaveTextContent("Away");
    expect(within(dev).getAllByRole("listitem")[0]).not.toHaveTextContent("Not given");
    const figures = screen.getByRole("region", { name: "About this day" });
    await waitFor(() => expect(figures).toHaveTextContent("Not given1"));
    expect(figures).toHaveTextContent("Away1");
  });

  it("a subject with something given opens on a press to the class work and the homework apart, with no name or date; a press again closes it", async () => {
    const { user } = openPage({ date: today, holiday: null, items: [item("8", "Hindi", AMIT, { entry: entry("Kabir ke dohe") })] });
    const amit = await screen.findByRole("region", { name: "Teacher Amit Pandey" });
    expect(amit).toHaveTextContent("CW 1 of 1");
    expect(amit).toHaveTextContent("HW 0 of 1");
    const toggle = within(amit).getByRole("button", { name: "Class 8 Hindi" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(within(amit).getByRole("group", { name: "Class work of Class 8 Hindi" })).toHaveTextContent("Kabir ke dohe");
    expect(within(amit).getByRole("group", { name: "Homework of Class 8 Hindi" })).toHaveTextContent("Not given");
    expect(amit).not.toHaveTextContent(/Written \d|Last changed|change left/);
    await user.click(toggle);
    expect(within(amit).queryByRole("group", { name: "Class work of Class 8 Hindi" })).not.toBeInTheDocument();
  });

  it("a subject written outside the timetable shows the time it was written where the time stands", async () => {
    openPage({ date: today, holiday: null, items: [item("8", "Hindi", AMIT, { times: [], entry: entry("Dohe") })] });
    const amit = await screen.findByRole("region", { name: "Teacher Amit Pandey" });
    expect(within(amit).getByRole("listitem")).toHaveTextContent("10:32 am");
  });

  it("narrows to one teacher, one class, or what is not written, without asking again", async () => {
    const { calls } = openPage(DAY, "/teacher-activity?teacher=t1&status=missing");
    const amit = await screen.findByRole("region", { name: "Teacher Amit Pandey" });
    expect(teachers()).toEqual(["Teacher Amit Pandey"]);
    expect(within(amit).getAllByRole("listitem")).toHaveLength(1);
    expect(amit).toHaveTextContent("Class 9");
    expect(calls.filter((c) => c.path.startsWith("/classroom"))).toHaveLength(1);
    cleanup();
    for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
    openPage(DAY, "/teacher-activity?class=5:none");
    await screen.findByRole("region", { name: "Teacher Dev Patel" });
    expect(teachers()).toEqual(["Teacher Dev Patel"]);
  });

  it("puts the teachers who have written first, then the rest by name, and the subjects with no teacher last", async () => {
    openPage({ date: today, holiday: null, items: [item("1", "Art", null), item("2", "Maths", ["t1", "Amit Pandey"]), item("3", "Science", ["t9", "Zoya Khan"], { entry: entry("Light") })] });
    await screen.findByRole("region", { name: "Teacher Zoya Khan" });
    expect(teachers()).toEqual(["Teacher Zoya Khan", "Teacher Amit Pandey", "Teacher No teacher"]);
  });

  it("pages ten teachers at a time", async () => {
    const many = Array.from({ length: 12 }, (_, i) => item("8", `S${i}`, [`t${i}`, `Teacher ${String(i).padStart(2, "0")}`]));
    const { user, router } = openPage({ date: today, holiday: null, items: many });
    await screen.findByRole("region", { name: "Teacher Teacher 00" });
    expect(teachers()).toHaveLength(10);
    await user.click(screen.getByRole("button", { name: "Next page" }));
    await waitFor(() => expect(teachers()).toHaveLength(2));
    expect(router.state.location.search).toContain("page=2");
  });

  it("says so when nothing is due, and shows a holiday", async () => {
    openPage({ date: today, holiday: "Diwali", items: [item("8", "Hindi", AMIT, { due: false, times: [] })] });
    expect(await screen.findByText("Holiday: Diwali")).toBeInTheDocument();
    expect(screen.getByText("No class work for this day")).toBeInTheDocument();
  });

  it("with no subject given to any class it says so and leads to the classes", async () => {
    openPage({ date: today, holiday: null, items: [] });
    expect(await screen.findByText("No subject is given to any class yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Assign subjects" })).toHaveAttribute("href", "/school-class");
  });

  it("Reminder: the school switches it on or off and picks the time; asked only when opened", async () => {
    const { calls, user } = openPage(DAY, "/teacher-activity", { extra: { "GET /classroom/reminder": () => ({ enabled: true, time: "16:00" }), "PUT /classroom/reminder": (body) => body } });
    await screen.findByRole("region", { name: "Teacher Amit Pandey" });
    expect(calls.some((c) => c.path === "/classroom/reminder")).toBe(false);
    await user.click(screen.getByRole("button", { name: "Reminder" }));
    const dialog = await screen.findByRole("dialog", { name: "Diary reminder" });
    const toggle = await within(dialog).findByRole("switch", { name: "Remind teachers who have not written the diary" });
    expect(toggle).toBeChecked();
    await user.click(within(dialog).getByRole("button", { name: /Time/ }));
    await user.click(await screen.findByRole("option", { name: "2:30 PM" }));
    await user.click(toggle);
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true));
    expect(calls.find((c) => c.method === "PUT")!.body).toEqual({ enabled: false, time: "14:30" });
    expect(await screen.findByRole("dialog", { name: "Reminder saved" })).toBeInTheDocument();
  });

  it("staff given Set the reminder have its button", async () => {
    openPage(DAY, "/teacher-activity", { role: "receptionist", permissions: ["progress.view", "progress.manage"] });
    expect(await screen.findByRole("button", { name: "Reminder" })).toBeInTheDocument();
  });

  it("the reminder is its own permission: staff who only look have no button for it, nor the way to assign subjects", async () => {
    openPage({ date: today, holiday: null, items: [] }, "/teacher-activity", { role: "receptionist", permissions: ["progress.view"] });
    expect(await screen.findByText("No subject is given to any class yet")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reminder" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Assign subjects" })).not.toBeInTheDocument();
  });
});

describe("Teacher Daily Report: Syllabus", () => {
  const chapter = (number: number, name: string, done = false) => ({ id: name, number, name, done, completedOn: done ? today : null, plannedOn: null, late: false, days: 0, startedOn: null });
  const row = (classId: string, subjectName: string, teacher: [string, string], chapters: ReturnType<typeof chapter>[]) => ({ classId, sectionId: null, classLabel: `Class ${classId}`, subjectId: subjectName.toLowerCase(), subjectName, teacherId: teacher[0], teacherName: teacher[1], chapters, current: null, late: 0 });
  const PROGRESS = {
    rows: [
      row("5", "English", DEV, []),
      row("8", "Art", DEV, []),
      row("8", "Hindi", AMIT, [chapter(1, "Surdas", true), chapter(2, "Kabir"), chapter(3, "Meera")]),
      row("8", "Mathematics", DEV, [chapter(1, "Fractions")]),
    ],
  };
  const open = (at = "/teacher-activity?view=syllabus") => openPage(DAY, at, { extra: { "GET /classroom/progress": () => PROGRESS } });
  const subjects = () => screen.findByRole("list", { name: "Subjects of Class 8" });
  const chaptersOf = (name: string) => within(screen.getByRole("region", { name: `Syllabus of ${name}` }));
  const asked = (calls: { path: string; query: string }[]) => calls.filter((c) => c.path.startsWith("/classroom")).map((c) => `${c.path}${c.query}`);

  it("shows one class only, the first with a syllabus: each subject's teacher, done and left, without reading the day", async () => {
    const { calls } = open();
    const list = await subjects();
    const hindi = within(list).getByRole("button", { name: "Hindi" });
    for (const text of ["Amit Pandey", "1 of 3 done", "2 left"]) expect(hindi).toHaveTextContent(text);
    // A chapter may be left for later: none is said to be going on.
    expect(screen.queryByText(/Going on/)).not.toBeInTheDocument();
    expect(within(list).getByRole("button", { name: "Art" })).toHaveTextContent("No syllabus yet");
    expect(screen.queryByRole("list", { name: "Subjects of Class 5" })).not.toBeInTheDocument();
    // The class's own figures: done, left, subjects with nothing written.
    expect(screen.getByRole("region", { name: "About the syllabus" }).textContent).toMatch(/ChaptersD*4D*DoneD*1D*LeftD*3D*No syllabusD*1/);
    // One filter: the class.
    expect(screen.queryByRole("button", { name: /Teacher/ })).not.toBeInTheDocument();
    expect(asked(calls)).toEqual([`/classroom/progress?from=${today}&to=${today}`]);
  });

  it("opens the first subject with a syllabus beside the list, and another when it is pressed", async () => {
    const { user } = open();
    const list = await subjects();
    expect(within(list).getByRole("button", { name: "Hindi" })).toHaveAttribute("aria-pressed", "true");
    const items = chaptersOf("Class 8 Hindi").getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual([expect.stringContaining("Surdas"), expect.stringContaining("Kabir"), expect.stringContaining("Meera")]);
    expect(items[0]).toHaveTextContent("Done");
    expect(items[1]).toHaveTextContent("Not done");
    await user.click(within(list).getByRole("button", { name: "Art" }));
    expect(chaptersOf("Class 8 Art").getByText("Dev Patel has not written the syllabus yet")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Syllabus of Class 8 Hindi" })).not.toBeInTheDocument();
  });

  it("changes the class from the dropdown or the arrows, keeping it in the address, with no new request", async () => {
    const { calls, router, user } = open();
    await subjects();
    expect(screen.getByRole("button", { name: "Next class" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Previous class" }));
    expect(await screen.findByRole("list", { name: "Subjects of Class 5" })).toBeInTheDocument();
    expect(router.state.location.search).toBe("?view=syllabus&class=5%3Anone");
    await user.click(screen.getByRole("button", { name: /Choose a class/ }));
    await user.click(await screen.findByRole("option", { name: "Class 8" }));
    expect(await subjects()).toBeInTheDocument();
    expect(asked(calls)).toHaveLength(1);
  });

  it("is a tab beside the day's report", async () => {
    const { router, user } = open("/teacher-activity");
    await screen.findByRole("region", { name: "Teacher Amit Pandey" });
    await user.click(screen.getByRole("tab", { name: "Syllabus" }));
    expect(await subjects()).toBeInTheDocument();
    expect(router.state.location.search).toBe("?view=syllabus");
  });
});

describe("Teacher Daily Report: Targets", () => {
  const row = (subjectId: string, subjectName: string, teacherName: string, lines: object[]) => ({
    classId: "c8",
    sectionId: null,
    classLabel: "Class 8",
    subjectId,
    subjectName,
    teacherName,
    mine: false,
    setBy: null,
    topicsDone: 2,
    topicsTotal: 10,
    lines,
  });
  const LIST = {
    classes: [{ classId: "c8", sectionId: null, label: "Class 8" }],
    rows: [row("hindi", "Hindi", "Amit Pandey", [{ id: "a", chapters: 4, by: "2026-09-30", when: "month_end" }]), row("art", "Art", "Ravi", [])],
  };

  it("shows a card per subject with targets, the subjects without one in a list, and the classes as cards; the day is not read", async () => {
    const { calls } = openPage(DAY, "/teacher-activity?view=targets", { extra: { "GET /classroom/targets": () => LIST } });
    const hindi = await screen.findByRole("group", { name: "Class 8 Hindi" });
    expect(hindi).toHaveTextContent("Amit Pandey2 of 10 chapters done");
    expect(hindi).toHaveTextContent("4 chaptersBy 30 SepMonth end");
    expect(screen.getByRole("list", { name: "Class 8: no target yet" })).toHaveTextContent("Art · Ravi");
    expect(within(screen.getByRole("group", { name: "Class" })).getByRole("button", { name: /Class 8/ })).toHaveTextContent("1 target");
    expect(calls.some((c) => c.path === "/classroom/day-diary")).toBe(false);
  });
});
