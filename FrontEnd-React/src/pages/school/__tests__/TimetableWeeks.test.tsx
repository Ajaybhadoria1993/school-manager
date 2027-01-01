import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi } from "../../../test/fakeApi";
import { ALLOTMENT, ENGLISH, GRID, MATHS, MEENA, OVERVIEW } from "../../../test/timetableFixtures";
import type { AcademicStructure, GridCell, GridView } from "../../../types";
import ClassTimetablesPage from "../ClassTimetables";
import { monthLabel } from "../../../utils/fees";
import { todayInIndia } from "../../../utils/students";
import { shiftMonth, weekDatesLabel, weekDayDate } from "../../../utils/timetable";

/** A class's timetable by week (2026-12-06): Week 1 to 4 above the grid; Weeks 2 to 4 follow Week 1 until one is saved of its own. */
const STRUCTURE: AcademicStructure = {
  academicYear: { id: "y1", name: "2026-2027" },
  settings: { sectionDetailsRequired: false },
  departments: [],
  classes: [{ id: "c5", name: "Class 5", order: 5, departmentId: null, capacity: null, sections: [{ id: "c5-A", classId: "c5", name: "A", capacity: 40, room: null }] }],
  totals: { departments: 0, classes: 1, sections: 1, seats: 40 },
};

const weeks = (own: number[]) => [1, 2, 3, 4].map((week) => ({ week, own: own.includes(week) }));
const viewOf = (week: number, own: number[], cells: GridCell[] = []): GridView => ({ ...GRID, week, weeks: weeks(own), cells });

function openPage(extra: Parameters<typeof fakeApi>[0] = {}, address = "/school/timetable?class=c5&section=c5-A") {
  const calls = fakeApi({
    "GET /timetable/overview": () => OVERVIEW,
    "GET /academics/structure": () => STRUCTURE,
    "GET /subjects": () => ({ items: [MATHS, ENGLISH] }),
    "GET /staff/teachers": () => ({ items: [MEENA] }),
    "GET /subjects/allotments": () => ALLOTMENT,
    ...extra,
  });
  const router = createMemoryRouter([{ path: "/school/timetable", element: <ClassTimetablesPage /> }], { initialEntries: [address] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup() };
}

// A day whose date is over is shut (2026-12-10), so the pages are read on Monday 7 December 2026: the week going on, which the page opens on, is Week 1.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-07T09:00:00+05:30"));
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  vi.unstubAllGlobals();
});

