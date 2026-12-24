import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { OVERVIEW, REGULAR, REGULAR_ROWS } from "../../../test/timetableFixtures";
import type { AcademicStructure, Schedule, SchoolDayInput, Slot, SpecialDay, SpecialDayInput } from "../../../types";
import { addDays } from "../../../utils/calendar";
import { todayInIndia } from "../../../utils/students";
import { setClock, clockOf } from "../../../test/clock";
import SchoolTimingsPage from "../SchoolTimings";

const STRUCTURE: AcademicStructure = {
  academicYear: { id: "y1", name: "2026-2027" },
  settings: { sectionDetailsRequired: false },
  departments: [],
  classes: [{ id: "c1", name: "Nursery", order: 1, departmentId: null, capacity: null, sections: [] }],
  totals: { departments: 0, classes: 1, sections: 0, seats: 0 },
};

/** A short Saturday: four periods of 40 minutes from 8:30 AM, no lunch. */
const SATURDAY_ROWS: Slot[] = [
  { kind: "period", label: "", start: "08:30", end: "09:10" },
  { kind: "period", label: "", start: "09:10", end: "09:50" },
  { kind: "period", label: "", start: "09:50", end: "10:30" },
  { kind: "period", label: "", start: "10:30", end: "11:10" },
];
const SATURDAY: Schedule = { id: "t2", name: "Saturday", days: [6], scope: "all", classIds: [], departmentId: null, slots: SATURDAY_ROWS, periods: 4 };
const LITTLE: Schedule = { id: "t3", name: "Little ones", days: [1, 2, 3, 4, 5], scope: "only", classIds: ["c1"], departmentId: null, slots: SATURDAY_ROWS, periods: 4 };

/** The server's answer to the week: one timing for every group of days with the same rows. */
function savedWeek(body: unknown): { items: Schedule[] } {
  const groups = new Map<string, Schedule>();
  for (const d of (body as SchoolDayInput).days) {
    const key = JSON.stringify(d.slots);
    const found = groups.get(key);
    if (found) found.days.push(d.day);
    else groups.set(key, { id: `s${groups.size}`, name: groups.size === 0 ? "Regular" : "Saturday", days: [d.day], scope: "all", classIds: [], departmentId: null, slots: d.slots, periods: d.slots.filter((s) => s.kind === "period").length });
  }
  return { items: [...groups.values()] };
}

function openPage(schedules: Schedule[] = [REGULAR], extra: Record<string, Handler> = {}, entry = "/school/timings") {
  const calls = fakeApi({
    "GET /timetable/overview": () => ({ ...OVERVIEW, counts: { ...OVERVIEW.counts, timings: schedules.length } }),
    "GET /timetable/schedules": () => ({ items: schedules }),
    "GET /academics/structure": () => STRUCTURE,
    "PUT /timetable/school-day": savedWeek,
    ...extra,
  });
  const router = createMemoryRouter(
    [
      { path: "/school/timings", element: <SchoolTimingsPage /> },
      { path: "/school/timetable", element: <p>The class timetables</p> },
    ],
    { initialEntries: [entry] }
  );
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
  vi.unstubAllGlobals();
});

const sent = (calls: Call[]) => calls.filter((c) => c.method === "PUT" && c.path === "/timetable/school-day").map((c) => c.body as SchoolDayInput);
/** A day's pill (2026-11-22, the reference pictures): pressed when the school runs that day; a click turns it into a holiday and back. */
const pill = (day: string) => within(screen.getByRole("group", { name: "School days" })).getByRole("button", { name: day });
/** The boxes of a day that has a timing of its own (under the pills), or null. */
const ownDay = (day: string) => screen.queryByRole("region", { name: `${day} timing` });
/** Gives a day that runs on the usual timing a timing of its own ("Another day", then the day; Saturday has its own link). */
async function makeOwn(user: ReturnType<typeof userEvent.setup>, day: string) {
  if (day === "Saturday") return user.click(screen.getByRole("button", { name: "Set different Saturday timing" }));
  await user.click(screen.getByRole("button", { name: /Another day|Set a different timing for a day/ }));
  await user.click(within(screen.getByRole("group", { name: "Day with a different timing" })).getByRole("button", { name: day }));
}
const box = (label: string) => screen.getByLabelText(label);
const saveButton = () => screen.getByRole("button", { name: "Save changes" });
const server = (status: number, message: string, code?: string, details?: object[]) => () =>
  new Response(JSON.stringify({ success: false, message, code, details }), { status, headers: { "Content-Type": "application/json" } });
const times = (slots: Slot[]) => slots.map((s) => `${s.kind} ${s.start}-${s.end}`);
/** A time of day moved by some minutes ("08:30", -10 is "08:20"). */
const shift = (clock: string, by: number) => {
  const [h, m] = clock.split(":").map(Number);
  const t = h * 60 + m + by;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};

