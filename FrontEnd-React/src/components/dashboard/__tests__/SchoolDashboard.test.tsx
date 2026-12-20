import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { authChecked, sessionStarted, signedOut } from "../../../redux/slices/authSlice";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import type { SchoolDashboard as Dashboard, SchoolOffice, SchoolTrend } from "../../../types";
import { SchoolDashboard } from "../SchoolDashboard";

/**
 * The school's home page (2026-12-07, owner: "poora aise hi bana do"): a greeting and the days to look at (Today, This week, This month, Custom),
 * and EVERY figure and card about those days, compared with as many days before: children and teachers present, fees collected, money spent and
 * the balance; the attendance, where the money went, admission (inquiries to new students), the classes with the most absences. "Needs your
 * attention" is the one card about right now, and "Coming up" the days ahead. ONE request for the school, one for the money and the inquiries
 * (only for a person who may see them), and the chart for more than one day. Tuesday 10 Nov 2026, 11:00 in India.
 */


const months = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];

const TODAY = "2026-11-10";

const dashboard = (over: Partial<Dashboard> = {}): Dashboard => ({
  date: TODAY,
  academicYear: { id: "y1", name: "2026-2027" },
  classes: 3,
  students: {
    total: 120,
    byClass: [
      { classId: "c1", name: "Class 1", enrolled: 50 },
      { classId: "c2", name: "Class 2", enrolled: 70 },
    ],
    gender: { male: 70, female: 48, other: 2 },
  },
  people: { teachers: 8, staff: 3 },
  attendance: {
    working: true,
    holiday: null,
    students: { present: 90, late: 4, half_day: 0, absent: 20, leave: 2, percent: 81, classesTaken: 2, classesTotal: 3 },
    teachers: { total: 8, present: 5, late: 1, half_day: 0, absent: 1 },
  },
  admissions: months.map((month, i) => ({ month, count: [0, 0, 4, 9, 6, 2][i] })),
  attention: [
    { kind: "teachers_absent", count: 1 },
    { kind: "attendance_pending", count: 1 },
    { kind: "leave_pending", count: 2 },
  ],
  upcoming: [
    { title: "Sports Day", kind: "event", startDate: "2026-11-12", endDate: "2026-11-12" },
    { title: "Children's Day", kind: "holiday", startDate: "2026-11-14", endDate: "2026-11-14" },
    { title: "Half-Yearly Exam", kind: "exam", startDate: "2026-11-20", endDate: "2026-11-27" },
  ],
  period: {
    from: TODAY,
    to: TODAY,
    previous: { from: "2026-11-09", to: "2026-11-09" },
    workingDays: 1,
    students: { admitted: 3, admittedBefore: 1 },
    attendance: { present: 90, late: 4, half_day: 0, absent: 20, leave: 2, percent: 81, before: { absent: 10, percent: 75 } },
    teachers: { present: 5, late: 1, half_day: 0, absent: 1, percent: 86, before: { percent: 80 } },
    leaves: { asked: 4, askedBefore: 2 },
    absentClasses: [
      { classId: "c2", name: "Class 2", absent: 12, marks: 70 },
      { classId: "c1", name: "Class 1", absent: 8, marks: 50 },
    ],
  },
  day: { working: true, holiday: null, start: "08:30", end: "14:20" },
  ...over,
});

/** The children's attendance day by day for the chart: this week, Monday to Sunday. */
const trend = (over: Partial<SchoolTrend> = {}): SchoolTrend => ({
  period: "week",
  from: "2026-11-09",
  to: "2026-11-15",
  points: ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15"].map((date, i) => ({ date, percent: [82, 81, null, null, null, null, null][i] })),
  percent: 81,
  before: 78,
  ...over,
});

const NEW_SCHOOL: Dashboard = dashboard({
  classes: 22,
  students: { total: 0, byClass: [], gender: { male: 0, female: 0, other: 0 } },
  people: { teachers: 0, staff: 0 },
  attendance: { working: true, holiday: null, students: { present: 0, late: 0, half_day: 0, absent: 0, leave: 0, percent: null, classesTaken: 0, classesTotal: 0 }, teachers: { total: 0, present: 0, late: 0, half_day: 0, absent: 0 } },
  admissions: months.map((month) => ({ month, count: 0 })),
  attention: [],
  upcoming: [],
  period: {
    from: TODAY,
    to: TODAY,
    previous: { from: "2026-11-09", to: "2026-11-09" },
    workingDays: 1,
    students: { admitted: 0, admittedBefore: 0 },
    attendance: { present: 0, late: 0, half_day: 0, absent: 0, leave: 0, percent: null, before: { absent: 0, percent: null } },
    teachers: { present: 0, late: 0, half_day: 0, absent: 0, percent: null, before: { percent: null } },
    leaves: { asked: 0, askedBefore: 0 },
    absentClasses: [],
  },
});

