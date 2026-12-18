import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { authChecked, sessionStarted, signedOut } from "../../../redux/slices/authSlice";
import { fakeApi, type Call } from "../../../test/fakeApi";
import { MEENA } from "../../../test/timetableFixtures";
import type { AuthUser } from "../../../types";
import { addDays } from "../../../utils/calendar";
import { todayLabel } from "../../../utils/dashboardRange";
import { todayInIndia } from "../../../utils/students";
import DashboardPage from "../Dashboard";
import { HeaderSlotContext } from "../../../components/layout/HeaderSlot";

// The minute of the day is the test's own, so what is "now" does not hang on when the tests run.
const clock = vi.hoisted(() => ({ minutes: 7 * 60 }));
vi.mock("../../../hooks/useMinutesNow", () => ({ useMinutesNow: () => clock.minutes }));

const today = todayInIndia();
const yesterday = addDays(today, -1);

const user = (over: Partial<AuthUser> = {}): AuthUser => ({
  id: "u1",
  name: "Meena Singh",
  email: null,
  username: "meena.singh",
  role: "teacher",
  roleLabel: null,
  tenantId: "t1",
  emailVerifiedAt: null,
  ...over,
});
const tenant = { id: "t1", name: "Sunrise Public School", approvalStatus: "approved", isActive: true } as never;

const OWN = { ...MEENA, designation: "TGT (Trained graduate teacher)", maxPeriodsPerDay: 6, offDays: [6], login: null };

const MINE = { classId: "c1", sectionId: "s1", label: "Class 5 - A", isClassTeacher: true, coversToday: false, subjects: [{ id: "sub1", name: "Mathematics" }] };
const TAUGHT = { classId: "c2", sectionId: null, label: "Class 6", isClassTeacher: false, coversToday: false, subjects: [{ id: "sub2", name: "English" }] };

const lesson = (classId: string, sectionId: string | null, label: string, subjectName: string, extra: object = {}) => ({ classId, sectionId, label, subjectName, start: "08:30", end: "09:10", ...extra });
const myDay = (date: string) => ({
  date,
  day: 4,
  holiday: null,
  off: false,
  rows: [
    { kind: "period", label: "Period 1", start: "08:30", end: "09:10", period: 1, lessons: [lesson("c1", "s1", "Class 5 - A", "Mathematics")] },
    { kind: "period", label: "Period 2", start: "09:10", end: "09:50", period: 2, lessons: [] },
    { kind: "lunch", label: "Lunch", start: "10:30", end: "11:00", period: null, lessons: [] },
    { kind: "period", label: "Period 3", start: "11:00", end: "11:40", period: 3, lessons: [lesson("c2", null, "Class 6", "English", { inPlaceOf: "Dev Patel" })] },
  ],
});

const diaryItem = (classId: string, sectionId: string | null, classLabel: string, subjectName: string, entry: object | null) => ({
  classId,
  sectionId,
  classLabel,
  subjectId: `s-${subjectName}`,
  subjectName,
  teacherId: "t1",
  teacherName: "Meena Singh",
  teacherAway: null,
  times: [],
  due: true,
  canWrite: true,
  chapters: [],
  entry,
});
const diary = (date: string) => ({
  date,
  holiday: null,
  items: [diaryItem("c1", "s1", "Class 5 - A", "Mathematics", { taught: "Fractions", homework: "Exercise 3", chapterId: null, writtenBy: { name: "Meena Singh", role: "teacher" } }), diaryItem("c2", null, "Class 6", "English", null)],
});

const classDay = (date: string) => ({
  classId: "c1",
  sectionId: "s1",
  label: "Class 5 - A",
  date,
  holiday: null,
  saved: true,
  counts: { present: 20, late: 1, half_day: 0, absent: 2, leave: 1 },
  total: 24,
  students: [
    { id: "a", name: "Asha Verma", admissionNumber: "A-1", rollNumber: 1, status: "absent" },
    { id: "b", name: "Kabir Rao", admissionNumber: "A-2", rollNumber: 2, status: "present" },
  ],
});

const attendanceToday = { date: today, status: "present", checkedInTime: "08:22", lateByMinutes: 0, school: { start: "08:15", end: "14:20" }, canCheckIn: false, why: null, log: [] };