describe("School timings: a school that has none yet", () => {
  it("opens with the usual numbers, Monday to Saturday as usual days and Sunday a holiday, and the day drawn period by period", async () => {
    openPage([]);
    // The title is drawn again when the loaded page replaces the loading one, so it is asked for after the numbers are there.
    expect(clockOf(await screen.findByLabelText("Usual day: school starts"))).toBe("8:30 AM");
    expect(screen.getByRole("heading", { name: "School timings", level: 1 })).toBeInTheDocument();
    expect(box("Usual day: minutes in a period")).toHaveValue(40);
    expect(box("Usual day: number of periods")).toHaveValue(8);
    expect(clockOf(box("Usual day: lunch from"))).toBe("10:30 AM");
    expect(pill("Monday")).toHaveAttribute("aria-pressed", "true");
    expect(pill("Saturday")).toHaveAttribute("aria-pressed", "true");
    expect(pill("Sunday")).toHaveAttribute("aria-pressed", "false");
    expect(ownDay("Saturday")).not.toBeInTheDocument();
    const preview = screen.getByRole("list", { name: "Usual day, period by period" });
    expect(within(preview).getAllByRole("listitem")).toHaveLength(9);
    expect(within(preview).getByText("Lunch")).toBeInTheDocument();
    // The day's figures (2026-11-22): the school's hours and the classes' hours, worked out from the numbers.
    expect(screen.getByText("School time").parentElement).toHaveTextContent("8:30 AM–2:20 PM5 hr 50 min");
    expect(screen.getByText("Class time").parentElement).toHaveTextContent("8:30 AM–2:20 PMFrom when school starts");
    expect(screen.getByText("6-day week · all days use the usual timing")).toBeInTheDocument();
  });

  it("sends the whole week in one request: the rows of each day with school, Sunday left out", async () => {
    const { calls, user } = openPage([]);
    await user.click(await screen.findByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(sent(calls)).toHaveLength(1));
    const body = sent(calls)[0];
    expect(body.days.map((d) => d.day)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(times(body.days[0].slots)).toEqual(times(REGULAR_ROWS));
    // The top says when it was saved ("Saved · 2:51 PM").
    expect(await screen.findByText(/^Saved · \d{1,2}:\d{2} (AM|PM)$/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Now make each class's timetable" })).toBeInTheDocument();
  });
});

describe("School timings: the days of the week", () => {
  it("reads the school's timings: the usual days, a different Saturday, and a holiday on the day nothing covers", async () => {
    openPage([REGULAR, SATURDAY]);
    await screen.findByLabelText("Usual day: school starts");
    expect(pill("Friday")).toHaveAttribute("aria-pressed", "true");
    expect(pill("Saturday")).toHaveAttribute("aria-pressed", "true");
    expect(ownDay("Saturday")).toBeInTheDocument();
    expect(ownDay("Friday")).not.toBeInTheDocument();
    expect(pill("Sunday")).toHaveAttribute("aria-pressed", "false");
    expect(box("Saturday: number of periods")).toHaveValue(4);
    expect(ownDay("Saturday")).toHaveTextContent("8:30 AM to 11:10 AM · 4 periods · no lunch");
    expect(screen.getByText("6-day week · Saturday has its own timing")).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });

  it("makes Saturday a short day of its own, starting from the usual day, and sends its own rows", async () => {
    const { calls, user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    expect(pill("Saturday")).toHaveAttribute("aria-pressed", "false");
    // The school opens on Saturday (usual timing), then Saturday gets its own.
    await user.click(pill("Saturday"));
    await makeOwn(user, "Saturday");
    expect(box("Saturday: number of periods")).toHaveValue(8);
    await user.clear(box("Saturday: number of periods"));
    await user.type(box("Saturday: number of periods"), "4");
    await user.click(box("Saturday: lunch break"));
    expect(screen.getByRole("list", { name: "Saturday, period by period" }).children).toHaveLength(4);
    await user.click(saveButton());
    await waitFor(() => expect(sent(calls)).toHaveLength(1));
    const body = sent(calls)[0];
    expect(body.days.map((d) => d.day)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(times(body.days[5].slots)).toEqual(times(SATURDAY_ROWS));
  });

  it("changes every usual day at once, and can throw the change away", async () => {
    const { user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    // 30-minute periods (four of them end as lunch starts: nothing runs into it).
    await user.clear(box("Usual day: minutes in a period"));
    await user.type(box("Usual day: minutes in a period"), "30");
    expect(saveButton()).toBeEnabled();
    // Every usual day ends at another time now (the week is one usual day), and the bar says what waits to be saved.
    expect(screen.getByText("School time").parentElement).not.toHaveTextContent("14:20");
    expect(screen.getByText("You have unsaved changes")).toBeInTheDocument();
    expect(screen.getByText(/^Period length was updated · applies to 1 class$/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Discard" }));
    expect(box("Usual day: minutes in a period")).toHaveValue(40);
    expect(saveButton()).toBeDisabled();
    expect(screen.queryByText("You have unsaved changes")).not.toBeInTheDocument();
  });

  it("the − and + beside the number of periods step it by one; beside the minutes of a period by five (2026-11-22)", async () => {
    const { user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    await user.click(screen.getByRole("button", { name: "Usual day: number of periods: more" }));
    expect(box("Usual day: number of periods")).toHaveValue(9);
    await user.click(screen.getByRole("button", { name: "Usual day: minutes in a period: less" }));
    expect(box("Usual day: minutes in a period")).toHaveValue(35);
    await user.click(screen.getByRole("button", { name: "Usual day: minutes in a period: more" }));
    await user.click(screen.getByRole("button", { name: "Usual day: minutes in a period: more" }));
    expect(box("Usual day: minutes in a period")).toHaveValue(45);
    // A number typed between two fives goes to the next five up (or down).
    await user.clear(box("Usual day: minutes in a period"));
    await user.type(box("Usual day: minutes in a period"), "42");
    await user.click(screen.getByRole("button", { name: "Usual day: minutes in a period: more" }));
    expect(box("Usual day: minutes in a period")).toHaveValue(45);
    await user.click(screen.getByRole("button", { name: "Usual day: minutes in a period: less" }));
    expect(box("Usual day: minutes in a period")).toHaveValue(40);
  });

  it("the assembly's − and + step by five too", async () => {
    const { user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    await user.click(box("Usual day: assembly"));
    await user.click(screen.getByRole("button", { name: "Usual day: assembly minutes: more" }));
    expect(box("Usual day: assembly minutes")).toHaveValue(20);
  });

  it("Preview week shows each day of the week: the days with school as their bar, the others as a holiday", async () => {
    const { user } = openPage([REGULAR, SATURDAY]);
    await screen.findByLabelText("Usual day: school starts");
    await user.click(screen.getByRole("button", { name: "Preview week" }));
    const week = within(await screen.findByRole("dialog", { name: "This week" }));
    expect(week.getByRole("list", { name: "Monday preview, period by period" })).toBeInTheDocument();
    expect(week.getByRole("list", { name: "Saturday preview, period by period" })).toBeInTheDocument();
    expect(week.getByText("8:30 AM to 11:10 AM · 4 periods · no lunch")).toBeInTheDocument();
    expect(week.queryByRole("list", { name: "Sunday preview, period by period" })).not.toBeInTheDocument();
    expect(week.getByText("Holiday")).toBeInTheDocument();
  });

  it("a day of its own goes back to the usual timing with Use the usual timing", async () => {
    const { user } = openPage([REGULAR, SATURDAY]);
    await screen.findByLabelText("Usual day: school starts");
    await user.click(within(ownDay("Saturday")!).getByRole("button", { name: "Use the usual timing" }));
    expect(ownDay("Saturday")).not.toBeInTheDocument();
    expect(pill("Saturday")).toHaveAttribute("aria-pressed", "true");
    expect(saveButton()).toBeEnabled();
  });

  it("any other day can have its own timing too (Another day)", async () => {
    const { user } = openPage([{ ...REGULAR, days: [1, 2, 3, 4, 5, 6] }]);
    await screen.findByLabelText("Usual day: school starts");
    await makeOwn(user, "Wednesday");
    expect(ownDay("Wednesday")).toBeInTheDocument();
    expect(box("Wednesday: number of periods")).toHaveValue(8);
  });
});

describe("School timings: what is said before and after sending", () => {
  it("will not send a day without periods, and says so", async () => {
    const { calls, user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    await user.clear(box("Usual day: number of periods"));
    await user.type(box("Usual day: number of periods"), "0");
    expect(await screen.findByRole("alert")).toHaveTextContent("Add at least one period");
    // 2026-12-23 (owner): Save stays on with an error; pressing it takes you to the error and sends nothing.
    expect(saveButton()).toBeEnabled();
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    await user.click(saveButton());
    await waitFor(() => expect(scrolled).toHaveBeenCalled());
    expect(sent(calls)).toHaveLength(0);
  });

  it("the number of periods cannot be typed past the most a day can have (10), as the + stops there", async () => {
    const { user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    await user.clear(box("Usual day: number of periods"));
    await user.type(box("Usual day: number of periods"), "12");
    expect(box("Usual day: number of periods")).toHaveValue(10);
    await user.clear(box("Usual day: number of periods"));
    await user.type(box("Usual day: number of periods"), "50");
    expect(box("Usual day: number of periods")).toHaveValue(10);
    expect(screen.getByRole("button", { name: "Usual day: number of periods: more" })).toBeDisabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("Save with an error on the Usual tab, pressed from another tab, opens that tab and goes to the error", async () => {
    const { calls, user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    await user.clear(box("Usual day: number of periods"));
    await user.type(box("Usual day: number of periods"), "0");
    fireEvent.click(screen.getByRole("tab", { name: "Class Timings" }));
    expect(screen.queryByLabelText("Usual day: school starts")).not.toBeInTheDocument();
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    await user.click(saveButton());
    expect(await screen.findByLabelText("Usual day: school starts")).toBeInTheDocument();
    await waitFor(() => expect(scrolled).toHaveBeenCalled());
    expect(sent(calls)).toHaveLength(0);
  });

  it("needs at least one day with school", async () => {
    const { user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    for (const d of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]) await user.click(pill(d));
    expect(await screen.findByRole("alert")).toHaveTextContent("Keep at least one day with school");
    expect(saveButton()).toBeEnabled();
  });

  it("shows the server's reason when a timetable has lessons in a period the change takes away", async () => {
    const message = "This change would leave 1 period with lessons in 1 class without a place in the day (for example Class 5 - A, Friday period 8). Take those lessons out of the timetable first.";
    const { user } = openPage([REGULAR], { "PUT /timetable/school-day": server(409, message, "SCHEDULE_IN_USE") });
    await screen.findByLabelText("Usual day: school starts");
    await user.clear(box("Usual day: number of periods"));
    await user.type(box("Usual day: number of periods"), "7");
    await user.click(saveButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });

  it("names the day of a box the server refused", async () => {
    const { user } = openPage([REGULAR], { "PUT /timetable/school-day": server(400, "Invalid request data", "VALIDATION_ERROR", [{ path: "days.4.slots.0.end", message: "A period lasts 10 to 60 minutes" }]) });
    await screen.findByLabelText("Usual day: school starts");
    await user.click(pill("Saturday"));
    await user.click(saveButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("Friday: A period lasts 10 to 60 minutes");
  });

  it("warns that rows changed by hand are made again from the numbers", async () => {
    const hand = { ...REGULAR, slots: REGULAR_ROWS.map((s, i) => (i === 0 ? { ...s, end: "09:05" } : s)) };
    openPage([hand]);
    expect(await screen.findByText(/Some times of Regular were changed by hand/)).toBeInTheDocument();
  });
});

describe("School timings: the school's week is saved on its own", () => {
  it("saves the week of the whole school: no department in the request", async () => {
    const { calls, user } = openPage([{ ...REGULAR, days: [1, 2, 3, 4, 5, 6] }]);
    const periods = await screen.findByLabelText("Usual day: number of periods");
    await user.clear(periods);
    await user.type(periods, "7");
    await user.click(saveButton());
    await waitFor(() => expect(sent(calls)).toHaveLength(1));
    expect(sent(calls)[0].departmentId).toBeUndefined();
    expect(sent(calls)[0].days.map((d) => d.slots.filter((r) => r.kind === "period").length)).toEqual([7, 7, 7, 7, 7, 7]);
  });

  it("a timing made for one class is not part of the school's week (Saturday stays a holiday)", async () => {
    openPage([REGULAR, LITTLE]);
    await screen.findByLabelText("Usual day: school starts");
    expect(pill("Saturday")).toHaveAttribute("aria-pressed", "false");
  });

  it("has no line of help under Days of the week", async () => {
    openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    expect(screen.getByRole("heading", { name: "Days of the week" })).toBeInTheDocument();
    expect(screen.queryByText(/Each day follows the usual day/)).not.toBeInTheDocument();
  });
});

describe("School timings: the usual day's numbers, in minutes, with the breaks at their times", () => {
  /** The REGULAR day with a short break from 9:50 AM to 10:05 AM (the rows the server would hold). */
  const WITH_BREAK_ROWS: Slot[] = [
    { kind: "period", label: "", start: "08:30", end: "09:10" },
    { kind: "period", label: "", start: "09:10", end: "09:50" },
    { kind: "break", label: "Short break", start: "09:50", end: "10:05" },
    { kind: "period", label: "", start: "10:05", end: "10:30" },
    { kind: "lunch", label: "Lunch", start: "10:30", end: "11:00" },
    { kind: "period", label: "", start: "11:00", end: "11:40" },
  ];

  it("says in words how long a period, the assembly and the breaks are: 60 minutes is 1 hr (and 60 is the most: 90 stays 60, 2026-12-24)", async () => {
    const { user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    // 40 minutes needs no words; the unit is in the box.
    expect(screen.queryByText(/^= /)).not.toBeInTheDocument();
    await user.clear(box("Usual day: minutes in a period"));
    await user.type(box("Usual day: minutes in a period"), "60");
    expect(screen.getByText("= 1 hr")).toBeInTheDocument();
    // The assembly is a row a switch turns on (before the first period, 15 minutes to start with).
    expect(screen.queryByLabelText("Usual day: assembly minutes")).not.toBeInTheDocument();
    expect(screen.getByText("No assembly")).toBeInTheDocument();
    await user.click(box("Usual day: assembly"));
    expect(box("Usual day: assembly minutes")).toHaveValue(15);
    await user.clear(box("Usual day: assembly minutes"));
    await user.type(box("Usual day: assembly minutes"), "90");
    // 90 minutes is more than an assembly may last: the box keeps 60.
    expect(box("Usual day: assembly minutes")).toHaveValue(60);
    expect(screen.getAllByText("= 1 hr")).toHaveLength(2);
    // The lunch says how long it is, from its two times (and the figures on top say it too), and after which period it falls.
    expect(screen.getAllByText("30 min").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/^After Period \d$/)).toBeInTheDocument();
  });

  it("has a lunch and one short break, each with a from time and a to time; the short break is off until it is asked for", async () => {
    const { user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    expect(box("Usual day: lunch break")).toBeChecked();
    expect(box("Usual day: short break")).not.toBeChecked();
    expect(screen.queryByLabelText("Usual day: short break from")).not.toBeInTheDocument();
    // No "after period" boxes and no button to add more breaks.
    expect(screen.queryByRole("button", { name: "Add a short break" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/short break 1 after period/)).not.toBeInTheDocument();
    await user.click(box("Usual day: short break"));
    // Ten minutes at the end of a period where it cuts no later period short and does not meet the lunch: after Period 4 (2026-11-22).
    expect(clockOf(box("Usual day: short break from"))).toBe("11:40 AM");
    expect(clockOf(box("Usual day: short break to"))).toBe("11:50 AM");
    expect(screen.getAllByText("10 min").length).toBeGreaterThan(0);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("draws the short break in the day and sends it as a row at its time", async () => {
    const { calls, user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    await user.click(box("Usual day: short break"));
    // After lunch, at the end of Period 5: nothing is cut short.
    await setClock(box("Usual day: short break from"), "12:20");
    await setClock(box("Usual day: short break to"), "12:35");
    const preview = screen.getByRole("list", { name: "Usual day, period by period" });
    expect(within(preview).getByText("Short break")).toBeInTheDocument();
    expect(within(preview).getByText("12:20 PM–12:35 PM")).toBeInTheDocument();
    await user.click(saveButton());
    await waitFor(() => expect(sent(calls)).toHaveLength(1));
    const rows = sent(calls)[0].days[0].slots;
    expect(rows.find((r) => r.kind === "break")).toMatchObject({ label: "Short break", start: "12:20", end: "12:35" });
    expect(rows.filter((r) => r.kind === "break")).toHaveLength(1);
  });

  it("reads a saved short break back into its boxes", async () => {
    openPage([{ ...REGULAR, slots: WITH_BREAK_ROWS, periods: 4 }]);
    expect(clockOf(await screen.findByLabelText("Usual day: short break from"))).toBe("9:50 AM");
    expect(clockOf(box("Usual day: short break to"))).toBe("10:05 AM");
    expect(box("Usual day: short break")).toBeChecked();
    expect(saveButton()).toBeDisabled();
  });

  it("says when the short break and the lunch share time, or a break ends before it starts, and sends nothing", async () => {
    const { calls, user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    await user.click(box("Usual day: short break"));
    await setClock(box("Usual day: short break from"), "10:20");
    await setClock(box("Usual day: short break to"), "10:40");
    expect(await screen.findByRole("alert")).toHaveTextContent("The short break and the lunch overlap");
    expect(saveButton()).toBeEnabled();
    await setClock(box("Usual day: short break to"), "10:10");
    expect(await screen.findByRole("alert")).toHaveTextContent("The short break must end after it starts");
    expect(sent(calls)).toHaveLength(0);
  });

  it("turning the short break off takes it out of the day again", async () => {
    const { user } = openPage([{ ...REGULAR, slots: WITH_BREAK_ROWS, periods: 4 }]);
    await screen.findByLabelText("Usual day: short break from");
    await user.click(box("Usual day: short break"));
    expect(screen.queryByLabelText("Usual day: short break from")).not.toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Usual day, period by period" })).queryByText("Short break")).not.toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
  });

  it("a day of its own has the same boxes (Saturday with a short break)", async () => {
    const { calls, user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    await user.click(pill("Saturday"));
    await makeOwn(user, "Saturday");
    await user.click(box("Saturday: short break"));
    expect(box("Saturday: short break from")).toBeInTheDocument();
    await user.click(saveButton());
    await waitFor(() => expect(sent(calls)).toHaveLength(1));
    expect(sent(calls)[0].days[5].slots.some((r) => r.kind === "break")).toBe(true);
    expect(sent(calls)[0].days[0].slots.some((r) => r.kind === "break")).toBe(false);
  });
});

/**
 * A time is set in three picks (2026-12-24, owner: "hour select, minute select, AM PM, jaldi set ho"): an Hour dropdown, a Minute dropdown and an AM /
 * PM switch, in one row. No typing, no popup grid, no 24-hour clock.
 */
describe("School timings: picking a time", () => {
  it("a time box is an hour, a minute and AM / PM; each is one pick and keeps the others", async () => {
    const { user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    const lunchTo = () => box("Usual day: lunch to");
    expect(clockOf(lunchTo())).toBe("11:00 AM");
    expect(within(lunchTo()).getByRole("button", { name: "Usual day: lunch to AM" })).toHaveAttribute("aria-pressed", "true");
    // The hour: 01 to 12, the minute: every minute 00 to 59.
    await user.click(within(lunchTo()).getByRole("button", { name: /hour/ }));
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"]);
    await user.click(screen.getByRole("option", { name: "12" }));
    expect(clockOf(lunchTo())).toBe("12:00 AM");
    await user.click(within(lunchTo()).getByRole("button", { name: /minute/ }));
    expect(await screen.findAllByRole("option")).toHaveLength(60);
    await user.click(screen.getByRole("option", { name: "15" }));
    expect(clockOf(lunchTo())).toBe("12:15 AM");
    await user.click(within(lunchTo()).getByRole("button", { name: "Usual day: lunch to PM" }));
    expect(clockOf(lunchTo())).toBe("12:15 PM");
    expect(saveButton()).toBeEnabled();
  });

  it("an early-morning time is one hour pick away, no hidden hours", async () => {
    const { user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    await user.click(within(box("Usual day: school starts")).getByRole("button", { name: /hour/ }));
    await user.click(await screen.findByRole("option", { name: "05" }));
    expect(clockOf(box("Usual day: school starts"))).toBe("5:30 AM");
  });

  it("the lunch's figure on top says from when to when, and how long", async () => {
    openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    // (The bar's lunch block says the same times to a screen reader.)
    expect(screen.getByText("10:30 AM–11:00 AM", { selector: "p" }).parentElement).toHaveTextContent("Lunch10:30 AM–11:00 AM30 min");
  });
});

/**
 * School and classes start apart (2026-11-22, user: "school 8 baje start, 8:20 se class; school aane ka time jaldi rakho jisse sab aa jayein, fir
 * assembly, fir class"): the time between is an "Arrival" row, the assembly comes after it, and the figures on top say both hours.
 */
describe("School timings: school time and class time", () => {
  it("Classes start later than school: the time between is sent as an Arrival row, the lunch moves with the periods, and both hours are said on top", async () => {
    const { calls, user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    expect(clockOf(box("Usual day: classes start"))).toBe("8:30 AM");
    await setClock(box("Usual day: classes start"), "08:50");
    expect(clockOf(box("Usual day: school starts"))).toBe("8:30 AM");
    // The lunch stays after Period 3 (it moves the same 20 min), so no period is cut.
    expect(clockOf(box("Usual day: lunch from"))).toBe("10:50 AM");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("School time").parentElement).toHaveTextContent("8:30 AM–2:40 PM");
    expect(screen.getByText("Class time").parentElement).toHaveTextContent("8:50 AM–2:40 PMArrival 8:30 AM–8:50 AM");
    // The time to come in is not a box of the day at a glance (2026-11-22, user: "arrival wala section hatao"): the figures say it.
    expect(within(screen.getByRole("list", { name: "Usual day, period by period" })).queryByText("Arrival")).not.toBeInTheDocument();
    expect(screen.getByText(/^Classes start and Lunch time were updated · /)).toBeInTheDocument();
    await user.click(saveButton());
    await waitFor(() => expect(sent(calls)).toHaveLength(1));
    const rows = sent(calls)[0].days[0].slots;
    expect(rows[0]).toMatchObject({ kind: "break", label: "Arrival", start: "08:30", end: "08:50" });
    expect(rows[1]).toMatchObject({ kind: "period", start: "08:50", end: "09:30" });
  });

  it("an assembly comes out of the time to come in, so classes keep their start; its times are said", async () => {
    const { user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    await setClock(box("Usual day: classes start"), "08:50");
    await user.click(box("Usual day: assembly"));
    expect(clockOf(box("Usual day: classes start"))).toBe("8:50 AM");
    expect(screen.getByText("8:35 AM–8:50 AM", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Class time").parentElement).toHaveTextContent("8:50 AM–2:40 PMArrival 8:30 AM–8:35 AM · Assembly 8:35 AM–8:50 AM");
  });

  it("a saved Arrival row is read back: the school's start and the classes' start each in its box", async () => {
    const rows: Slot[] = [{ kind: "break", label: "Arrival", start: "08:00", end: "08:20" }, ...REGULAR_ROWS.map((s) => ({ ...s, start: shift(s.start, -10), end: shift(s.end, -10) }))];
    openPage([{ ...REGULAR, slots: rows }]);
    expect(clockOf(await screen.findByLabelText("Usual day: school starts"))).toBe("8:00 AM");
    expect(clockOf(box("Usual day: classes start"))).toBe("8:20 AM");
    expect(screen.getByText("School time").parentElement).toHaveTextContent("8:00 AM–2:10 PM");
  });

  it("classes typed before school starts: said, and Save waits", async () => {
    const { calls, user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    await setClock(box("Usual day: classes start"), "08:10");
    expect(await screen.findByRole("alert")).toHaveTextContent("Classes can start at 8:30 AM at the earliest, when school starts");
    expect(saveButton()).toBeEnabled();
    await user.click(saveButton());
    expect(sent(calls)).toHaveLength(0);
  });

  it("2026-12-23 (owner, real world): a period cannot be typed past an hour, a lunch longer than 40 minutes is said and not sent", async () => {
    const { calls, user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    await user.clear(box("Usual day: minutes in a period"));
    await user.type(box("Usual day: minutes in a period"), "90");
    expect(box("Usual day: minutes in a period")).toHaveValue(60);
    expect(screen.getByRole("button", { name: "Usual day: minutes in a period: more" })).toBeDisabled();
    // Two periods of an hour end as the lunch starts (10:30), so nothing is cut. The lunch is 10:30 to 11:00 now; to 11:15 is 45 minutes.
    await setClock(box("Usual day: lunch to"), "11:15");
    expect(await screen.findByRole("alert")).toHaveTextContent("The lunch lasts up to 40 minutes");
    expect(screen.getByText(/45 min · max 40 min/)).toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
    Element.prototype.scrollIntoView = vi.fn();
    await user.click(saveButton());
    expect(sent(calls)).toHaveLength(0);
    // 40 minutes is fine.
    await setClock(box("Usual day: lunch to"), "11:10");
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });
});

/**
 * Fully custom timing (2026-12-19, owner; it used to be refused): a lunch (or short break) that starts inside a period cuts it short. It is said,
 * Save stays open, and one click moves the lunch to where the period would end (it keeps its length); "Change lunch time" puts the cursor in the
 * lunch box.
 */
describe("School timings: a period cut short by the lunch is said, not refused", () => {
  it("an assembly that pushes Period 3 into the lunch: a warning says so, and it can still be saved", async () => {
    const { calls, user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    await user.click(box("Usual day: assembly"));
    const warning = await screen.findByRole("alert");
    expect(warning).toHaveTextContent("Period 3 is 25 min because lunch starts at 10:30 AM.");
    await user.click(saveButton());
    await waitFor(() => expect(sent(calls)).toHaveLength(1));
    expect(sent(calls)[0].days[0].slots.filter((s) => s.kind === "period")[2]).toMatchObject({ start: "10:05", end: "10:30" });
  });

  it("Move lunch to 10:45 AM moves it to the end of that period, keeping its 30 min; the warning goes and the periods are all 40 min", async () => {
    const { calls, user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    await user.click(box("Usual day: assembly"));
    await user.click(await screen.findByRole("button", { name: "Move lunch to 10:45 AM" }));
    expect(clockOf(box("Usual day: lunch from"))).toBe("10:45 AM");
    expect(clockOf(box("Usual day: lunch to"))).toBe("11:15 AM");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.click(saveButton());
    await waitFor(() => expect(sent(calls)).toHaveLength(1));
    const periods = sent(calls)[0].days[0].slots.filter((s) => s.kind === "period");
    expect(new Set(periods.map((p) => (Number(p.end.slice(0, 2)) * 60 + Number(p.end.slice(3))) - (Number(p.start.slice(0, 2)) * 60 + Number(p.start.slice(3)))))).toEqual(new Set([40]));
  });

  it("Move lunch to 10:05 AM moves it earlier, to where that period would start (it keeps its 30 min)", async () => {
    const { user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    await user.click(box("Usual day: assembly"));
    await user.click(await screen.findByRole("button", { name: "Move lunch to 10:05 AM" }));
    expect(clockOf(box("Usual day: lunch from"))).toBe("10:05 AM");
    expect(clockOf(box("Usual day: lunch to"))).toBe("10:35 AM");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("a break inside the first period goes only later (not before the first period)", async () => {
    const { user } = openPage([{ ...REGULAR, slots: REGULAR.slots }]);
    await screen.findByLabelText("Usual day: school starts");
    await user.click(box("Usual day: short break"));
    await setClock(box("Usual day: short break from"), "08:50");
    await setClock(box("Usual day: short break to"), "09:00");
    expect(await screen.findByRole("button", { name: "Move the short break to 9:10 AM" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Move the short break to 8:30 AM" })).not.toBeInTheDocument();
  });

  it("Change lunch time takes the cursor to the lunch box (its hour)", async () => {
    const { user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    await user.click(box("Usual day: assembly"));
    await user.click(await screen.findByRole("button", { name: "Change lunch time" }));
    expect(within(box("Usual day: lunch from")).getByRole("button", { name: /hour/ })).toHaveFocus();
  });

  it("a longer period that runs into the lunch says so too; a short break inside a period the same way", async () => {
    const { user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    await user.clear(box("Usual day: minutes in a period"));
    await user.type(box("Usual day: minutes in a period"), "45");
    expect(await screen.findByRole("alert")).toHaveTextContent("Period 3 is 30 min because lunch starts at 10:30 AM.");
    await user.click(screen.getByRole("button", { name: "Move lunch to 10:45 AM" }));
    await user.click(box("Usual day: short break"));
    await setClock(box("Usual day: short break from"), "09:00");
    await setClock(box("Usual day: short break to"), "09:10");
    expect(await screen.findByRole("alert")).toHaveTextContent("Period 1 is 30 min because the short break starts at 9:00 AM.");
    await user.click(screen.getByRole("button", { name: "Move the short break to 9:15 AM" }));
    expect(clockOf(box("Usual day: short break from"))).toBe("9:15 AM");
    expect(clockOf(box("Usual day: short break to"))).toBe("9:25 AM");
  });
});

describe("School timings: each period can have its own time", () => {
  it("first period 35 minutes: the lunch stays after Period 3, the day is saved that way, and one button puts it back", async () => {
    const { calls, user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    await user.clear(box("Usual day: minutes in period 1"));
    await user.type(box("Usual day: minutes in period 1"), "35");
    expect(clockOf(box("Usual day: lunch from"))).toBe("10:25 AM");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("35–40 min each")).toBeInTheDocument();
    await user.click(saveButton());
    await waitFor(() => expect(sent(calls)).toHaveLength(1));
    const slots = sent(calls)[0].days[0].slots;
    expect(slots.filter((s) => s.kind === "period").slice(0, 2)).toMatchObject([{ start: "08:30", end: "09:05" }, { start: "09:05", end: "09:45" }]);
    expect(slots.find((s) => s.kind === "lunch")).toMatchObject({ start: "10:25", end: "10:55" });
  });

  it("All 40 min takes the periods' own times away and moves the lunch back", async () => {
    const { user } = openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    await user.click(screen.getByRole("button", { name: "Usual day: minutes in period 2: less" }));
    expect(box("Usual day: minutes in period 2")).toHaveValue(35);
    await user.click(screen.getByRole("button", { name: "All 40 min" }));
    expect(box("Usual day: minutes in period 2")).toHaveValue(40);
    expect(clockOf(box("Usual day: lunch from"))).toBe("10:30 AM");
    expect(screen.queryByRole("button", { name: "All 40 min" })).not.toBeInTheDocument();
  });
});

describe("School timings: changes that are not saved are asked about before leaving them", () => {
  const open = (schedules: Schedule[] = [{ ...REGULAR, days: [1, 2, 3, 4, 5, 6] }], extra: Record<string, Handler> = {}) => openPage(schedules, extra);
  const asked = (title: string) => screen.findByRole("dialog", { name: title });
  /** Goes to the Class timetables page (what the menu entry does). */
  const leave = (router: ReturnType<typeof openPage>["router"]) => act(async () => void router.navigate("/school/timetable"));

  it("asks nothing when the change was thrown away", async () => {
    const { router, user } = open();
    const periods = await screen.findByLabelText("Usual day: number of periods");
    await user.clear(periods);
    await user.type(periods, "6");
    await user.click(screen.getByRole("button", { name: "Discard" }));
    await leave(router);
    await waitFor(() => expect(router.state.location.pathname).toBe("/school/timetable"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("asks before another page is opened, saves when told to, and then opens it", async () => {
    const { calls, router, user } = open();
    const periods = await screen.findByLabelText("Usual day: number of periods");
    await user.clear(periods);
    await user.type(periods, "7");
    await leave(router);
    const dialog = await asked("Save the changes to the school's timing?");
    expect(router.state.location.pathname).toBe("/school/timings");
    await user.click(within(dialog).getByRole("button", { name: "Save and continue" }));
    await waitFor(() => expect(sent(calls)).toHaveLength(1));
    await waitFor(() => expect(router.state.location.pathname).toBe("/school/timetable"));
  });

  it("Don't save opens the other page without sending anything, and Cancel stays on this one", async () => {
    const { calls, router, user } = open();
    const periods = await screen.findByLabelText("Usual day: number of periods");
    await user.clear(periods);
    await user.type(periods, "7");
    await leave(router);
    await user.click(within(await asked("Save the changes to the school's timing?")).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(router.state.location.pathname).toBe("/school/timings");
    await leave(router);
    await user.click(within(await asked("Save the changes to the school's timing?")).getByRole("button", { name: "Don't save" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/school/timetable"));
    expect(sent(calls)).toHaveLength(0);
  });

  it("opening the other page asks nothing when nothing was changed", async () => {
    const { router } = open();
    await screen.findByLabelText("Usual day: school starts");
    await leave(router);
    await waitFor(() => expect(router.state.location.pathname).toBe("/school/timetable"));
  });

  it("says why when the server refuses the save, and stays where it was", async () => {
    const message = "This change would leave 1 period with lessons in 1 class without a place in the day (for example Class 5 - A, Friday period 8). Take those lessons out of the timetable first.";
    const { router, user } = open(undefined, { "PUT /timetable/school-day": server(409, message, "SCHEDULE_IN_USE") });
    const periods = await screen.findByLabelText("Usual day: number of periods");
    await user.clear(periods);
    await user.type(periods, "7");
    await leave(router);
    const dialog = await asked("Save the changes to the school's timing?");
    await user.click(within(dialog).getByRole("button", { name: "Save and continue" }));
    expect(await within(dialog).findByText(message)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/school/timings");
    expect(screen.getByRole("dialog", { name: "Save the changes to the school's timing?" })).toBeInTheDocument();
  });

  it("cannot save what is not right yet: it says what to fix, and Save and continue waits", async () => {
    const { calls, router, user } = open();
    const periods = await screen.findByLabelText("Usual day: number of periods");
    await user.clear(periods);
    await user.type(periods, "0");
    await leave(router);
    const dialog = await asked("Save the changes to the school's timing?");
    expect(within(dialog).getByText("Add at least one period")).toBeInTheDocument();
    // Not switched off (2026-12-24): pressing it shakes the reason and sends nothing.
    expect(within(dialog).getByRole("button", { name: "Save and continue" })).toBeEnabled();
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    await user.click(within(dialog).getByRole("button", { name: "Save and continue" }));
    await waitFor(() => expect(scrolled).toHaveBeenCalled());
    expect(screen.getByRole("dialog", { name: "Save the changes to the school's timing?" })).toBeInTheDocument();
    expect(sent(calls)).toHaveLength(0);
  });
});

/**
 * Special days (2026-11-22, user: "alag button do, jisse kisi date ka time change kar du aur bata saku, jaise PTM hai to kis kis class ka hai"): the
 * first day and, for days in a row, the last (2026-11-23: "3 se 6 tak"), what the day is (a list, and Other to type a name), for the whole school or
 * some classes, and that day's timing or no classes.
 */
describe("School timings: special days", () => {
  const today = todayInIndia();
  const tomorrow = addDays(today, 1);
  const PTM: SpecialDay = { id: "sp1", date: tomorrow, endDate: tomorrow, title: "PTM", classIds: ["c1"], classNames: ["Nursery"], slots: REGULAR_ROWS.slice(0, 3) };
  const posted = (calls: Call[]) => calls.filter((c) => c.method === "POST" && c.path === "/timetable/special-days").map((c) => c.body as SpecialDayInput);
  const openWith = (days: SpecialDay[] = []) =>
    openPage([REGULAR], {
      "GET /timetable/special-days": () => ({ items: days }),
      "POST /timetable/special-days": (body) => ({ id: "sp9", classNames: [], ...(body as SpecialDayInput) }),
      "PATCH /timetable/special-days/sp2": (body) => ({ id: "sp2", classNames: ["Nursery"], ...(body as SpecialDayInput) }),
      "DELETE /timetable/special-days/sp1": () => null,
    });
  /** Picks what the day is from the list. */
  async function chooseKind(user: ReturnType<typeof userEvent.setup>, dialog: ReturnType<typeof within>, option: string) {
    await user.click(dialog.getByRole("button", { name: /What is the day/ }));
    await user.click(await screen.findByRole("option", { name: option }));
  }

  it("Special day opens a window: the whole school with no classes that day, one day, is sent with no rows", async () => {
    const { calls, user } = openWith();
    await screen.findByLabelText("Usual day: school starts");
    fireEvent.click(screen.getByRole("tab", { name: "Special Day Timings" }));
    await user.click(await screen.findByRole("button", { name: "Add special day" }));
    const dialog = within(await screen.findByRole("dialog"));
    // Nothing is sent before the day and what it is, but Save is not switched off (2026-12-24): it says what is missing.
    expect(dialog.getByRole("button", { name: "Save" })).toBeEnabled();
    await user.click(dialog.getByRole("button", { name: "Save" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Choose the date");
    expect(posted(calls)).toHaveLength(0);
    await user.click(dialog.getByRole("button", { name: "Tomorrow" }));
    await chooseKind(user, dialog, "Annual day");
    await user.click(dialog.getByLabelText("Classes this day"));
    expect(dialog.getByText("No classes this day")).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(posted(calls)).toHaveLength(1));
    expect(posted(calls)[0]).toEqual({ date: tomorrow, endDate: tomorrow, title: "Annual day", classIds: [], slots: [], activity: null, note: null });
  });

  it("its window is like a department's (2026-12-19, owner): wide, three small cards, no Periods card", async () => {
    const { user } = openPage([REGULAR], { "GET /timetable/special-days": () => ({ items: [] }) });
    await screen.findByLabelText("Usual day: school starts");
    fireEvent.click(screen.getByRole("tab", { name: "Special Day Timings" }));
    await user.click(await screen.findByRole("button", { name: "Add special day" }));
    const window = await screen.findByRole("dialog");
    for (const name of ["School time", "Class time", "Lunch"]) expect(within(window).getAllByText(name).length).toBeGreaterThan(0);
    expect(within(window).queryByText("Periods")).not.toBeInTheDocument();
    expect(window.className).toContain("52rem");
  });

  it("the list of days has the usual ones; Other opens a box to type another name", async () => {
    const { calls, user } = openWith();
    await screen.findByLabelText("Usual day: school starts");
    fireEvent.click(screen.getByRole("tab", { name: "Special Day Timings" }));
    await user.click(await screen.findByRole("button", { name: "Add special day" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.click(dialog.getByRole("button", { name: "Tomorrow" }));
    await user.click(dialog.getByRole("button", { name: /What is the day/ }));
    for (const name of ["PTM", "Half day", "Annual day", "Sports day", "Exam day"]) expect(await screen.findByRole("option", { name })).toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: "Other (type a name)" }));
    expect(dialog.getByRole("button", { name: "Save" })).toBeEnabled();
    await user.click(dialog.getByRole("button", { name: "Save" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Enter the name of the day");
    expect(posted(calls)).toHaveLength(0);
    await user.type(dialog.getByLabelText(/^Name of the day/), "Science fair");
    await user.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(posted(calls)).toHaveLength(1));
    expect(posted(calls)[0].title).toBe("Science fair");
  });

  it("for some classes, with that day's timing (the usual day to start with, its figures on top)", async () => {
    const { calls, user } = openWith();
    await screen.findByLabelText("Usual day: school starts");
    fireEvent.click(screen.getByRole("tab", { name: "Special Day Timings" }));
    await user.click(await screen.findByRole("button", { name: "Add special day" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.click(dialog.getByRole("button", { name: "Tomorrow" }));
    await chooseKind(user, dialog, "PTM");
    await user.click(dialog.getByRole("radio", { name: "Some classes" }));
    expect(dialog.getByRole("button", { name: "Save" })).toBeEnabled();
    await user.click(dialog.getByRole("button", { name: "Save" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Choose the classes");
    expect(posted(calls)).toHaveLength(0);
    await user.click(dialog.getByRole("button", { name: /Choose the classes/ }));
    await user.click(await screen.findByRole("option", { name: "Nursery" }));
    await user.keyboard("{Escape}");
    expect(dialog.getByText("School time").parentElement).toHaveTextContent("8:30 AM–2:20 PM");
    // A half day: three periods.
    fireEvent.change(dialog.getByLabelText("Special day: number of periods"), { target: { value: "3" } });
    await user.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(posted(calls)).toHaveLength(1));
    const sent = posted(calls)[0];
    expect(sent).toMatchObject({ date: tomorrow, endDate: tomorrow, title: "PTM", classIds: ["c1"] });
    expect(sent.slots.filter((s) => s.kind === "period").map((s) => s.start)).toEqual(["08:30", "09:10", "09:50"]);
  });

  it("lists the special days to come (days in a row from the first to the last), for whom and their hours; Take off asks first", async () => {
    const WEEK: SpecialDay = { ...PTM, id: "sp2", title: "Sports week", date: tomorrow, endDate: addDays(tomorrow, 3), classIds: [], classNames: [], slots: [] };
    const { calls, user } = openWith([PTM, WEEK, { ...PTM, id: "old", date: addDays(today, -3), endDate: addDays(today, -3), title: "Sports day" }]);
    fireEvent.click(await screen.findByRole("tab", { name: "Special Day Timings" }));
    const card = within(await screen.findByRole("region", { name: "Special days" }));
    expect(await card.findByRole("listitem", { name: /^PTM · / })).toHaveTextContent("Nursery · 8:30 AM to 10:30 AM");
    const week = card.getByRole("listitem", { name: /^Sports week · / });
    expect(week).toHaveTextContent(" to ");
    expect(week).toHaveTextContent("Whole school · No classes");
    // Days that are over are not listed.
    expect(card.queryByText(/Sports day/)).not.toBeInTheDocument();
    await user.click(card.getByRole("button", { name: "Take off PTM" }));
    const ask = within(await screen.findByRole("dialog"));
    await user.click(ask.getByRole("button", { name: "Take off" }));
    await waitFor(() => expect(calls.some((c) => c.method === "DELETE" && c.path === "/timetable/special-days/sp1")).toBe(true));
  });

  it("Change opens the window with the days as they are, and Save sends the first and the last day", async () => {
    const WEEK: SpecialDay = { ...PTM, id: "sp2", title: "Sports week", date: tomorrow, endDate: addDays(tomorrow, 3) };
    const { calls, user } = openWith([WEEK]);
    fireEvent.click(await screen.findByRole("tab", { name: "Special Day Timings" }));
    const card = within(await screen.findByRole("region", { name: "Special days" }));
    await user.click(await card.findByRole("button", { name: "Change Sports week" }));
    const dialog = within(await screen.findByRole("dialog"));
    // Not one of the list: Other, with its name.
    expect(dialog.getByLabelText(/^Name of the day/)).toHaveValue("Sports week");
    expect(dialog.getByRole("radio", { name: "Some classes" })).toBeChecked();
    expect(dialog.getByLabelText("Special day: number of periods")).toHaveValue(3);
    await user.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PATCH")).toBe(true));
    expect(calls.find((c) => c.method === "PATCH")?.body).toMatchObject({ date: tomorrow, endDate: addDays(tomorrow, 3), title: "Sports week" });
  });
});

/**
 * Assembly, Lunch and Short break in one line (2026-11-23, user: "assembly lunch aur short break ko ek hi line mein rakho"): the three rows are one group
 * that is a grid of three columns when its box is wide (a container query), and one under the other when it is narrow. Each row keeps its switch and boxes.
 */
describe("School timings: assembly, lunch and short break side by side", () => {
  it("the three rows are one group laid out in three columns in a wide box, and each row is across (switch and name on top, boxes under)", async () => {
    openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    const group = screen.getByRole("group", { name: "Usual day: assembly, lunch and short break" });
    expect(group).toHaveClass("grid", "@4xl:grid-cols-3");
    for (const name of ["Usual day: assembly", "Usual day: lunch break", "Usual day: short break"]) {
      const row = box(name).closest("div.rounded-xl");
      expect(row).not.toBeNull();
      expect(group).toContainElement(row as HTMLElement);
      expect(row).toHaveClass("@4xl:flex-col");
    }
    // Same order as before: assembly, lunch, short break.
    const switches = within(group).getAllByRole("checkbox").map((c) => c.getAttribute("aria-label"));
    expect(switches).toEqual(["Usual day: assembly", "Usual day: lunch break", "Usual day: short break"]);
  });

  // 2026-11-23, user: "20 min right end par dikhao, nahi to section ki height badhti hai".
  it("the length of the lunch and of the short break sits at the row's top right in a wide box (not after the boxes, where it made the row taller)", async () => {
    openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    fireEvent.click(box("Usual day: short break"));
    const group = screen.getByRole("group", { name: "Usual day: assembly, lunch and short break" });
    const lunch = within(group).getByText("30 min");
    expect(lunch).toHaveClass("@4xl:absolute", "@4xl:right-4");
    // The row it is in is the one the badge is placed against.
    expect(lunch.closest("div.rounded-xl")).toHaveClass("relative");
    const rest = within(group).getByText("10 min");
    expect(rest).toHaveClass("@4xl:absolute", "@4xl:right-4");
    expect(rest.closest("div.rounded-xl")).not.toBe(lunch.closest("div.rounded-xl"));
  });

  it("each row still works from inside the group: the assembly switch and the lunch boxes", async () => {
    openPage([REGULAR]);
    await screen.findByLabelText("Usual day: school starts");
    expect(clockOf(box("Usual day: lunch from"))).toBe("10:30 AM");
    expect(screen.getByText("No assembly")).toBeInTheDocument();
    fireEvent.click(box("Usual day: assembly"));
    expect(box("Usual day: assembly minutes")).toHaveValue(15);
  });
});

/** 2026-12-19, owner: "niche time table de do jisme click karke change kar du": the clashes are listed under the page, each fixed there. */
describe("School timings: a change that would put a teacher in two places lists every clash", () => {
  const ZOYA = { id: "t-zoya", name: "Zoya Khan" };
  const lesson = (classId: string, label: string, period: number, start: string, end: string, free: { id: string; name: string }[] | null = [ZOYA], week = 1) => ({ classId, sectionId: null, label, period, subjectId: "music", subjectName: "Music", start, end, free, week });
  const clash = (day: number, week = 1) => ({ code: "TEACHER_BUSY", day, week, year: null, who: "Deepak Verma", lessons: [lesson("c1", "Class 1", 2, "09:40", "10:20", [ZOYA], week), lesson("c2", "Class 2", 1, "09:50", "10:30", [], week)] });
  const REFUSED = server(409, "This change would put a teacher in two places at the same time. Class 1: ...", "TIMETABLE_CLASHES", [
    { path: "timings", message: "Class 1: Deepak Verma is teaching Class 2 (Music) at the same time" },
    { path: "clash", message: "Deepak Verma", clash: clash(1) },
    { path: "clash", message: "Deepak Verma", clash: clash(2) },
  ]);
  const refused = async (schedules: Schedule[] = [REGULAR]) => {
    const opened = openPage(schedules, { "PUT /timetable/school-day": REFUSED, "PUT /timetable/lesson-teacher": () => ({}) });
    await screen.findByLabelText("Usual day: school starts");
    await setClock(box("Usual day: school starts"), "09:00");
    await opened.user.click(saveButton());
    const list = await screen.findByRole("region", { name: "Teacher clashes" });
    return { ...opened, list };
  };

  it("shows each clash with its day, teacher, classes, periods and hours, and a way to open the class's timetable", async () => {
    const { list } = await refused();
    expect(list).toHaveTextContent("2 clashes");
    const monday = within(list).getByRole("group", { name: "Monday: Deepak Verma" });
    expect(monday).toHaveTextContent("Class 1");
    expect(monday).toHaveTextContent("Period 2 · Music · 9:40 AM – 10:20 AM");
    expect(monday).toHaveTextContent("Period 1 · Music · 9:50 AM – 10:30 AM");
    expect(monday).toHaveTextContent("No teacher is free then");
    const link = within(monday).getByRole("link", { name: "Open Class 1's timetable" });
    expect(link).toHaveAttribute("href", "/school/timetable?class=c1");
    expect(link).toHaveAttribute("target", "_blank");
    expect(within(list).getByRole("group", { name: "Tuesday: Deepak Verma" })).toBeInTheDocument();
  });

  it("the Timetable link of a clash in Week 2 opens Week 2 of that class", async () => {
    const inWeekTwo = server(409, "This change would put a teacher in two places at the same time. Class 1: ...", "TIMETABLE_CLASHES", [{ path: "clash", message: "Deepak Verma", clash: clash(1, 2) }]);
    const { user } = openPage([REGULAR], { "PUT /timetable/school-day": inWeekTwo });
    await screen.findByLabelText("Usual day: school starts");
    await setClock(box("Usual day: school starts"), "09:00");
    await user.click(saveButton());
    const list = await screen.findByRole("region", { name: "Teacher clashes" });
    expect(within(list).getByRole("link", { name: "Open Class 1's timetable" })).toHaveAttribute("href", "/school/timetable?class=c1&week=2");
  });

  it("says in words what the problem is and how to fix it", async () => {
    const { list } = await refused();
    expect(list).toHaveTextContent("Not saved: 2 clashes. One teacher would have two classes at the same time.");
    expect(list).toHaveTextContent("How to fix: in each box below, give one of the two classes another teacher. Then press Save changes. To keep the old timing, press Discard.");
    const monday = within(list).getByRole("group", { name: "Monday: Deepak Verma" });
    expect(monday).toHaveTextContent("Problem: Deepak Verma would be in Class 1 and Class 2 together, from 9:50 AM to 10:20 AM.");
    // Only Class 1 has a free teacher, so only it is offered.
    expect(monday).toHaveTextContent("Fix: give Class 1 (Period 2) another teacher.");
  });

  it("ticking a class to follow the school takes the old list away: it was about the times without the tick", async () => {
    const { user } = await refused([REGULAR, LITTLE]);
    await user.click(screen.getByLabelText("Change Nursery too"));
    expect(screen.queryByRole("region", { name: "Teacher clashes" })).not.toBeInTheDocument();
  });

  it("Change teacher sends that one period and takes the clash off the list; with none left it says to press Save", async () => {
    const { calls, list, user } = await refused();
    for (const day of ["Monday", "Tuesday"]) {
      await user.click(within(within(list).getByRole("group", { name: `${day}: Deepak Verma` })).getByRole("button", { name: "Change teacher of Class 1, period 2" }));
      const dialog = await screen.findByRole("dialog", { name: "Change teacher" });
      await user.click(within(dialog).getByRole("radio", { name: "Zoya Khan" }));
      await user.click(within(dialog).getByRole("button", { name: "Save" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    }
    expect(calls.filter((c) => c.path === "/timetable/lesson-teacher").map((c) => c.body)).toEqual([
      { classId: "c1", sectionId: null, week: 1, day: 1, period: 2, subjectId: "music", teacherId: "t-zoya" },
      { classId: "c1", sectionId: null, week: 1, day: 2, period: 2, subjectId: "music", teacherId: "t-zoya" },
    ]);
    expect(screen.getByRole("region", { name: "Teacher clashes" })).toHaveTextContent("All clashes are fixed. Press Save changes.");
    expect(saveButton()).toBeEnabled();
  });

  const many = (week: number, total: number) =>
    server(409, "This change would put a teacher in two places at the same time. Class 1: ...", "TIMETABLE_CLASHES", [
      { path: "timings", message: "Class 1: ...", total },
      { path: "clash", message: "Deepak Verma", clash: clash(1, week) },
    ]);
  const open = async (answer: ReturnType<typeof many>) => {
    const opened = openPage([REGULAR], { "PUT /timetable/school-day": answer, "PUT /timetable/lesson-teacher": () => ({}) });
    await screen.findByLabelText("Usual day: school starts");
    await setClock(box("Usual day: school starts"), "09:00");
    await opened.user.click(saveButton());
    return { ...opened, list: await screen.findByRole("region", { name: "Teacher clashes" }) };
  };
  const fixMonday = async (user: ReturnType<typeof userEvent.setup>, list: HTMLElement) => {
    await user.click(within(list).getByRole("button", { name: "Change teacher of Class 1, period 2" }));
    const dialog = await screen.findByRole("dialog", { name: "Change teacher" });
    await user.click(within(dialog).getByRole("radio", { name: "Zoya Khan" }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  };

  it("with more clashes than are listed, says how many there are and never that all are fixed", async () => {
    const { list, user } = await open(many(1, 48));
    expect(list).toHaveTextContent("Not saved: 48 clashes.");
    expect(list).toHaveTextContent("1 is shown here. The other 47 come after you press Save changes.");
    await fixMonday(user, list);
    expect(list).not.toHaveTextContent("All clashes are fixed");
    expect(list).toHaveTextContent("These are fixed. 47 more clashes are left: press Save changes to see them.");
  });

  it("says the week of a clash and changes the teacher in that week", async () => {
    const { calls, list, user } = await open(many(2, 1));
    expect(within(list).getByRole("group", { name: "Monday: Deepak Verma, Week 2" })).toHaveTextContent("Week 2 · Monday · Deepak Verma");
    await fixMonday(user, list);
    expect(calls.find((c) => c.path === "/timetable/lesson-teacher")?.body).toMatchObject({ week: 2 });
  });

  it("what is fixed stays fixed when another tab is opened and this one again", async () => {
    const { list, user } = await open(many(1, 1));
    await fixMonday(user, list);
    await user.click(screen.getByRole("tab", { name: "Class Timings" }));
    await user.click(screen.getByRole("tab", { name: "Usual Timings" }));
    expect(screen.getByRole("region", { name: "Teacher clashes" })).toHaveTextContent("All clashes are fixed. Press Save changes.");
  });
});