describe("A class's timetable by week", () => {
  it("opens on the week going on (Week 1 here) with the four weeks above the grid, and asks the server for no week", async () => {
    const { calls } = openPage({ "GET /timetable/grid": () => viewOf(1, [1]) });
    const tabs = await screen.findByRole("tablist", { name: "Week of the month" });
    expect(tabs).toHaveTextContent("Week 1");
    expect(tabs).toHaveTextContent(/\d+ [A-Z][a-z]{2} on/);
    expect(tabs).toHaveTextContent(/\d+ – \d+ [A-Z][a-z]{2}/);
    expect(screen.getByRole("tab", { name: /Week 1/ })).toHaveAttribute("aria-selected", "true");
    expect(calls.filter((c) => c.path === "/timetable/grid").every((c) => !c.query.includes("week"))).toBe(true);
  });

  it("Week 2 is read with its own request, and has no way back to Week 1 until something is saved in it", async () => {
    const { calls, user } = openPage({ "GET /timetable/grid": (_b, q) => (q.get("week") === "2" ? viewOf(2, [1]) : viewOf(1, [1])) });
    await user.click(await screen.findByRole("tab", { name: /Week 2/ }));
    await waitFor(() => expect(calls.some((c) => c.path === "/timetable/grid" && c.query.includes("week=2"))).toBe(true));
    expect(screen.getByRole("tab", { name: /Week 2/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: /Week 2/ })).toHaveAttribute("title", expect.stringContaining("It is the same as Week 1"));
    expect(screen.queryByRole("button", { name: "Same as Week 1" })).not.toBeInTheDocument();
  });

  it("an address that names a week opens on that week, and Week 1 is still a click away", async () => {
    const { calls, user } = openPage({ "GET /timetable/grid": (_b, q) => (q.get("week") === "2" ? viewOf(2, [1, 2]) : viewOf(1, [1, 2])) }, "/school/timetable?class=c5&section=c5-A&week=2");
    expect(await screen.findByRole("tab", { name: /Week 2/ })).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(calls.some((c) => c.path === "/timetable/grid" && c.query.includes("week=2"))).toBe(true));
    await user.click(screen.getByRole("tab", { name: /Week 1/ }));
    await waitFor(() => expect(screen.getByRole("tab", { name: /Week 1/ })).toHaveAttribute("aria-selected", "true"));
  });

  it("another class picked after that starts on the week going on (Week 1 here)", async () => {
    // Each section is answered as itself, so the week on screen really changes with the class.
    const ofAsked = (_b: unknown, q: URLSearchParams): GridView => ({ ...viewOf(q.get("week") === "2" ? 2 : 1, [1, 2]), unit: { ...GRID.unit, sectionId: q.get("sectionId"), label: q.get("sectionId") === "c5-B" ? "Class 5 - B" : "Class 5 - A" } });
    const { calls, user } = openPage({ "GET /timetable/grid": ofAsked }, "/school/timetable?class=c5&section=c5-A&week=2");
    expect(await screen.findByRole("tab", { name: /Week 2/ })).toHaveAttribute("aria-selected", "true");
    await user.click(screen.getByRole("button", { name: "Choose the class" }));
    await user.click(await screen.findByRole("button", { name: /Class 5 - B/ }));
    const ofB = () => calls.filter((c) => c.path === "/timetable/grid" && c.query.includes("c5-B"));
    await waitFor(() => expect(ofB().length).toBeGreaterThan(0));
    await waitFor(() => expect(screen.getByRole("tab", { name: /Week 1/ })).toHaveAttribute("aria-selected", "true"));
    expect(ofB().filter((c) => c.query.includes("week=2"))).toEqual([]);
  });

  it("a week that has its own timetable can be given back to Week 1", async () => {
    const { calls, user } = openPage({
      "GET /timetable/grid": (_b, q) => (q.get("week") === "2" ? viewOf(2, [1, 2]) : viewOf(1, [1, 2])),
      "DELETE /timetable/grid/week": () => viewOf(2, [1]),
    });
    await user.click(await screen.findByRole("tab", { name: /Week 2/ }));
    await user.click(await screen.findByRole("button", { name: "Same as Week 1" }));
    await user.click(await screen.findByRole("button", { name: /^Yes/ }));
    await waitFor(() => expect(calls.some((c) => c.method === "DELETE" && c.path === "/timetable/grid/week" && c.query.includes("week=2"))).toBe(true));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Same as Week 1" })).not.toBeInTheDocument());
  });

  // 2026-12-25, the owner: "week 1 week 2 week 3 week 4 ko niche rakho aur poori width do, tab jaisa, 2 line me".
  it("the four weeks are a row of tabs across the whole width above the week, each in two lines; the month's arrows stay in the line of tools", async () => {
    openPage({ "GET /timetable/grid": () => viewOf(1, [1]) });
    const tabs = await screen.findByRole("tablist", { name: "Week of the month" });
    const table = await screen.findByRole("table", { name: "Weekly timetable" });
    expect(tabs).toHaveClass("grid", "w-full", "grid-cols-4");
    expect(tabs.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId("week-tabs")).not.toContainElement(screen.getByTestId("week-month"));
    expect(screen.getByTestId("week-tabs")).not.toContainElement(screen.getByRole("button", { name: "Periods & time" }));
    const first = screen.getByRole("tab", { name: /Week 1/ });
    expect(Array.from(first.children).map((c) => c.textContent)).toEqual(["Week 1", weekDatesLabel(1, "2026-12-01")]);
  });

  // 2026-12-25, the owner: "same as week 1 button Reset timetable aur Save the timetable k bich m".
  it("the way back to Week 1 sits between Reset timetable and Save the timetable, not in the week tabs", async () => {
    const { user } = openPage({ "GET /timetable/grid": (_b, q) => (q.get("week") === "2" ? viewOf(2, [1, 2]) : viewOf(1, [1, 2])) });
    await user.click(await screen.findByRole("tab", { name: /Week 2/ }));
    const back = await screen.findByRole("button", { name: "Same as Week 1" });
    expect(screen.getByTestId("week-tabs")).not.toContainElement(back);
    const buttons = Array.from(back.parentElement!.querySelectorAll("button")).map((b) => b.textContent?.trim());
    expect(buttons.slice(-3)).toEqual(["Reset timetable", "Same as Week 1", "Save the timetable"]);
  });

  it("a save in Week 2 says it is for Week 2; a save in Week 1 says nothing about the week", async () => {
    const { calls, user } = openPage({
      "GET /timetable/grid": (_b, q) => (q.get("week") === "2" ? viewOf(2, [1]) : viewOf(1, [1])),
      "PUT /timetable/grid": (body) => ({ ...viewOf(((body as { week?: number }).week ?? 1), [1, 2]), exists: true }),
    });
    await user.click(await screen.findByRole("tab", { name: /Week 2/ }));
    await waitFor(() => expect(screen.getByRole("tab", { name: /Week 2/ })).toHaveAttribute("title", expect.stringContaining("It is the same as Week 1")));
    await user.click(await screen.findByRole("button", { name: /^Monday, Period 1, 8:30 AM to 9:10 AM/ }));
    await user.click(await screen.findByRole("option", { name: /Mathematics/ }));
    // The period's window is a modal one: shut it (Escape), as a person does, to reach the rest of the page.
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /Save the timetable/ }));
    // Week 2 is the same as Week 1 until now, so Save asks which weeks it is for (2026-12-31).
    await user.click(await screen.findByRole("button", { name: "Only Week 2" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true));
    const put = calls.find((c) => c.method === "PUT")!;
    expect((put.body as { week?: number }).week).toBe(2);
  });

  it("while another week is read the week on screen stays (no blank page), and the tabs stay on one line with the class's buttons", async () => {
    let release: () => void = () => {};
    const slow = new Promise<void>((resolve) => (release = resolve));
    const { user } = openPage({
      "GET /timetable/grid": async (_b, q) => {
        if (q.get("week") === "2") await slow;
        return q.get("week") === "2" ? viewOf(2, [1]) : viewOf(1, [1]);
      },
    });
    const table = await screen.findByRole("table", { name: "Weekly timetable" });
    await user.click(screen.getByRole("tab", { name: /Week 2/ }));
    // The new tab is marked at once and Week 1's grid is still there, held while Week 2 comes.
    expect(screen.getByRole("tab", { name: /Week 2/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("table", { name: "Weekly timetable" })).toBe(table);
    release();
    await waitFor(() => expect(screen.getByRole("tab", { name: /Week 2/ }).closest("[data-testid=week-tabs]")).not.toBeNull());
  });

  it("another week is not opened while this one has changes that are not saved", async () => {
    const { calls, user } = openPage({ "GET /timetable/grid": () => viewOf(1, [1]) });
    await user.click(await screen.findByRole("button", { name: /^Monday, Period 1, 8:30 AM to 9:10 AM/ }));
    await user.click(await screen.findByRole("option", { name: /Mathematics/ }));
    // The period's window is a modal one: shut it (Escape), as a person does, to reach the rest of the page.
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await user.click(screen.getByRole("tab", { name: /Week 3/ }));
    expect(await screen.findByText("Save the timetable first, then open another week.")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Week 1/ })).toHaveAttribute("aria-selected", "true");
    expect(calls.some((c) => c.query.includes("week=3"))).toBe(false);
  });

  it("shows the month of the week dates, and the arrows read an earlier or a later month without asking the server for anything", async () => {
    const { calls, user } = openPage({ "GET /timetable/grid": () => viewOf(1, [1]) });
    const tabs = await screen.findByRole("tablist", { name: "Week of the month" });
    const now = todayInIndia();
    expect(screen.getByTestId("week-month")).toHaveTextContent(monthLabel(now.slice(0, 7)));
    const gridCalls = calls.filter((c) => c.path === "/timetable/grid").length;
    await user.click(screen.getByRole("button", { name: "Previous month" }));
    const before = shiftMonth(now, -1);
    expect(screen.getByTestId("week-month")).toHaveTextContent(monthLabel(before.slice(0, 7)));
    expect(tabs).toHaveTextContent(weekDatesLabel(1, before));
    await user.click(screen.getByRole("button", { name: "Next month" }));
    await user.click(screen.getByRole("button", { name: "Next month" }));
    const after = shiftMonth(now, 1);
    expect(screen.getByTestId("week-month")).toHaveTextContent(monthLabel(after.slice(0, 7)));
    expect(tabs).toHaveTextContent(weekDatesLabel(1, after));
    expect(calls.filter((c) => c.path === "/timetable/grid").length).toBe(gridCalls);
  });

  it("writes the date under each day heading for the week and month on show", async () => {
    const { user } = openPage({ "GET /timetable/grid": () => viewOf(1, [1]) });
    const now = todayInIndia();
    const monday = await screen.findByRole("columnheader", { name: /^Monday/ });
    expect(monday).toHaveTextContent(weekDayDate(1, now, 1));
    await user.click(screen.getByRole("button", { name: "Previous month" }));
    expect(screen.getByRole("columnheader", { name: /^Monday/ })).toHaveTextContent(weekDayDate(1, shiftMonth(now, -1), 1));
  });
});