type Handlers = Record<string, (body?: unknown, query?: URLSearchParams) => unknown>;
const handlers = (over: Handlers = {}): Handlers => ({
  "GET /staff/teachers/me": () => OWN,
  "GET /classroom/my-classes": () => ({ items: [MINE, TAUGHT] }),
  "GET /attendance/teachers/me": () => attendanceToday,
  "GET /attendance/teachers/me/month": (_b, q) => ({ month: q?.get("month"), from: "", to: "", row: { id: "t1", name: "Meena Singh", records: [{ date: yesterday, status: "leave", checkedInTime: null, lateByMinutes: null, log: [] }], tally: {} } }),
  "GET /exams/my-duties": () => ({ items: [] }),
  "GET /timetable/my-day": (_b, q) => myDay(q!.get("date")!),
  "GET /classroom/day-diary": (_b, q) => diary(q!.get("date")!),
  "GET /classroom/my-class/attendance": (_b, q) => classDay(q!.get("date")!),
  "GET /classroom/leaves": () => ({ items: [{ id: "l1", status: "pending", canDecide: true }] }),
  "GET /classroom/calendar": () => ({ items: [{ id: "e1", title: "Annual Day", kind: "event", startDate: addDays(today, 5), endDate: addDays(today, 5), note: null, source: "school" }], hidden: [] }),
  "GET /classroom/my-class/teachers-away": () => ({ items: [] }),
  ...over,
});

function openHome(over: Handlers = {}, who: Partial<AuthUser> = { holdsClass: true }, at = "/dashboard", bar: HTMLElement | null = null) {
  store.dispatch(sessionStarted({ user: user(who), tenant }));
  store.dispatch(authChecked());
  const calls = fakeApi(handlers(over));
  const router = createMemoryRouter(
    [
      { path: "/dashboard", element: <DashboardPage /> },
      { path: "/my-class", element: <p>My class page</p> },
    ],
    { initialEntries: [at] }
  );
  render(
    <Provider store={store}>
      <ToastProvider>
        <HeaderSlotContext.Provider value={bar}>
          <RouterProvider router={router} />
        </HeaderSlotContext.Provider>
      </ToastProvider>
    </Provider>
  );
  return { calls, router };
}

beforeEach(() => {
  clock.minutes = 7 * 60;
  store.dispatch(signedOut());
});
afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  store.dispatch(signedOut());
  vi.unstubAllGlobals();
});

const queriesOf = (calls: Call[], path: string) => calls.filter((c) => c.path === path).map((c) => c.query);
const region = (name: string) => screen.findByRole("region", { name });