function openDashboard(
  answer: Dashboard | Response | (() => Promise<unknown>) | ((query: URLSearchParams) => unknown) = dashboard(),
  role = "school_admin",
  chart: SchoolTrend | ((query: URLSearchParams) => unknown) = trend(),
  extra: Record<string, Handler> = {},
  permissions?: string[]
) {
  store.dispatch(
    sessionStarted({
      user: { id: "u1", name: "Anuj", email: "a@school.example", username: null, role, roleLabel: null, tenantId: "t1", emailVerifiedAt: null, ...(permissions ? { permissions, schoolPermissions: permissions } : {}) },
      tenant: { id: "t1", name: "Ganesha Public School", approvalStatus: "approved", isActive: true },
    } as never)
  );
  store.dispatch(authChecked());
  const calls = fakeApi({
    "GET /dashboard/school": typeof answer === "function" ? (_body, query) => (answer as (q: URLSearchParams) => unknown)(query) : () => answer,
    "GET /dashboard/school/trend": typeof chart === "function" ? (_body, query) => chart(query) : () => chart,
    "GET /academics/academic-years/current": () => ({ year: { id: "y1", name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31", status: "active", activatedAt: null }, needsSetUp: false }),
    ...extra,
  });
  const router = createMemoryRouter([{ path: "/dashboard", element: <SchoolDashboard /> }], { initialEntries: ["/dashboard"] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return calls;
}

// A figure of the top row: its own group, named by what it counts.
const tile = (name: string) => screen.getByRole("group", { name });
// The figures come with the numbers, so a test waits for one before it looks at it.
const tileWhenThere = (name: string) => screen.findByRole("group", { name });
const days = (calls: Call[]) => asked(calls, "/dashboard/school").map((c) => new URLSearchParams(c.query).get("from") + " to " + new URLSearchParams(c.query).get("to"));
// A card appears when the numbers have come.
const card = (name: string) => screen.findByRole("region", { name });
const asked = (calls: Call[], path: string) => calls.filter((c) => c.path === path);

beforeEach(() => {
  // 11:00 in India on Tuesday 10 Nov 2026. Only the clock and the page's once-a-minute tick are faked: requests and waiting run as they are.
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(new Date("2026-11-10T05:30:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  store.dispatch(signedOut());
  vi.unstubAllGlobals();
});

describe("a staff member's own attendance on the school's dashboard (2026-11-22: the staff mark themselves, the school only looks)", () => {
  const MY_DAY = { date: "2026-11-10", status: "pending", checkedInTime: null, lateByMinutes: null, log: [], school: { start: "08:30", end: "14:20" }, canCheckIn: true, why: null, onLeave: false, method: "button", scanOut: true, undoUntil: null };

  it("a staff member the school gave the dashboard (a receptionist) has the I am present card on it", async () => {
    const calls = openDashboard(dashboard(), "receptionist", trend(), { "GET /attendance/staff/me": () => MY_DAY });
    const mine = await card("My attendance");
    expect(await within(mine).findByRole("button", { name: "I am present" })).toBeInTheDocument();
    expect(asked(calls, "/attendance/staff/me")).toHaveLength(1);
  });

  it("the school admin is not a staff member: no card, and their own staff day is never asked for", async () => {
    const calls = openDashboard();
    await within(await tileWhenThere("Students present")).findByText("81%");
    expect(screen.queryByRole("region", { name: "My attendance" })).not.toBeInTheDocument();
    expect(asked(calls, "/attendance/staff/me")).toHaveLength(0);
  });
});

/** The money and the inquiries of the days picked (GET /dashboard/school/office), for a person who may open the Day book or the Inquiries. */
const office = (over: Partial<SchoolOffice> = {}): SchoolOffice => ({
  from: TODAY,
  to: TODAY,
  previous: { from: "2026-11-09", to: "2026-11-09" },
  money: {
    totals: { fees: 7000, refunds: 300, expenses: 1450, salary: 10000, in: 7000, out: 11750, net: -4750 },
    before: { fees: 3500, refunds: 0, expenses: 2000, salary: 0, in: 3500, out: 2000, net: 1500 },
    spentOn: [
      { head: "Salaries", amount: 10000 },
      { head: "Electricity", amount: 1200 },
      { head: "Fees given back", amount: 300 },
      { head: "Stationery and printing", amount: 250 },
    ],
  },
  inquiries: { asked: 4, askedBefore: 2, admitted: 1, admittedBefore: 0 },
  ...over,
});
const withOffice = (answer: SchoolOffice = office()) => ({ "GET /dashboard/school/office": () => answer });

describe("the top of the page", () => {
  it("greets the person like Medisetu does, names the school, and says which session it is", async () => {
    openDashboard();
    expect(await screen.findByRole("heading", { level: 1, name: /Hello Anuj/ })).toBeInTheDocument();
    expect(screen.getByText("Here's what's happening at Ganesha Public School today.")).toBeInTheDocument();
    expect(await screen.findByText("2026-2027")).toBeInTheDocument();
  });

  it("offers Today, This Week, This Month and Custom, and opens on Today", async () => {
    openDashboard();
    const filter = await screen.findByRole("group", { name: "Days" });
    expect(within(filter).getByRole("button", { name: "Today, 10 Nov" })).toHaveAttribute("aria-pressed", "true");
    for (const name of ["This Week", "This Month", "This Year", "Custom"]) expect(within(filter).getByRole("button", { name })).toHaveAttribute("aria-pressed", "false");
  });
});

describe("the days to look at: every figure and card follows them", () => {
  it("opens on today and asks for today only: ONE request for the school, ONE for the money", async () => {
    const calls = openDashboard(dashboard(), "school_admin", trend(), withOffice());
    await within(await tileWhenThere("Fees collected")).findByText("₹7,000.00");
    expect(days(calls)).toEqual([`${TODAY} to ${TODAY}`]);
    expect(asked(calls, "/dashboard/school/office").map((c) => c.query)).toEqual([`?from=${TODAY}&to=${TODAY}`]);
    // One day has no chart to draw: its marks are in the attendance card, so the trend is not asked for.
    expect(asked(calls, "/dashboard/school/trend")).toHaveLength(0);
  });

  it("This Week asks Monday to Sunday for the figures, the money and the chart, and says so under the greeting; This Month asks the whole month", async () => {
    const calls = openDashboard(dashboard(), "school_admin", trend(), withOffice());
    await within(await tileWhenThere("Students present")).findByText("81%");
    fireEvent.click(screen.getByRole("button", { name: "This Week" }));
    await waitFor(() => expect(days(calls).at(-1)).toBe("2026-11-09 to 2026-11-15"));
    await waitFor(() => expect(asked(calls, "/dashboard/school/trend").at(-1)?.query).toBe("?from=2026-11-09&to=2026-11-15"));
    await waitFor(() => expect(asked(calls, "/dashboard/school/office").at(-1)?.query).toBe("?from=2026-11-09&to=2026-11-15"));
    expect(await screen.findByText("School performance · 9 Nov – 15 Nov")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "This Month" }));
    await waitFor(() => expect(days(calls).at(-1)).toBe("2026-11-01 to 2026-11-30"));
    await waitFor(() => expect(asked(calls, "/dashboard/school/trend").at(-1)?.query).toBe("?from=2026-11-01&to=2026-11-30"));
    expect(await screen.findByText("School performance · 1 Nov – 30 Nov")).toBeInTheDocument();
  });

  it("the arrows step a day at a time: Yesterday, then back to Today", async () => {
    const calls = openDashboard();
    await within(await tileWhenThere("Students present")).findByText("81%");
    fireEvent.click(screen.getByRole("button", { name: "Previous day" }));
    await waitFor(() => expect(days(calls).at(-1)).toBe("2026-11-09 to 2026-11-09"));
    expect(await screen.findByRole("button", { name: "Yesterday, 9 Nov" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next day" }));
    await waitFor(() => expect(days(calls).at(-1)).toBe(`${TODAY} to ${TODAY}`));
    expect(await screen.findByRole("button", { name: "Today, 10 Nov" })).toBeInTheDocument();
  });

  const WINDOW = "Select date range";

  it("Custom opens the window Select date range (ready-made ranges and a calendar): the page asks for the days when they are applied, and the tab says them", async () => {
    const user = userEvent.setup();
    const calls = openDashboard();
    await within(await tileWhenThere("Students present")).findByText("81%");
    await user.click(screen.getByRole("button", { name: "Custom" }));
    const dialog = await screen.findByRole("dialog", { name: WINDOW });
    expect(within(within(dialog).getByRole("group", { name: "Ready-made ranges" })).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Today",
      "This Week",
      "Last Week",
      "Last 7 Days",
      "This Month",
      "Last Month",
    ]);
    await user.click(within(dialog).getByRole("button", { name: "Last Month" }));
    await user.click(within(dialog).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(days(calls).at(-1)).toBe("2026-10-01 to 2026-10-31"));
    expect(await screen.findByRole("button", { name: "October 2026" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("dialog", { name: WINDOW })).not.toBeInTheDocument();
  });

  it("two clicks in its calendar pick any days; a first click alone is a one-day range", async () => {
    const user = userEvent.setup();
    const calls = openDashboard();
    await within(await tileWhenThere("Students present")).findByText("81%");
    await user.click(screen.getByRole("button", { name: "Custom" }));
    let dialog = await screen.findByRole("dialog", { name: WINDOW });
    await user.click(within(dialog).getByRole("button", { name: "3 November 2026" }));
    await user.click(within(dialog).getByRole("button", { name: "12 November 2026" }));
    await user.click(within(dialog).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(days(calls).at(-1)).toBe("2026-11-03 to 2026-11-12"));
    expect(await screen.findByRole("button", { name: "3 Nov – 12 Nov" })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "3 Nov – 12 Nov" }));
    dialog = await screen.findByRole("dialog", { name: WINDOW });
    await user.click(within(dialog).getByRole("button", { name: "5 November 2026" }));
    await user.click(within(dialog).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(days(calls).at(-1)).toBe("2026-11-05 to 2026-11-05"));
  });

  it("Cancel on Custom leaves everything as it was and asks for nothing new", async () => {
    const user = userEvent.setup();
    const calls = openDashboard();
    await within(await tileWhenThere("Students present")).findByText("81%");
    await user.click(screen.getByRole("button", { name: "This Week" }));
    await waitFor(() => expect(days(calls)).toHaveLength(2));
    await user.click(screen.getByRole("button", { name: "Custom" }));
    await user.click(within(await screen.findByRole("dialog", { name: WINDOW })).getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "9 Nov – 15 Nov" })).toHaveAttribute("aria-pressed", "true");
    expect(days(calls)).toHaveLength(2);
  });

  it("a week, a month and a year have arrows of their own (2026-12-12)", async () => {
    const calls = openDashboard();
    await within(await tileWhenThere("Students present")).findByText("81%");
    fireEvent.click(screen.getByRole("button", { name: "This Week" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous week" }));
    await waitFor(() => expect(days(calls).at(-1)).toBe("2026-11-02 to 2026-11-08"));
    fireEvent.click(screen.getByRole("button", { name: "This Month" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    await waitFor(() => expect(days(calls).at(-1)).toBe("2026-10-01 to 2026-10-31"));
    fireEvent.click(screen.getByRole("button", { name: "This Year" }));
    await waitFor(() => expect(days(calls).at(-1)).toBe("2026-04-01 to 2027-03-31"));
    expect(screen.getByRole("button", { name: "2026-27" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Previous year" }));
    await waitFor(() => expect(days(calls).at(-1)).toBe("2025-04-01 to 2026-03-31"));
  });
});

describe("the figures on top", () => {
  it("students present is the share of the children that came, up by points on the days before, with how many were absent", async () => {
    openDashboard();
    const students = await tileWhenThere("Students present");
    expect(await within(students).findByText("81%")).toBeInTheDocument();
    expect(within(students).getByText("↑ +6%")).toBeInTheDocument();
    expect(within(students).getByText("vs yesterday · 20 absent")).toBeInTheDocument();
  });

  it("teachers present on one day is how many of the teachers came; over more days it is the share", async () => {
    openDashboard();
    const teachers = await tileWhenThere("Teachers present");
    expect(await within(teachers).findByText("6 / 7")).toBeInTheDocument();
    expect(within(teachers).getByText("↑ +6%")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "This Week" }));
    expect(await within(await tileWhenThere("Teachers present")).findByText("86%")).toBeInTheDocument();
  });

  it("the money: fees collected, money spent (expenses, salary, fees given back) and the balance, each against the days before", async () => {
    openDashboard(dashboard(), "school_admin", trend(), withOffice());
    const fees = await tileWhenThere("Fees collected");
    expect(await within(fees).findByText("₹7,000.00")).toBeInTheDocument();
    expect(within(fees).getByText("↑ +100%")).toBeInTheDocument();
    const spent = tile("Money spent");
    expect(within(spent).getByText("₹11,750.00")).toBeInTheDocument();
    // More spent is the bad direction.
    expect(within(spent).getByText("↑ +488%").className).toContain("text-danger");
    expect(within(tile("Balance")).getByText("-₹4,750.00")).toBeInTheDocument();
    // Money out beyond what came in is not "in balance".
    expect(within(tile("Balance")).getByText("Overspent")).toBeInTheDocument();
  });

  it("a person who may not see the money has no money figures, and the page does not ask for it", async () => {
    const calls = openDashboard(dashboard(), "receptionist", trend(), { "GET /attendance/staff/me": () => null }, ["dashboard.view", "attendance.view"]);
    await within(await tileWhenThere("Students present")).findByText("81%");
    for (const name of ["Fees collected", "Money spent", "Balance"]) expect(screen.queryByRole("group", { name })).not.toBeInTheDocument();
    expect(asked(calls, "/dashboard/school/office")).toHaveLength(0);
  });

  it("each comparison says what it is against: the tab decides the words", async () => {
    openDashboard();
    await within(await tileWhenThere("Students present")).findByText("81%");
    fireEvent.click(screen.getByRole("button", { name: "This Week" }));
    expect(await within(await tileWhenThere("Teachers present")).findByText("vs last week")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "This Month" }));
    expect(await within(await tileWhenThere("Teachers present")).findByText("vs last month")).toBeInTheDocument();
  });

  it("says a dash, not 0%, when nothing was marked, and shows no change it cannot know", async () => {
    openDashboard(NEW_SCHOOL);
    const students = await tileWhenThere("Students present");
    expect(await within(students).findByText("–")).toBeInTheDocument();
    expect(within(students).queryByText("0%")).not.toBeInTheDocument();
    expect(within(students).queryByText(/vs yesterday/)).not.toBeInTheDocument();
    expect(within(tile("Teachers present")).getByText("–")).toBeInTheDocument();
  });

  it("leads to the pages for the people who run the school; anyone else only to the pages their permissions open", async () => {
    openDashboard(dashboard(), "school_admin", trend(), withOffice());
    await within(await tileWhenThere("Fees collected")).findByText("₹7,000.00");
    expect(tile("Students present").closest("a")).toHaveAttribute("href", "/attendance/students");
    expect(tile("Teachers present").closest("a")).toHaveAttribute("href", "/attendance/teachers");
    expect(tile("Fees collected").closest("a")).toHaveAttribute("href", "/fees/students");
    expect(tile("Money spent").closest("a")).toHaveAttribute("href", "/accounts/day-book");
    cleanup();
    // The accountant's usual list has the money, and not the attendance.
    openDashboard(dashboard(), "accountant", trend(), withOffice(office({ inquiries: null })));
    await within(await tileWhenThere("Fees collected")).findByText("₹7,000.00");
    expect(tile("Fees collected").closest("a")).toHaveAttribute("href", "/fees/students");
    for (const name of ["Students present", "Teachers present"]) expect(tile(name).closest("a")).toBeNull();
  });
});

describe("one request each, and nothing made up", () => {
  it("asks for nothing the old page read (the student seats, the classes, the school's profile)", async () => {
    const calls = openDashboard(dashboard(), "school_admin", trend(), withOffice());
    await within(await tileWhenThere("Fees collected")).findByText("₹7,000.00");
    expect(asked(calls, "/dashboard/school")).toHaveLength(1);
    for (const path of ["/students/capacity", "/academics/structure", "/onboarding"]) expect(asked(calls, path)).toHaveLength(0);
  });

  it("has none of the cards that did not follow the days: no students by class, no six months of admissions, no school-right-now line", async () => {
    openDashboard(dashboard(), "school_admin", trend(), withOffice());
    await screen.findByRole("region", { name: "Where the money went" });
    for (const name of ["Students by class", "Admissions", "Attendance Status", "School right now", "Attendance Overview"]) expect(screen.queryByRole("region", { name })).not.toBeInTheDocument();
    for (const name of ["Students", "Teachers and Staff", "Absent", "Student Leave"]) expect(screen.queryByRole("group", { name })).not.toBeInTheDocument();
    expect(screen.queryByText(/coming soon/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/sample/i)).not.toBeInTheDocument();
  });

  it("shows no 0 while the numbers are still coming", async () => {
    openDashboard(() => new Promise(() => {}));
    expect(await screen.findByText("Loading the dashboard")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Students present" })).not.toBeInTheDocument();
  });

  it("says when it could not be read, and tries again on Retry", async () => {
    let tries = 0;
    openDashboard(() => {
      tries += 1;
      return tries === 1 ? Promise.resolve(new Response(JSON.stringify({ success: false, message: "Server error" }), { status: 500, headers: { "Content-Type": "application/json" } })) : Promise.resolve(dashboard());
    });
    expect(await screen.findByText("Could not load the dashboard")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await within(await tileWhenThere("Students present")).findByText("81%")).toBeInTheDocument();
    expect(tries).toBe(2);
  });

  it("keeps the last figures on screen while other days are being read", async () => {
    let tries = 0;
    openDashboard(() => {
      tries += 1;
      return tries === 1 ? dashboard() : new Promise(() => {});
    });
    await within(await tileWhenThere("Students present")).findByText("81%");
    fireEvent.click(screen.getByRole("button", { name: "This Week" }));
    expect(screen.queryByText("Loading the dashboard")).not.toBeInTheDocument();
    expect(within(tile("Students present")).getByText("81%")).toBeInTheDocument();
  });
});

describe("the school's working days of the days picked", () => {
  // The server counts them: the Monday to Friday days of the range (a school that runs Monday to Friday).
  const counted = (query: URLSearchParams) => {
    const base = dashboard();
    const [from, to] = [query.get("from")!, query.get("to")!];
    let n = 0;
    for (let ms = Date.parse(from); ms <= Date.parse(to); ms += 86400000) if ([1, 2, 3, 4, 5].includes(new Date(ms).getUTCDay())) n++;
    return { ...base, period: { ...base.period, from, to, workingDays: n } };
  };
  const pill = (text: string) => screen.findByText(text);

  it("shows a tag in the header: Working day for one day, the count for the week, the month and the whole year", async () => {
    openDashboard(counted);
    expect(await pill("Working day")).toBeInTheDocument();
    expect(screen.queryByText("1 working day")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "This Week" }));
    expect(await pill("5 working days")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "This Month" }));
    expect(await pill("21 working days")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "This Year" }));
    expect(await pill("261 working days")).toBeInTheDocument();
  });

  it("says there are none on a day without school", async () => {
    const base = dashboard();
    openDashboard({ ...base, period: { ...base.period, workingDays: 0 } });
    expect(await pill("No working day")).toBeInTheDocument();
  });
});

describe("Attendance (follows the days)", () => {
  it("one day: the share that came against the day before, and how the marks split, each with its number", async () => {
    openDashboard();
    const chart = await card("Attendance");
    expect((await within(chart).findAllByText("81%"))[0].className).toContain("text-metric-headline");
    expect(within(chart).getByText("vs yesterday")).toBeInTheDocument();
    for (const words of ["Present 90", "Late 4", "Absent 20", "Leave 2"]) expect(within(chart).getByText(words)).toBeInTheDocument();
  });

  it("more days: the share of all of them against as many days before, and a point for each day with marks", async () => {
    openDashboard();
    await within(await tileWhenThere("Students present")).findByText("81%");
    fireEvent.click(screen.getByRole("button", { name: "This Week" }));
    const chart = await card("Attendance");
    const table = await within(chart).findByRole("table", { name: "Attendance by day" });
    expect(within(table).getAllByRole("row")).toHaveLength(8);
    expect(within(table).getByRole("row", { name: /Mon.*82%/ })).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: /Wed.*No marks/ })).toBeInTheDocument();
    expect(within(chart).getByText("↑ +3%")).toBeInTheDocument();
    expect(within(chart).getByText("vs last week")).toBeInTheDocument();
  });

  it("says nothing was marked, with no empty chart", async () => {
    openDashboard(NEW_SCHOOL);
    const chart = await card("Attendance");
    expect(await within(chart).findByText("No attendance marked")).toBeInTheDocument();
    expect(within(chart).queryByRole("table")).not.toBeInTheDocument();
  });
});

describe("Classes with most absences", () => {
  it("has a bar for each class that had absences, the most first, with the number beside it", async () => {
    openDashboard();
    const list = await card("Classes with most absences");
    const table = await within(list).findByRole("table", { name: "Absences by class" });
    expect(within(table).getAllByRole("row").map((r) => r.textContent)).toEqual(expect.arrayContaining([expect.stringMatching(/Class 2.*12/), expect.stringMatching(/Class 1.*8/)]));
  });

  it("says no class had an absence in the days, not an empty chart", async () => {
    openDashboard(NEW_SCHOOL);
    expect(await within(await card("Classes with most absences")).findByText("No absences in this period")).toBeInTheDocument();
  });
});

describe("what needs attention (the one card about right now)", () => {
  it("counts the things waiting, and lists each in words with where to go", async () => {
    openDashboard();
    const list = await card("Needs your attention");
    expect(await within(list).findByText("3")).toBeInTheDocument();
    expect(within(list).getByRole("link", { name: /1 teacher is absent today/ })).toHaveAttribute("href", "/attendance/teachers");
    expect(within(list).getByRole("link", { name: /1 class has not taken today's attendance/ })).toHaveAttribute("href", "/attendance/students");
    expect(within(list).getByRole("link", { name: /2 student leave requests are waiting for an answer/ })).toHaveAttribute("href", "/leaves");
  });

  it("lists the most urgent first, as the server sent them", async () => {
    openDashboard();
    const list = await card("Needs your attention");
    await within(list).findByText(/absent today/);
    const rows = within(list).getAllByRole("listitem").map((li) => li.textContent ?? "");
    expect(rows[0]).toMatch(/absent today/);
    expect(rows[2]).toMatch(/student leave requests/);
  });

  it("names the money and the front desk waiting: late fees, cheques, follow-ups and salary, with their rupees", async () => {
    openDashboard(
      dashboard({
        attention: [
          { kind: "fees_late", count: 12, amount: 45000 },
          { kind: "staff_leave_pending", count: 3 },
          { kind: "followups_due", count: 2 },
          { kind: "cheques_pending", count: 1, amount: 1500 },
          { kind: "salary_pending", count: 3, amount: 60000 },
        ],
      })
    );
    const list = await card("Needs your attention");
    expect(await within(list).findByRole("link", { name: /12 students have late fees · ₹45,000/ })).toHaveAttribute("href", "/fees/students?show=late");
    expect(within(list).getByRole("link", { name: /3 teacher or staff leave requests are waiting for an answer/ })).toHaveAttribute("href", "/school/arrangements?view=leave");
    expect(within(list).getByRole("link", { name: /2 admission inquiries need a follow-up call/ })).toHaveAttribute("href", "/inquiries");
    expect(within(list).getByRole("link", { name: /1 cheque or demand draft is waiting to clear · ₹1,500/ })).toHaveAttribute("href", "/fees/students");
    expect(within(list).getByRole("link", { name: /3 salary slips are not paid yet · ₹60,000/ })).toHaveAttribute("href", "/accounts/payroll");
  });

  it("says all is clear when nothing is waiting", async () => {
    openDashboard(dashboard({ attention: [] }));
    expect(await within(await card("Needs your attention")).findByText("Nothing needs your attention right now")).toBeInTheDocument();
  });

  it("a school with no students and no teachers is asked to add them first", async () => {
    openDashboard(NEW_SCHOOL);
    const list = await card("Needs your attention");
    expect(await within(list).findByRole("link", { name: /Add your first student/ })).toHaveAttribute("href", "/school/students/new");
    expect(within(list).getByRole("link", { name: /Add your teachers/ })).toHaveAttribute("href", "/teachers");
    expect(within(list).queryByText("Nothing needs your attention right now")).not.toBeInTheDocument();
  });

  it("an accountant given Student leave sees what is waiting, and only that line leads anywhere", async () => {
    openDashboard(dashboard(), "accountant", trend(), {}, ["dashboard.view", "leaves.view"]);
    const list = await card("Needs your attention");
    expect(await within(list).findByRole("link", { name: /2 student leave requests/ })).toHaveAttribute("href", "/leaves");
    expect(within(list).queryByRole("link", { name: /absent today/ })).not.toBeInTheDocument();
    expect(within(list).getByText("1 teacher is absent today")).toBeInTheDocument();
  });
});

describe("where the money went", () => {
  it("names every head of the days, with the total out under it", async () => {
    openDashboard(dashboard(), "school_admin", trend(), withOffice());
    const spent = await card("Where the money went");
    for (const head of ["Salaries", "Electricity", "Fees given back", "Stationery and printing"]) expect(within(spent).getByText(head)).toBeInTheDocument();
    expect(within(spent).getByText("₹11,750")).toBeInTheDocument();
    expect(within(spent).getByText("10 Nov")).toBeInTheDocument();
  });

  it("says nothing was spent, with no empty list", async () => {
    openDashboard(dashboard(), "school_admin", trend(), withOffice(office({ money: { ...office().money!, spentOn: [] } })));
    expect(await within(await card("Where the money went")).findByText("Nothing spent")).toBeInTheDocument();
  });
});

describe("admission (inquiries to new students)", () => {
  it("steps from the families who asked, to the inquiries admitted, to every new student of the days, each against the days before", async () => {
    openDashboard(dashboard(), "school_admin", trend(), withOffice());
    const admission = await card("Admission");
    expect(await within(admission).findByRole("listitem", { name: "Inquiries: 4" })).toBeInTheDocument();
    expect(within(admission).getByRole("listitem", { name: "Admitted from inquiry: 1" })).toBeInTheDocument();
    const students = within(admission).getByRole("listitem", { name: "New students: 3" });
    expect(within(students).getByText(/1 yesterday/)).toBeInTheDocument();
    expect(within(students).getByRole("link")).toHaveAttribute("href", "/school/students");
    expect(within(admission).getByRole("listitem", { name: "Inquiries: 4" }).querySelector("a")).toHaveAttribute("href", "/inquiries");
  });

  it("a person who may not see the inquiries sees the new students only", async () => {
    openDashboard(dashboard(), "accountant", trend(), withOffice(office({ inquiries: null })));
    const admission = await card("Admission");
    expect(await within(admission).findByRole("listitem", { name: "New students: 3" })).toBeInTheDocument();
    expect(within(admission).queryByRole("listitem", { name: /Inquiries/ })).not.toBeInTheDocument();
  });
});

describe("coming up", () => {
  it("lists the next days with their dates and what each is", async () => {
    openDashboard();
    const list = await card("Coming up");
    expect(await within(list).findByText("Sports Day")).toBeInTheDocument();
    expect(within(list).getByText("12 Nov")).toBeInTheDocument();
    expect(within(list).getByText("20 to 27 Nov")).toBeInTheDocument();
    expect(within(list).getByText("Event")).toBeInTheDocument();
    expect(within(list).getByText("Holiday")).toBeInTheDocument();
    expect(within(list).getByText("Exam")).toBeInTheDocument();
    expect(within(list).getByRole("link", { name: /Open calendar/ })).toHaveAttribute("href", "/calendar");
  });

  it("says when there is nothing in the next days", async () => {
    openDashboard(NEW_SCHOOL);
    expect(await within(await card("Coming up")).findByText("Nothing is planned in the next 30 days")).toBeInTheDocument();
  });
});

describe("a staff member the school gave the dashboard and some pages", () => {
  it("opens from the figures the pages they were given, and no others", async () => {
    openDashboard(dashboard(), "receptionist", trend(), { "GET /attendance/staff/me": () => null }, ["dashboard.view", "students.view", "attendance.view"]);
    await within(await tileWhenThere("Students present")).findByText("81%");
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs).toContain("/school/students");
    expect(hrefs).toContain("/attendance/students");
    expect(hrefs).not.toContain("/attendance/teachers");
    expect(hrefs).not.toContain("/leaves");
    expect(hrefs).not.toContain("/fees/students");
  });
});