describe("A teacher's home", () => {
  it("says the day's special day on top and keeps it under Coming up, from the one reading of the calendar", async () => {
    const special = [{ id: "s1", date: today, endDate: today, title: "PTM", classIds: ["c5"], classNames: ["Class 5"], slots: [], activity: { name: "Meeting", start: "09:00", end: "11:00" }, note: null }];
    const { calls } = openHome({ "GET /classroom/calendar": () => ({ items: [], hidden: [], special }) });
    const line = await screen.findByRole("link", { name: /Today: PTM/ });
    expect(line).toHaveTextContent("Class 5 · No classes · Meeting 9:00 AM to 11:00 AM");
    expect(await region("Coming up")).toHaveTextContent("Special day");
    expect(queriesOf(calls, "/classroom/calendar")).toHaveLength(1);
  });

  it("greets the teacher with their post and load in one line, and keeps no long table of their record", async () => {
    openHome();
    expect(await screen.findByRole("heading", { level: 1, name: /Good (morning|afternoon|evening), Meena/ })).toBeInTheDocument();
    const about = await screen.findByRole("list", { name: "About me" });
    await waitFor(() => expect(within(about).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["TGT (Trained graduate teacher)", "T-1", "2 classes", "12 periods a week"]));
    expect(screen.queryByRole("region", { name: "About you" })).not.toBeInTheDocument();
  });

  it("shows the day's periods with class, subject, who they stand in for, the free ones and the breaks, and whether class work is written", async () => {
    openHome();
    const periods = await region("Periods");
    // Their own periods are "My periods" (as in the app), so the link is not mistaken for the class's Time table.
    expect(within(periods).getByRole("link", { name: "My periods →" })).toHaveAttribute("href", "/class-timetable");
    const first = await within(periods).findByRole("listitem", { name: "Period 1" });
    expect(first).toHaveTextContent("Class 5 - A");
    expect(first).toHaveTextContent("Mathematics");
    // A small card like the Time table's Today (2026-12-04): the period's name and its time on one line.
    expect(first).toHaveTextContent("Period 1");
    expect(first).toHaveTextContent("8:30 AM to 9:10 AM");
    await within(first).findByText("Written");
    expect(within(periods).getByRole("listitem", { name: "Period 2" })).toHaveTextContent("Free");
    expect(within(periods).getByRole("listitem", { name: "Lunch" })).toBeInTheDocument();
    const third = within(periods).getByRole("listitem", { name: "Period 3" });
    expect(third).toHaveTextContent("in place of Dev Patel");
    expect(within(third).getByRole("button", { name: "Write Class 6 English" })).toBeInTheDocument();
  });

  it("says what is going on now and what is next, and marks the periods done and next", async () => {
    clock.minutes = 10 * 60 + 33;
    openHome();
    const periods = await region("Periods");
    const now = await within(periods).findByRole("group", { name: "Now and next" });
    expect(now).toHaveTextContent("Lunch now");
    expect(now).toHaveTextContent("Next: Period 3, Class 6 English at 11:00 AM (in 27 min)");
    expect(within(periods).getByRole("listitem", { name: "Period 1" })).toHaveTextContent("Done");
    expect(within(periods).getByRole("listitem", { name: "Period 2" })).not.toHaveTextContent("Done");
    expect(within(periods).getByRole("listitem", { name: "Lunch" })).toHaveTextContent("Now");
    expect(within(periods).getByRole("listitem", { name: "Period 3" })).toHaveTextContent("Next");
  });

  it("says nothing of now or done for another day", async () => {
    clock.minutes = 10 * 60 + 33;
    openHome({}, { holdsClass: true }, `/dashboard?date=${yesterday}`);
    const periods = await region("Periods");
    await within(periods).findByRole("listitem", { name: "Period 1" });
    expect(within(periods).queryByRole("group", { name: "Now and next" })).not.toBeInTheDocument();
    expect(periods).not.toHaveTextContent("Done");
    expect(periods).not.toHaveTextContent("Next");
  });

  it("puts the search in the bar above the page on a wide screen", async () => {
    const bar = document.body.appendChild(document.createElement("div"));
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
    openHome({}, { holdsClass: true }, "/dashboard", bar);
    expect(await within(bar).findByRole("searchbox", { name: "Search a student or class" })).toBeInTheDocument();
    expect(screen.getAllByRole("searchbox")).toHaveLength(1);
    bar.remove();
  });

  it("says how much of the class is in school", async () => {
    openHome();
    const mine = await region("Class 5 - A today");
    expect(await within(mine).findByText("88% in school")).toBeInTheDocument();
  });

  it("makes one box of the free periods that run to the end of the day, and leaves a free period before a class as it is", async () => {
    const free = (period: number, start: string, end: string) => ({ kind: "period", label: `Period ${period}`, start, end, period, lessons: [] });
    openHome({
      "GET /timetable/my-day": (_b, q) => {
        const base = myDay(q!.get("date")!);
        return { ...base, rows: [...base.rows, free(4, "11:40", "12:20"), free(5, "12:20", "13:00"), free(6, "13:00", "13:40")] };
      },
    });
    const periods = await region("Periods");
    const rest = await within(periods).findByRole("listitem", { name: "Period 4 to 6" });
    expect(rest).toHaveTextContent("11:40 AM to 1:40 PM");
    expect(rest).toHaveTextContent("No class assigned");
    for (const name of ["Period 4", "Period 5", "Period 6"]) expect(within(periods).queryByRole("listitem", { name }), name).not.toBeInTheDocument();
    expect(within(periods).getByRole("listitem", { name: "Period 2" })).toHaveTextContent("Free");
    expect(within(periods).getByRole("listitem", { name: "Lunch" })).toBeInTheDocument();
  });

  it("lists the class work expected that day which has no period to hang on, so the count and the Write buttons agree", async () => {
    openHome({ "GET /classroom/day-diary": (_b, q) => ({ ...diary(q!.get("date")!), items: [...diary(q!.get("date")!).items, diaryItem("c9", null, "Class 11 Home Science", "Hindi", null)] }) });
    const periods = await region("Periods");
    const also = await within(periods).findByRole("list", { name: "Also to write" });
    expect(within(also).getAllByRole("listitem")).toHaveLength(1);
    expect(within(also).getByRole("button", { name: "Write Class 11 Home Science Hindi" })).toBeInTheDocument();
  });

  it("puts the day's figures on top: their own attendance, periods, their class and class work", async () => {
    openHome();
    await waitFor(() => expect(screen.getByRole("region", { name: "My attendance" })).toHaveTextContent("Present"));
    await waitFor(() => expect(screen.getByRole("group", { name: "Periods" })).toHaveTextContent("2"));
    expect(screen.getByRole("group", { name: "Periods" })).toHaveTextContent("1 free");
    await waitFor(() => expect(screen.getByRole("group", { name: "Class attendance" })).toHaveTextContent("21/24"));
    await waitFor(() => expect(screen.getByRole("group", { name: "Class work" })).toHaveTextContent("1/2"));
  });

  it("shows a class teacher who is absent in their class and the leave requests waiting", async () => {
    openHome();
    const mine = await region("Class 5 - A today");
    expect(await within(mine).findByText("Asha Verma")).toBeInTheDocument();
    expect(within(mine).queryByText("Kabir Rao")).not.toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /1 student leave request is waiting/ })).toHaveAttribute("href", "/leaves");
    expect(await within(await region("Coming up")).findByText("Annual Day")).toBeInTheDocument();
  });

  it("asks a teacher who only teaches nothing about attendance, leave or teachers away", async () => {
    const { calls } = openHome({ "GET /classroom/my-classes": () => ({ items: [TAUGHT] }) }, {});
    await within(await region("Periods")).findByRole("listitem", { name: "Period 1" });
    await screen.findByRole("list", { name: "My classes" });
    const asked = calls.map((c) => c.path);
    expect(asked).not.toContain("/classroom/my-class/attendance");
    expect(asked).not.toContain("/classroom/leaves");
    expect(asked).not.toContain("/classroom/my-class/teachers-away");
    expect(screen.queryByRole("group", { name: "Class attendance" })).not.toBeInTheDocument();
  });

  it("moves a day back and forward with the arrows, and shows that day's periods, class and own attendance", async () => {
    const { calls, router } = openHome();
    const days = await screen.findByRole("group", { name: "Day" });
    expect(within(days).getByText(todayLabel(today, today))).toBeInTheDocument();
    await userEvent.click(within(days).getByRole("button", { name: "Previous day" }));
    expect(within(days).getByText(todayLabel(yesterday, today))).toBeInTheDocument();
    await waitFor(() => expect(queriesOf(calls, "/timetable/my-day")).toContain(`?date=${yesterday}`));
    await waitFor(() => expect(queriesOf(calls, "/classroom/day-diary")).toContain(`?view=mine&date=${yesterday}`));
    await waitFor(() => expect(screen.getByRole("region", { name: "My attendance" })).toHaveTextContent("Leave"));
    expect(router.state.location.search).toBe(`?date=${yesterday}`);
    await userEvent.click(within(days).getByRole("button", { name: "Today" }));
    expect(router.state.location.search).toBe("");
    await userEvent.click(within(days).getByRole("button", { name: "Next day" }));
    expect(within(days).getByText(todayLabel(addDays(today, 1), today))).toBeInTheDocument();
    // A day to come: nothing of attendance or class work is asked for it.
    await waitFor(() => expect(queriesOf(calls, "/timetable/my-day")).toContain(`?date=${addDays(today, 1)}`));
    expect(queriesOf(calls, "/classroom/day-diary")).not.toContain(`?view=mine&date=${addDays(today, 1)}`);
  });

  it("finds a student from the search box and opens them in My class", async () => {
    const { calls, router } = openHome({
      "GET /classroom/my-class/search": () => ({ items: [{ id: "st1", name: "Asha Verma", admissionNumber: "A-1", rollNumber: 4, classId: "c1", sectionId: "s1", classLabel: "Class 5 - A" }], more: false }),
    });
    await userEvent.type(await screen.findByRole("searchbox", { name: "Search a student or class" }), "ash");
    const results = await region("Search results");
    const found = await within(results).findByRole("link", { name: /Asha Verma/ });
    expect(found).toHaveTextContent("Class 5 - A · Roll 4 · A-1");
    expect(queriesOf(calls, "/classroom/my-class/search")).toEqual(["?search=ash"]);
    await userEvent.click(found);
    expect(router.state.location.pathname).toBe("/my-class");
    expect(router.state.location.search).toBe("?class=c1:s1&student=st1");
  });

  it("finds a class by its name or subject without asking the server twice, and says when nobody matches", async () => {
    openHome({ "GET /classroom/my-class/search": () => ({ items: [], more: false }) });
    await screen.findByRole("list", { name: "My classes" });
    await userEvent.type(screen.getByRole("searchbox", { name: "Search a student or class" }), "engl");
    const results = await region("Search results");
    expect(within(results).getByRole("link", { name: /Class 6/ })).toHaveAttribute("href", "/my-class?class=c2:");
    expect(await within(results).findByText("No student matches")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("region", { name: "Search results" })).not.toBeInTheDocument();
  });

  it("says Mother teacher on a class whose week is kept that way, and names a helper's class in the line under the name", async () => {
    openHome({
      "GET /staff/teachers/me": () => ({ ...OWN, load: { sections: 0, periodsAllotted: 0 } }),
      "GET /classroom/my-classes": () => ({
        items: [
          { ...MINE, isClassTeacher: true, isMotherTeacher: true, label: "Nursery - A" },
          { classId: "c3", sectionId: null, label: "LKG", isClassTeacher: false, isHelper: true, coversToday: false, subjects: [] },
        ],
      }),
    });
    const classes = await screen.findByRole("list", { name: "My classes" });
    expect(classes).toHaveTextContent("Mother teacher");
    const about = await screen.findByRole("list", { name: "About me" });
    await waitFor(() => expect(within(about).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["TGT (Trained graduate teacher)", "T-1", "Mother teacher of Nursery - A", "Helper teacher of LKG"]));
  });

  it("shows the whole of a long word on My attendance, never cut off", async () => {
    openHome({ "GET /attendance/teachers/me": () => ({ ...attendanceToday, status: "added_late", checkedInTime: null }) });
    const word = await screen.findByText("Added after school hours");
    expect(word).not.toHaveClass("truncate");
  });

  it("tells a class teacher who of their class's teachers is away", async () => {
    openHome({ "GET /classroom/my-class/teachers-away": () => ({ items: [{ classId: "c1", sectionId: "s1", label: "Class 5 - A", teachers: [{ teacherId: "t2", name: "Dev Patel", subjects: ["English"], today: { status: "leave", periods: [] }, leaves: [] }] }] }) });
    const box = await region("Teachers away");
    expect(within(box).getByText("Dev Patel")).toBeInTheDocument();
  });

  it("says a holiday instead of periods", async () => {
    openHome({ "GET /timetable/my-day": (_b, q) => ({ date: q!.get("date"), day: 4, holiday: "Diwali", off: false, rows: [] }) });
    expect(await within(await region("Periods")).findByText("Holiday: Diwali")).toBeInTheDocument();
  });

  it("on an exam day names the duty and the class writing, offers no Write for that class and no Free during the duty", async () => {
    const exam = "Half-Yearly Exam";
    openHome({
      "GET /timetable/my-day": (_b, q) => {
        const base = myDay(q!.get("date")!);
        return {
          ...base,
          rows: base.rows.map((r) => (r.label === "Period 1" ? { ...r, lessons: [lesson("c1", "s1", "Class 5 - A", "Mathematics", { exam })] } : r)),
          exams: [{ classId: "c1", sectionId: "s1", label: "Class 5 - A", names: [exam], startTime: "08:30", endTime: "09:10", reportTime: "08:00", papers: [{ subject: "Mathematics", startTime: "08:30", endTime: "09:10" }] }],
          duties: [{ examId: "e1", examName: exam, room: "Room 101", startTime: "09:10", endTime: "09:50", reportTime: "08:40", with: [] }],
        };
      },
      "GET /classroom/day-diary": (_b, q) => ({ date: q!.get("date"), holiday: null, items: [{ ...diaryItem("c1", "s1", "Class 5 - A", "Mathematics", null), due: false }, diaryItem("c2", null, "Class 6", "English", null)] }),
    });
    const periods = await region("Periods");
    const first = await within(periods).findByRole("listitem", { name: "Period 1" });
    expect(first).toHaveTextContent("Half-Yearly Exam: no class");
    expect(within(first).queryByRole("button")).not.toBeInTheDocument();
    const second = within(periods).getByRole("listitem", { name: "Period 2" });
    expect(second).toHaveTextContent("Exam duty: Room 101");
    expect(second).not.toHaveTextContent("Free");
    expect(within(periods).getByRole("list", { name: "Exams of the day" })).toHaveTextContent("9:10 AM to 9:50 AM · Come by 8:40 AM");
    expect(within(periods).queryByRole("list", { name: "Also to write" })).not.toBeInTheDocument();
    // One period is held (Class 6); the exam class's period is the only free one.
    await waitFor(() => expect(screen.getByRole("group", { name: "Periods" })).toHaveTextContent("1 free"));
    expect(screen.getByRole("group", { name: "Periods" })).toHaveTextContent("1");
  });

  it("is not the school's dashboard, and says so when the login is not tied to a teacher record", async () => {
    openHome({
      "GET /staff/teachers/me": () => new Response(JSON.stringify({ success: false, message: "Your teacher record was not found. Ask your school.", code: "TEACHER_NOT_FOUND" }), { status: 404, headers: { "Content-Type": "application/json" } }),
    });
    expect(await screen.findByText("Your teacher record was not found. Ask your school.")).toBeInTheDocument();
    for (const text of ["Administrators", "Add a student", "Send a notice", "Approved and live"]) expect(screen.queryByText(text), text).not.toBeInTheDocument();
  });
});
