import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { ALLOTMENT, ART, DEV, ENGLISH, GRID, MATHS, MEENA, OVERVIEW } from "../../../test/timetableFixtures";

import type { AcademicStructure, GridCell, GridView } from "../../../types";
import ClassTimetablesPage from "../ClassTimetables";

const STRUCTURE: AcademicStructure = {
  academicYear: { id: "y1", name: "2026-2027" },
  settings: { sectionDetailsRequired: false },
  departments: [],
  classes: [
    {
      id: "c5",
      name: "Class 5",
      order: 5,
      departmentId: null,
      capacity: null,
      sections: [
        { id: "c5-A", classId: "c5", name: "A", capacity: 40, room: null },
        { id: "c5-B", classId: "c5", name: "B", capacity: 40, room: null },
      ],
    },
  ],
  totals: { departments: 0, classes: 1, sections: 2, seats: 80 },
};

/** What the server answers to a save: the grid as sent, saved. */
const saved = (view: GridView) => (body: unknown): GridView => {
  const cells = (body as { cells: GridCell[] }).cells;
  return { ...view, exists: true, cells, updatedAt: "2026-10-31T10:00:00.000Z", issues: [], stats: { ...view.stats, filled: cells.length, free: view.stats.total - cells.length } };
};

function openPage(view: GridView = GRID, extra: Record<string, Handler> = {}, address = "/school/timetable?class=c5&section=c5-A") {
  const calls = fakeApi({
    "GET /timetable/overview": () => OVERVIEW,
    "GET /timetable/grid": () => view,
    "GET /academics/structure": () => STRUCTURE,
    "PUT /timetable/grid": saved(view),
    "GET /subjects": () => ({ items: [MATHS, ENGLISH] }),
    "GET /staff/teachers": () => ({ items: [MEENA] }),
    "GET /subjects/allotments": () => ALLOTMENT,
    "PUT /subjects/allotments": () => ALLOTMENT,
    ...extra,
  });
  const router = createMemoryRouter(
    [
      { path: "/school/timetable", element: <ClassTimetablesPage /> },
      { path: "/school/timings", element: <p>The school timings</p> },
      { path: "/dashboard", element: <p>The dashboard</p> },
    ],
    { initialEntries: [address] }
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

// A day whose date is over is shut (2026-12-10), so the pages are read on Tuesday 1 December 2026: every day of Week 1 (7 to 13) is to come.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-01T09:00:00+05:30"));
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  vi.unstubAllGlobals();
});

const puts = (calls: Call[]) => calls.filter((c) => c.method === "PUT");
const posts = (calls: Call[], path: string) => calls.filter((c) => c.method === "POST" && c.path === path);
const server = (status: number, message: string, code?: string, details?: object[]) => () =>
  new Response(JSON.stringify({ success: false, message, code, details }), { status, headers: { "Content-Type": "application/json" } });
type User = ReturnType<typeof userEvent.setup>;
/** The box that opens beside a period: the subjects to pick from. */
const box = () => screen.getByRole("dialog", { name: /: choose the subject$/ });
const search = () => screen.getByRole("combobox", { name: "Subject for this period" });
/** The subjects the box lists (and, last, the offer to add what was typed): the name of each row. */
const rows = () => screen.getAllByRole("option").map((o) => o.getAttribute("aria-label"));
/**
 * Clicks a period and opens its list of subjects. A period that has a lesson opens on its teacher (the box has two steps: the subject, then the
 * teacher), so for that one the way to the list is **Change**.
 */
async function subjectsOf(user: User, period: HTMLElement) {
  await user.click(period);
  const dialog = await screen.findByRole("dialog");
  const change = within(dialog).queryByRole("button", { name: "Change" });
  if (change) await user.click(change);
  await screen.findAllByRole("option");
}
/** Clicks a period, then the subject in the box that opens beside it. */
async function put(user: User, period: HTMLElement, name: string) {
  await subjectsOf(user, period);
  await user.click(await screen.findByRole("option", { name }));
}
const slot = (day: string, period: number, times: string) => screen.getByRole("button", { name: new RegExp(`^${day}, Period ${period}, ${times}:`) });
const MON1 = () => slot("Monday", 1, "8:30 AM to 9:10 AM");
const MON2 = () => slot("Monday", 2, "9:10 AM to 9:50 AM");
const TUE1 = () => slot("Tuesday", 1, "8:30 AM to 9:10 AM");
const lesson = (subjectId: string) => ({ subjectId, teacherId: null, room: null });

describe("A class's timetable: the page", () => {
  it("shows the days as columns, the periods as rows with their times, the lunch between, and what the class studies with how many periods are in", async () => {
    openPage();
    expect(await screen.findByRole("heading", { name: "Class 5 - A", level: 2 })).toBeInTheDocument();
    const table = await screen.findByRole("table", { name: "Weekly timetable" });
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent?.replace(/\d+ [A-Z][a-z]{2}$/, ""))).toEqual(["Period", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]);
    expect(within(table).getByRole("rowheader", { name: /^Period 1/ })).toHaveTextContent("8:30 AM to 9:10 AM");
    expect(within(table).getByRole("rowheader", { name: /^Lunch break/ })).toBeInTheDocument();
    expect(within(table).getByText("10:30 AM to 11:00 AM")).toBeInTheDocument();
    expect(within(table).getByRole("rowheader", { name: /^Period 8/ })).toHaveTextContent("1:40 PM to 2:20 PM");
    expect(MON1()).toHaveAccessibleName("Monday, Period 1, 8:30 AM to 9:10 AM: empty");
    expect(screen.getByText("0 filled · 40 empty")).toBeInTheDocument();
    // Nothing is placed: the server's checks say what is missing.
    expect(screen.getByText("Mathematics has none of its 6 periods")).toBeInTheDocument();
    // There is no subject to pick first: nothing above the week but its tools, and every period is a button that opens its own box.
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens a box beside the period that was clicked, with the cursor in it, and nothing is changed by opening it", async () => {
    const { user } = openPage();
    await screen.findByRole("table", { name: "Weekly timetable" });
    await user.click(MON1());
    expect(await screen.findByRole("dialog", { name: "Monday, Period 1: choose the subject" })).toBeInTheDocument();
    expect(box()).toHaveTextContent("8:30 AM to 9:10 AM");
    expect(search()).toHaveFocus();
    expect(MON1()).toHaveAttribute("aria-expanded", "true");
    expect(MON1()).toHaveAccessibleName(/empty$/);
    expect(screen.queryByText("Not saved")).not.toBeInTheDocument();
    // An empty period has no teacher and room to set, and nothing to take out.
    expect(within(box()).queryByRole("button", { name: /Teacher & room/ })).not.toBeInTheDocument();
    expect(within(box()).queryByRole("button", { name: "Take it out" })).not.toBeInTheDocument();
  });

  it("lists the class's subjects first, then the school's others, then the usual subjects the school does not have yet", async () => {
    const { user } = openPage(GRID, { "GET /subjects": () => ({ items: [MATHS, ENGLISH, ART] }) });
    await screen.findByRole("table", { name: "Weekly timetable" });
    await user.click(MON1());
    await screen.findAllByRole("option");
    const names = rows();
    expect(names.slice(0, 3)).toEqual(["Mathematics", "English", "Art & Craft"]);
    expect(names).toContain("Hindi");
    expect(names).toContain("EVS");
    expect(names.filter((n) => n === "English")).toHaveLength(1);
  });

  it("says what each subject has: how many periods are in, of how many, and its teacher (or that it has none yet)", async () => {
    const { user } = openPage();
    await screen.findByRole("table", { name: "Weekly timetable" });
    await user.click(MON1());
    const maths = await screen.findByRole("option", { name: "Mathematics" });
    expect(maths).toHaveTextContent("Meena Singh");
    expect(maths).toHaveTextContent("0/6");
    const english = screen.getByRole("option", { name: "English" });
    expect(english).toHaveTextContent("No teacher yet");
    expect(english).toHaveTextContent("0/5");
    // A subject of the school the class does not study yet says so, and a usual subject says it will be added.
    expect(screen.getByRole("option", { name: "Hindi" })).toHaveTextContent("Usual subject, added to your school");
  });

  it("finds a subject by typing: the subjects with those letters, and, last, the offer to add what was typed as a new subject", async () => {
    const { user } = openPage();
    await screen.findByRole("table", { name: "Weekly timetable" });
    await user.click(MON1());
    await user.type(search(), "eng");
    expect(rows()).toEqual(["English", "Add “eng” as a new subject"]);
    // Words that no subject has: only the offer.
    await user.clear(search());
    await user.type(search(), "zzq");
    expect(rows()).toEqual(["Add “zzq” as a new subject"]);
    // The exact name of a subject offers nothing to add.
    await user.clear(search());
    await user.type(search(), "english");
    expect(rows()).toEqual(["English"]);
  });

  it("is a calm page when the class has no timing, and leads to the School timings page", async () => {
    const { router, user } = openPage({ ...GRID, days: [] });
    expect(await screen.findByText(/This class has no school timing yet/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Set the school timings" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/school/timings"));
  });

  it("shows the week at once for a class with no subjects: any subject of the school can be put in, and is sent with the lessons", async () => {
    const { calls, user } = openPage({ ...GRID, allotments: [] });
    await screen.findByRole("table", { name: "Weekly timetable" });
    await put(user, MON1(), "Mathematics");
    expect(MON1()).toHaveAccessibleName("Monday, Period 1, 8:30 AM to 9:10 AM: Mathematics");
    await user.click(screen.getByRole("button", { name: "Save the timetable" }));
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect(puts(calls)[0].body).toMatchObject({ cells: [1, 2, 3, 4, 5].map((day) => ({ day, period: 1, lessons: [lesson("maths")] })) });
  });

  it("adds a usual subject the school does not have yet when it is picked, and uses it", async () => {
    const { calls, user } = openPage(GRID, { "POST /subjects/quick-add": () => ({ created: [{ ...ART, id: "hindi", name: "Hindi", category: "academic" }], skipped: [] }) });
    await screen.findByRole("table", { name: "Weekly timetable" });
    await put(user, MON1(), "Hindi");
    await waitFor(() => expect(posts(calls, "/subjects/quick-add")).toHaveLength(1));
    expect(posts(calls, "/subjects/quick-add")[0].body).toEqual({ names: ["Hindi"] });
    expect(await screen.findByText("Hindi is added to your school's subjects")).toBeInTheDocument();
    // It goes into the period that was clicked, and the box stays to ask for the teacher.
    await waitFor(() => expect(MON1()).toHaveAccessibleName("Monday, Period 1, 8:30 AM to 9:10 AM: Hindi"));
    expect(await screen.findByRole("radiogroup", { name: "Teacher for Hindi" })).toBeInTheDocument();
  });

  it("adds a subject typed that is in no list", async () => {
    const { calls, user } = openPage(GRID, { "POST /subjects/quick-add": () => ({ created: [{ ...ART, id: "robotics", name: "Robotics" }], skipped: [] }) });
    await screen.findByRole("table", { name: "Weekly timetable" });
    await user.click(MON1());
    await user.type(search(), "Robotics");
    await user.click(await screen.findByRole("option", { name: /Add “Robotics” as a new subject/ }));
    await waitFor(() => expect(posts(calls, "/subjects/quick-add")[0]?.body).toEqual({ names: ["Robotics"] }));
    await waitFor(() => expect(MON1()).toHaveAccessibleName("Monday, Period 1, 8:30 AM to 9:10 AM: Robotics"));
  });

  it("a subject typed that is in no list is added with Enter too (it is the only row)", async () => {
    const { calls, user } = openPage(GRID, { "POST /subjects/quick-add": () => ({ created: [{ ...ART, id: "robotics", name: "Robotics" }], skipped: [] }) });
    await screen.findByRole("table", { name: "Weekly timetable" });
    await user.click(MON1());
    await user.type(search(), "Robotics{Enter}");
    await waitFor(() => expect(posts(calls, "/subjects/quick-add")[0]?.body).toEqual({ names: ["Robotics"] }));
    await waitFor(() => expect(MON1()).toHaveAccessibleName(/Robotics$/));
  });

  it("says so when adding the subject failed, and puts nothing in the period", async () => {
    const { user } = openPage(GRID, { "POST /subjects/quick-add": server(500, "The server is busy") });
    await screen.findByRole("table", { name: "Weekly timetable" });
    await user.click(MON1());
    await user.type(search(), "Robotics{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("The server is busy");
    expect(MON1()).toHaveAccessibleName(/empty$/);
    expect(screen.queryByText("Not saved")).not.toBeInTheDocument();
  });

  it("has no Periods & teachers button, no line of help, and no Fill the empty periods (2026-12-07: \"ye button hatao\")", async () => {
    openPage({ ...GRID, allotments: [] });
    await screen.findByRole("table", { name: "Weekly timetable" });
    expect(screen.queryByRole("button", { name: "Periods & teachers" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Click a period, type the subject/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "change periods a week" })).not.toBeInTheDocument();
    for (const name of [/Fill the empty periods/, /Try another arrangement/, /Undo the fill/]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  });

  it("will not open the class timing while the week has changes that are not saved", async () => {
    const { user } = openPage();
    await screen.findByRole("table", { name: "Weekly timetable" });
    await put(user, MON1(), "Mathematics");
    expect(await screen.findByRole("button", { name: "Periods & time" })).toBeDisabled();
  });

  it("has no Throw away my changes (2026-11-17): a change stays until Save; Not saved and Save are under the week (2026-11-23)", async () => {
    const { user } = openPage();
    const table = await screen.findByRole("table", { name: "Weekly timetable" });
    await put(user, MON1(), "Mathematics");
    expect(screen.getByText("Not saved")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Throw away my changes" })).not.toBeInTheDocument();
    // The line over the week was taken away (2026-11-23).
    expect(screen.queryByText("Click a period to choose its subject and teacher.")).not.toBeInTheDocument();
    const save = screen.getByRole("button", { name: "Save the timetable" });
    expect(table.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(save.parentElement).toContainElement(screen.getByText("Not saved"));
    expect(save).toBeEnabled();
  });

  it("has no Empty the whole week (2026-12-11: \"y empty the whole week waal button hatao\")", async () => {
    openPage({ ...GRID, exists: true, cells: [{ day: 1, period: 1, lessons: [lesson("maths")] }], stats: { ...GRID.stats, filled: 1, free: 39, placed: { maths: 1 } } });
    await screen.findByRole("table", { name: "Weekly timetable" });
    expect(screen.queryByRole("button", { name: "Empty the whole week" })).not.toBeInTheDocument();
  });

  it("asks before leaving with changes that are not saved, and lets the person stay", async () => {
    const { router, user } = openPage();
    await screen.findByRole("table", { name: "Weekly timetable" });
    await put(user, MON1(), "Mathematics");
    await user.click(screen.getByRole("link", { name: "Dashboard" }));
    const d = await screen.findByRole("dialog", { name: "Save the timetable?" });
    await user.click(within(d).getByRole("button", { name: "Cancel" }));
    expect(router.state.location.pathname).toBe("/school/timetable");
    expect(MON1()).toHaveAccessibleName(/Mathematics$/);
    await user.click(screen.getByRole("link", { name: "Dashboard" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Save the timetable?" })).getByRole("button", { name: "Leave without saving" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/dashboard"));
  });

  it("asks before opening another class, or another page, with changes that are not saved", async () => {
    const { router, user } = openPage();
    await screen.findByRole("table", { name: "Weekly timetable" });
    await put(user, MON1(), "Mathematics");
    // The classes are in the box on top (2026-11-23).
    await user.click(screen.getByRole("button", { name: "Choose the class" }));
    await user.click(within(await screen.findByRole("list", { name: "Classes" })).getByRole("button", { name: /Class 5 - B/ }));
    const d = await screen.findByRole("dialog", { name: "Save the timetable?" });
    await user.click(within(d).getByRole("button", { name: "Cancel" }));
    expect(router.state.location.search).toBe("?class=c5&section=c5-A");
    await act(async () => void router.navigate("/school/timings"));
    expect(await screen.findByRole("dialog", { name: "Save the timetable?" })).toBeInTheDocument();
  });

  it("leaves without asking when everything is saved", async () => {
    const { router, user } = openPage();
    await screen.findByRole("table", { name: "Weekly timetable" });
    await user.click(screen.getByRole("link", { name: "Dashboard" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/dashboard"));
  });
});

describe("A class's timetable: leaving the page asks to save", () => {
  const kept: GridView = { ...GRID, exists: true, status: "published", cells: [{ day: 1, period: 1, lessons: [lesson("maths")] }], stats: { ...GRID.stats, filled: 1, free: 39, placed: { maths: 1 } } };
  const leave = async (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("link", { name: "Dashboard" }));
  const asked = () => screen.findByRole("dialog", { name: "Save the timetable?" });

  it("Save keeps the changes and goes on", async () => {
    const { router, calls, user } = openPage();
    await screen.findByRole("table", { name: "Weekly timetable" });
    await put(user, MON1(), "Mathematics");
    await leave(user);
    const d = await asked();
    expect(d).toHaveTextContent("Class 5 - A: your changes are not saved. If you leave without saving, they are lost.");
    await user.click(within(d).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/dashboard"));
    expect(puts(calls)).toHaveLength(1);
    expect(posts(calls, "/timetable/grid/publish")).toHaveLength(0);
  });

  it("stays and says why when the save is refused", async () => {
    const { router, user } = openPage(GRID, { "PUT /timetable/grid": server(409, "Meena Singh is teaching Class 6 then", "TIMETABLE_CLASHES") });
    await screen.findByRole("table", { name: "Weekly timetable" });
    await put(user, MON1(), "Mathematics");
    await leave(user);
    await user.click(within(await asked()).getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Meena Singh is teaching Class 6 then");
    expect(router.state.location.pathname).toBe("/school/timetable");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Save the timetable?" })).not.toBeInTheDocument());
  });

  it("does not ask about a saved timetable with nothing changed", async () => {
    const { router, user } = openPage(kept);
    await screen.findByRole("table", { name: "Weekly timetable" });
    await leave(user);
    await waitFor(() => expect(router.state.location.pathname).toBe("/dashboard"));
  });
});

describe("A class's timetable: saving and copying", () => {
  const draft: GridView = { ...GRID, exists: true, cells: [{ day: 1, period: 1, lessons: [lesson("maths")] }], stats: { ...GRID.stats, filled: 1, free: 39, placed: { maths: 1 } } };

  it("one Save keeps the week and that is all: nothing is published separately, and no button says publish (2026-12-11, no drafts)", async () => {
    const { calls, user } = openPage(draft);
    await screen.findByRole("table", { name: "Weekly timetable" });
    expect(screen.getByRole("button", { name: "Save the timetable" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /publish/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/publish|draft/i)).not.toBeInTheDocument();
    await put(user, TUE1(), "English");
    await user.click(screen.getByRole("button", { name: "Save the timetable" }));
    expect(await screen.findByText("Timetable saved")).toBeInTheDocument();
    expect(puts(calls)).toHaveLength(1);
    expect(posts(calls, "/timetable/grid/publish")).toHaveLength(0);
  });

  it("copying waits for the changes to be saved", async () => {
    const { user } = openPage(draft);
    await screen.findByRole("table", { name: "Weekly timetable" });
    await put(user, TUE1(), "English");
    expect(await screen.findByRole("button", { name: "Copy to other sections" })).toBeDisabled();
  });

  it("a week with nothing in it has nothing to save", async () => {
    openPage(GRID);
    expect(await screen.findByRole("button", { name: "Save the timetable" })).toBeDisabled();
  });

  it("copies to the other sections of the class and says, for each, what was copied and what was left out and why", async () => {
    const { calls, user } = openPage(draft, {
      "POST /timetable/grid/copy": () => ({ results: [{ sectionId: "c5-B", label: "Class 5 - B", status: "copied", copied: 1, left: [{ day: 1, period: 1, reason: "Meena Singh is teaching Class 5 - A (Mathematics) at the same time" }] }] }),
    });
    await screen.findByRole("table", { name: "Weekly timetable" });
    await user.click(await screen.findByRole("button", { name: "Copy to other sections" }));
    const d = await screen.findByRole("dialog", { name: "Copy to the other sections" });
    expect(within(d).getByRole("button", { name: "Copy" })).toBeDisabled();
    expect(within(d).queryByRole("button", { name: "Section A" })).not.toBeInTheDocument();
    await user.click(within(d).getByRole("button", { name: "Section B" }));
    await user.click(within(d).getByRole("button", { name: "Copy" }));
    expect(await within(d).findByText("Class 5 - B: 1 period copied")).toBeInTheDocument();
    expect(within(d).getByText("Left out, Monday period 1: Meena Singh is teaching Class 5 - A (Mathematics) at the same time")).toBeInTheDocument();
    expect(posts(calls, "/timetable/grid/copy")[0].body).toEqual({ classId: "c5", sectionId: "c5-A", toSections: ["c5-B"], replace: false });
  });

  it("the toolbar has no Print, Add a teacher or Take back to a draft (2026-11-17)", async () => {
    openPage(draft);
    await screen.findByRole("table", { name: "Weekly timetable" });
    expect(screen.queryByRole("button", { name: "Print" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Add a teacher" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Take back to a draft" })).not.toBeInTheDocument();
  });
});

describe("A class's timetable: the checks", () => {
  it("lists what the server found in what was saved: what is to fix in red first, what is worth a look after, each with its place", async () => {
    openPage({
      ...GRID,
      exists: true,
      issues: [
        { level: "error", code: "TEACHER_BUSY", message: "Meena Singh is teaching Class 5 - B (Mathematics) at the same time", day: 1, period: 1 },
        { level: "warning", code: "TOO_FEW", message: "English has none of its 5 periods", subjectId: "english" },
        { level: "warning", code: "BACK_TO_BACK", message: "Mathematics is in two periods in a row on Tuesday", day: 2, period: 3 },
      ],
    });
    const fix = await screen.findByRole("list", { name: "To fix" });
    expect(within(fix).getByText("Monday period 1:")).toBeInTheDocument();
    expect(fix).toHaveTextContent("Meena Singh is teaching Class 5 - B (Mathematics) at the same time");
    const look = screen.getByRole("list", { name: "Worth a look" });
    expect(look).toHaveTextContent("English has none of its 5 periods");
    expect(within(look).getByText("Tuesday period 3:")).toBeInTheDocument();
  });

  it("stops listing them while the grid has changes (they are about what was saved), and says to save", async () => {
    const { user } = openPage();
    await screen.findByText("Mathematics has none of its 6 periods");
    await put(user, MON1(), "Mathematics");
    expect(screen.queryByText("Mathematics has none of its 6 periods")).not.toBeInTheDocument();
    expect(screen.getByText(/Save the timetable to see all the checks/)).toBeInTheDocument();
  });
});

describe("A class's timetable: when its day ends", () => {
  const endsRow = () => within(screen.getByRole("table", { name: "Weekly timetable" })).getByRole("row", { name: /^Class ends/ });
  /**
   * When each day ends. Every day ending at the same time (or none with a lesson) is one band "School day ends" with the time beside Class ends
   * (2026-11-23, the second reference picture): read as that time for each of the five days.
   */
  const endsOf = () => {
    const cells = within(endsRow()).getAllByRole("cell").map((c) => c.textContent);
    if (cells.length !== 1) return cells;
    const time = within(endsRow()).getByRole("rowheader").textContent!.replace("Class ends", "") || "–";
    return Array.from({ length: 5 }, () => time);
  };

  it("says for each day when the class ends: the end of the last period that has a lesson, with nothing to set; a day with no lesson has none", async () => {
    openPage({ ...GRID, cells: [{ day: 1, period: 3, lessons: [lesson("maths")] }, { day: 2, period: 5, lessons: [lesson("english")] }] });
    await screen.findByRole("table", { name: "Weekly timetable" });
    expect(endsOf()).toEqual(["10:30 AM", "12:20 PM", "–", "–", "–"]);
  });

  it("follows the lessons as they are put in, before anything is saved", async () => {
    const { user } = openPage();
    await screen.findByRole("table", { name: "Weekly timetable" });
    expect(endsOf()).toEqual(["–", "–", "–", "–", "–"]);
    await put(user, MON1(), "Mathematics");
    expect(endsOf()[0]).toBe("9:10 AM");
    await put(user, MON2(), "English");
    expect(endsOf()[0]).toBe("9:50 AM");
    // Period 2 went on every day too; a day whose lessons are taken out ends earlier.
    expect(endsOf().slice(0, 2)).toEqual(["9:50 AM", "9:50 AM"]);
    await user.click(MON2());
    await user.click(await screen.findByRole("button", { name: "Take it out" }));
    expect(endsOf().slice(0, 2)).toEqual(["9:10 AM", "9:50 AM"]);
  });
});

describe("A class's timetable: a subject goes on every day", () => {
  const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
  const firsts = () => DAYS.map((d) => slot(d, 1, "8:30 AM to 9:10 AM").getAttribute("aria-label")!.split(": ")[1]);
  const games = { subjectId: "games", subjectName: "Karate", subjectCode: null, category: "activity" as const, periodsPerWeek: 0, blockSize: 1, teacherId: "dev", group: null };

  it("put in an empty period, it is in that period of every day, not saved yet; nothing else moves", async () => {
    const { calls, user } = openPage();
    await screen.findByRole("table", { name: "Weekly timetable" });
    await put(user, MON1(), "English");
    expect(firsts()).toEqual(["ENG", "ENG", "ENG", "ENG", "ENG"]);
    expect(MON2()).toHaveAccessibleName(/empty$/);
    expect(screen.getByText("5 filled · 35 empty")).toBeInTheDocument();
    expect(screen.getByText("Not saved")).toBeInTheDocument();
    expect(puts(calls)).toHaveLength(0);
  });

  it("changing one day afterwards changes only that day", async () => {
    const { user } = openPage();
    await screen.findByRole("table", { name: "Weekly timetable" });
    await put(user, MON1(), "English");
    await put(user, TUE1(), "Mathematics");
    expect(firsts()).toEqual(["ENG", "Mathematics", "ENG", "ENG", "ENG"]);
  });

  it("a day that already has a lesson in that period keeps it", async () => {
    const { user } = openPage({ ...GRID, exists: true, cells: [{ day: 3, period: 1, lessons: [lesson("maths")] }] });
    await screen.findByRole("table", { name: "Weekly timetable" });
    await put(user, MON1(), "English");
    expect(firsts()).toEqual(["ENG", "ENG", "Mathematics", "ENG", "ENG"]);
  });

  it("a day its teacher does not come stays empty, and the page says so", async () => {
    const { user } = openPage({ ...GRID, allotments: [...GRID.allotments, games] });
    await screen.findByRole("table", { name: "Weekly timetable" });
    await put(user, TUE1(), "Karate");
    expect(MON1()).toHaveAccessibleName(/empty$/);
    expect(TUE1()).toHaveAccessibleName(/Karate$/);
    expect(await screen.findByText("Karate is not on Monday: its teacher cannot take that period.")).toBeInTheDocument();
  });
});

describe("A class's timetable: choosing the teacher in the box of a period", () => {
  const teachersOf = (subject: string) => screen.findByRole("radiogroup", { name: `Teacher for ${subject}` });

  // Meena teaches Mathematics and English; Dev teaches nothing yet.
  const MEENA_ENGLISH = (view: GridView): GridView => ({ ...view, teachers: view.teachers.map((t) => (t.id === "meena" ? { ...t, subjectIds: ["maths", "english"] } : t)) });

  it("a period with a lesson lists the teachers who teach the subject; one who cannot take it is shown and cannot be picked; a pick goes on that period of the other days too (2026-12-09), and goes with Save", async () => {
    const { calls, user } = openPage(MEENA_ENGLISH(GRID));
    await screen.findByRole("table", { name: "Weekly timetable" });
    await put(user, MON1(), "English");
    // The box stays beside the period and goes on to the teacher: the subject on top, the teachers who teach it under it.
    const group = await teachersOf("English");
    const radios = within(group).getAllByRole("radio");
    expect(radios.map((r) => r.getAttribute("aria-label"))).toEqual(["No teacher", "Meena Singh"]);
    expect(radios[0]).toBeChecked();
    // The others are one click away, with why one of them cannot take the period.
    await user.click(screen.getByRole("button", { name: "Show all teachers (1 more)" }));
    const all = within(await teachersOf("English")).getAllByRole("radio");
    expect(all.map((r) => r.getAttribute("aria-label"))).toEqual(["No teacher", "Meena Singh", "Dev Patel"]);
    expect(all[2]).toBeDisabled();
    expect(all[2]).toHaveTextContent("Dev Patel does not come on Monday");
    await user.click(all[1]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(MON1()).toHaveTextContent("Meena Singh");
    expect(TUE1()).toHaveTextContent("Meena Singh");
    await user.click(screen.getByRole("button", { name: "Save the timetable" }));
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    const sent = (puts(calls)[0].body as { cells: GridCell[] }).cells;
    expect(sent.find((c) => c.day === 1)!.lessons[0].teacherId).toBe("meena");
    expect(sent.find((c) => c.day === 2)!.lessons[0].teacherId).toBe("meena");
  });

  it("only the teachers who teach the subject are listed (and the usual teacher): the school's others are behind Show all teachers, which can be undone", async () => {
    const { user } = openPage(GRID);
    await screen.findByRole("table", { name: "Weekly timetable" });
    await put(user, MON1(), "English");
    // Nobody is set to teach English here: only No teacher, and a word about it.
    expect(within(await teachersOf("English")).getAllByRole("radio").map((r) => r.getAttribute("aria-label"))).toEqual(["No teacher"]);
    expect(screen.getByText("No teacher is set to teach English yet.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show all teachers (2 more)" }));
    expect(within(await teachersOf("English")).getAllByRole("radio").map((r) => r.getAttribute("aria-label"))).toEqual(["No teacher", "Dev Patel", "Meena Singh"]);
    await user.click(screen.getByRole("button", { name: "Only teachers of English" }));
    expect(within(await teachersOf("English")).getAllByRole("radio")).toHaveLength(1);
  });

  it("the box goes from the subject to its teacher at once: a click on a subject selects it, and the teachers show under it with the subject kept on top", async () => {
    const { user } = openPage(MEENA_ENGLISH(GRID));
    await screen.findByRole("table", { name: "Weekly timetable" });
    await user.click(MON1());
    await user.click(await screen.findByRole("option", { name: "English" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByRole("listbox", { name: "Subjects" })).not.toBeInTheDocument();
    expect(within(dialog).getByText("Subject")).toBeInTheDocument();
    expect(within(dialog).getByText("English")).toBeInTheDocument();
    expect(within(dialog).getByText("Teacher")).toBeInTheDocument();
    // The teacher step has the keys: Escape closes the box from where the focus is.
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(MON1()).toHaveAccessibleName(/ENG$/);
  });

  it("opens with the teacher the period has now, and can go back to no teacher", async () => {
    const { user } = openPage({ ...GRID, exists: true, cells: [{ day: 1, period: 1, lessons: [{ subjectId: "english", teacherId: "meena", room: null }] }] });
    await screen.findByRole("table", { name: "Weekly timetable" });
    await user.click(MON1());
    const group = await teachersOf("English");
    expect(within(group).getByRole("radio", { name: "Meena Singh" })).toBeChecked();
    await user.click(within(group).getByRole("radio", { name: "No teacher" }));
    await waitFor(() => expect(MON1()).toHaveTextContent("no teacher"));
  });

  it("a subject with a usual teacher starts on them", async () => {
    const { user } = openPage({ ...GRID, exists: true, cells: [{ day: 1, period: 1, lessons: [lesson("maths")] }] });
    await screen.findByRole("table", { name: "Weekly timetable" });
    await user.click(MON1());
    const group = await teachersOf("Mathematics");
    expect(within(group).getByRole("radio", { name: "Meena Singh" })).toBeChecked();
    expect(within(group).getByRole("radio", { name: "Meena Singh" })).toHaveTextContent("Usual teacher");
  });

  it("says so when the school has no teacher", async () => {
    const { user } = openPage({ ...GRID, teachers: [], exists: true, cells: [{ day: 1, period: 1, lessons: [lesson("english")] }] });
    await screen.findByRole("table", { name: "Weekly timetable" });
    await user.click(MON1());
    // Said in the toolbar too; the box says it where the teachers would be.
    const inBox = await screen.findByRole("dialog", { name: /: choose the subject$/ });
    expect(await within(inBox).findByText("No teacher available in your school")).toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: /^Teacher for / })).not.toBeInTheDocument();
  });

  it("an empty period asks only for the subject", async () => {
    const { user } = openPage();
    await screen.findByRole("table", { name: "Weekly timetable" });
    await user.click(MON1());
    await screen.findByRole("option", { name: "English" });
    expect(screen.queryByRole("radiogroup", { name: /^Teacher for / })).not.toBeInTheDocument();
    expect(screen.queryByText("No teacher available in your school")).not.toBeInTheDocument();
  });

  it("a choice of several subjects keeps its own window for a teacher each", async () => {
    const a = { subjectId: "sanskrit", subjectName: "Sanskrit", subjectCode: null, category: "academic" as const, periodsPerWeek: 3, blockSize: 1, teacherId: null, group: "Third language" };
    const b = { ...a, subjectId: "french", subjectName: "French" };
    const { user } = openPage({ ...GRID, allotments: [...GRID.allotments, a, b], exists: true, cells: [{ day: 1, period: 1, lessons: [lesson("sanskrit"), lesson("french")] }] });
    await screen.findByRole("table", { name: "Weekly timetable" });
    await user.click(MON1());
    expect(await screen.findByRole("button", { name: "Teacher & room" })).toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: /^Teacher for / })).not.toBeInTheDocument();
  });
});

describe("A Pre-Primary class: its class teacher takes the periods with no teacher, and a whole day of one subject (2026-11-10; the Mother teacher box went 2026-11-17)", () => {
  const PP_STRUCTURE: AcademicStructure = { ...STRUCTURE, departments: [{ id: "d0", name: "Pre-Primary", classCount: 1 }], classes: [{ ...STRUCTURE.classes[0], departmentId: "d0" }] };
  const classTeacher = (body: unknown) => {
    const b = body as { classId: string; sectionId: string | null; teacherId: string | null };
    const teacher = b.teacherId ? { id: b.teacherId, name: b.teacherId === "meena" ? "Meena Singh" : "Dev Patel" } : null;
    return { classId: b.classId, sectionId: b.sectionId, label: "Class 5 - A", teacher };
  };
  const openPP = (view: GridView = GRID, extra: Record<string, Handler> = {}) => openPage(view, { "GET /academics/structure": () => PP_STRUCTURE, "GET /staff/teachers": () => ({ items: [MEENA, DEV] }), "PUT /staff/class-teachers": classTeacher, ...extra });
  // The class teacher button is in the toolbar of every class; in a Pre-Primary class the class teacher also takes the periods that have no teacher.
  /** The class teacher's button, in the line of the class's box (2026-12-04). */
  const headBox = (name: string) => screen.findByRole("button", { name });
  const withMeena = (view: GridView): GridView => ({ ...view, classTeacher: { id: "meena", name: "Meena Singh" } });
  const ctPuts = (calls: Call[]) => calls.filter((c) => c.method === "PUT" && c.path === "/staff/class-teachers");

  it("has no Mother teacher box any more: the Class teacher button is the one", async () => {
    openPP();
    await screen.findByRole("table", { name: "Weekly timetable" });
    expect(await headBox("Add class teacher")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mother teacher/ })).not.toBeInTheDocument();
  });

  it("a class of another department has the same Class teacher button and no Whole day in its box", async () => {
    const { calls, user } = openPage();
    await screen.findByRole("table", { name: "Weekly timetable" });
    await waitFor(() => expect(calls.some((c) => c.path === "/academics/structure")).toBe(true));
    expect(await headBox("Add class teacher")).toBeInTheDocument();
    await user.click(MON1());
    await screen.findByRole("option", { name: "English" });
    expect(screen.queryByRole("button", { name: /Mother teacher/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: "Put the subject in" })).not.toBeInTheDocument();
  });

  it("choosing the class teacher keeps them (one request), puts them on the periods with no teacher, and Save keeps them", async () => {
    const cells = [{ day: 1, period: 1, lessons: [lesson("english")] }, { day: 1, period: 2, lessons: [lesson("maths")] }];
    const { calls, user } = openPP({ ...GRID, exists: true, cells });
    await screen.findByRole("table", { name: "Weekly timetable" });
    await user.click(await headBox("Add class teacher"));
    await user.click(await screen.findByRole("option", { name: "Meena Singh" }));
    await waitFor(() => expect(ctPuts(calls)).toHaveLength(1));
    expect(ctPuts(calls)[0].body).toEqual({ classId: "c5", sectionId: "c5-A", teacherId: "meena" });
    await waitFor(() => expect(MON1()).toHaveTextContent("Meena Singh"));
    // Maths keeps its own usual teacher (also Meena here, but not written on the lesson).
    expect(screen.getByText("Not saved")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save the timetable" }));
    await waitFor(() => expect(puts(calls).filter((c) => c.path === "/timetable/grid")).toHaveLength(1));
    const sent = (puts(calls).find((c) => c.path === "/timetable/grid")!.body as { cells: GridCell[] }).cells;
    expect(sent[0].lessons[0]).toMatchObject({ subjectId: "english", teacherId: "meena" });
    expect(sent[1].lessons[0]).toMatchObject({ subjectId: "maths", teacherId: null });
  });

  it("another teacher in place of the class teacher who is there already: a window names them and asks first; Cancel keeps them and sends nothing", async () => {
    const cells = [{ day: 1, period: 1, lessons: [{ ...lesson("english"), teacherId: "meena" }] }];
    const { calls, user } = openPP(withMeena({ ...GRID, exists: true, cells }));
    await screen.findByRole("table", { name: "Weekly timetable" });
    await user.click(await headBox("Class teacher: Meena Singh"));
    await user.click(await screen.findByRole("option", { name: "Dev Patel" }));
    const ask = await screen.findByRole("dialog", { name: "Make Dev Patel the class teacher of Class 5 - A?" });
    expect(ask).toHaveTextContent("Meena Singh will no longer be.");
    expect(ctPuts(calls)).toHaveLength(0);

    await user.click(within(ask).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Make Dev Patel the class teacher of Class 5 - A?" })).not.toBeInTheDocument());
    expect(ctPuts(calls)).toHaveLength(0);
    expect(await headBox("Class teacher: Meena Singh")).toBeInTheDocument();
    expect(MON1()).toHaveTextContent("Meena Singh");

    await user.click(await headBox("Class teacher: Meena Singh"));
    await user.click(await screen.findByRole("option", { name: "Dev Patel" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Make Dev Patel the class teacher of Class 5 - A?" })).getByRole("button", { name: "Make class teacher" }));
    await waitFor(() => expect(ctPuts(calls)).toHaveLength(1));
    expect(ctPuts(calls)[0].body).toEqual({ classId: "c5", sectionId: "c5-A", teacherId: "dev" });
    await waitFor(() => expect(MON1()).toHaveTextContent("Dev Patel"));
    expect(await headBox("Class teacher: Dev Patel")).toBeInTheDocument();
  });

  it("No class teacher (2026-11-17): asks first, then takes them away; the periods that had them have no teacher until Save, and the button says Add class teacher again", async () => {
    const cells = [{ day: 1, period: 1, lessons: [{ ...lesson("english"), teacherId: "meena" }] }];
    const { calls, user } = openPP(withMeena({ ...GRID, exists: true, cells }));
    await screen.findByRole("table", { name: "Weekly timetable" });
    expect(MON1()).toHaveTextContent("Meena Singh");
    await user.click(await headBox("Class teacher: Meena Singh"));
    await user.click(await screen.findByRole("button", { name: "No class teacher" }));
    const ask = await screen.findByRole("dialog", { name: "Take Meena Singh off as the class teacher of Class 5 - A?" });
    expect(ctPuts(calls)).toHaveLength(0);
    await user.click(within(ask).getByRole("button", { name: "Take off" }));
    await waitFor(() => expect(ctPuts(calls)).toHaveLength(1));
    expect(ctPuts(calls)[0].body).toEqual({ classId: "c5", sectionId: "c5-A", teacherId: null });
    expect(await headBox("Add class teacher")).toBeInTheDocument();
    await waitFor(() => expect(MON1()).toHaveTextContent("no teacher"));
    expect(screen.getByText("Not saved")).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "A note" })).toHaveTextContent("The periods that had Meena Singh have no teacher now.");
  });

  it("with a mother teacher, a subject put in (this period, all week) has her on every day it goes on", async () => {
    const { user } = openPP(withMeena(GRID));
    await screen.findByRole("table", { name: "Weekly timetable" });
    // The box says how far the subject goes (the whole day is the usual answer in a Pre-Primary class).
    await user.click(MON1());
    await user.click(within(await screen.findByRole("radiogroup", { name: "Put the subject in" })).getByRole("radio", { name: "This period" }));
    await user.click(await screen.findByRole("option", { name: "English" }));
    for (const d of ["Monday", "Tuesday", "Friday"]) expect(slot(d, 1, "8:30 AM to 9:10 AM")).toHaveTextContent("Meena Singh");
  });

  it("the box puts a subject in the whole day by default: every period of that day, the other days left as they are", async () => {
    const { user } = openPP(withMeena(GRID));
    await screen.findByRole("table", { name: "Weekly timetable" });
    await user.click(MON1());
    const how = await screen.findByRole("radiogroup", { name: "Put the subject in" });
    expect(within(how).getAllByRole("radio").map((r) => r.textContent)).toEqual(["This period", "Half Monday", "Whole Monday"]);
    expect(within(how).getByRole("radio", { name: "Whole Monday" })).toBeChecked();
    await user.click(within(how).getByRole("radio", { name: "Whole Monday" }));
    await user.click(screen.getByRole("option", { name: "English" }));
    expect(slot("Monday", 1, "8:30 AM to 9:10 AM")).toHaveAccessibleName(/ENG$/);
    expect(slot("Monday", 8, "1:40 PM to 2:20 PM")).toHaveAccessibleName(/ENG$/);
    expect(slot("Monday", 8, "1:40 PM to 2:20 PM")).toHaveTextContent("Meena Singh");
    expect(TUE1()).toHaveAccessibleName(/empty$/);
    expect(screen.getByText("8 filled · 32 empty")).toBeInTheDocument();
  });

  it("a whole day replaces what the day had, even when the period picked already has that subject", async () => {
    const { user } = openPP({ ...GRID, exists: true, cells: [{ day: 1, period: 1, lessons: [lesson("english")] }, { day: 1, period: 2, lessons: [lesson("maths")] }] });
    await screen.findByRole("table", { name: "Weekly timetable" });
    await user.click(MON1());
    await user.click(within(await screen.findByRole("radiogroup", { name: "Put the subject in" })).getByRole("radio", { name: "Whole Monday" }));
    // The period has English, so the box is on its teacher: Change goes to the list.
    await user.click(screen.getByRole("button", { name: "Change" }));
    await user.click(screen.getByRole("option", { name: "English" }));
    expect(MON2()).toHaveAccessibleName(/ENG$/);
  });

  it("the box names the class teacher first in its list of teachers", async () => {
    const { user } = openPP(withMeena({ ...GRID, exists: true, cells: [{ day: 1, period: 1, lessons: [lesson("english")] }] }));
    await screen.findByRole("table", { name: "Weekly timetable" });
    await user.click(MON1());
    // Meena is the class's class teacher, so she is listed first whether or not she teaches English; Dev (who does not) is behind Show all teachers.
    const radios = within(await screen.findByRole("radiogroup", { name: "Teacher for English" })).getAllByRole("radio");
    expect(radios.map((r) => r.getAttribute("aria-label"))).toEqual(["No teacher", "Meena Singh"]);
    expect(radios[1]).toHaveTextContent("Class teacher");
    await user.click(screen.getByRole("button", { name: "Show all teachers (1 more)" }));
    expect(within(await screen.findByRole("radiogroup", { name: "Teacher for English" })).getAllByRole("radio").map((r) => r.getAttribute("aria-label"))).toEqual(["No teacher", "Meena Singh", "Dev Patel"]);
  });

  it("periods left with no teacher (copied from another section, say) are given her in one click", async () => {
    const cells = [{ day: 1, period: 1, lessons: [lesson("english")] }, { day: 2, period: 1, lessons: [lesson("english")] }];
    const { user } = openPP(withMeena({ ...GRID, exists: true, cells }));
    await screen.findByRole("table", { name: "Weekly timetable" });
    await user.click(await screen.findByRole("button", { name: "Put Meena Singh on 2 periods with no teacher" }));
    expect(MON1()).toHaveTextContent("Meena Singh");
    expect(TUE1()).toHaveTextContent("Meena Singh");
    expect(screen.queryByRole("button", { name: /periods? with no teacher/ })).not.toBeInTheDocument();
    expect(screen.getByText("Not saved")).toBeInTheDocument();
  });

  it("says so when the school has no teacher to choose", async () => {
    openPP({ ...GRID, teachers: [] });
    await screen.findByRole("table", { name: "Weekly timetable" });
    expect(await screen.findByText("No teacher available in your school")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mother teacher/ })).not.toBeInTheDocument();
  });

  it("says why when the class teacher could not be kept, and changes nothing", async () => {
    const { calls, user } = openPP({ ...GRID, exists: true, cells: [{ day: 1, period: 1, lessons: [lesson("english")] }] }, { "PUT /staff/class-teachers": server(409, "Meena Singh has left the school.") });
    await screen.findByRole("table", { name: "Weekly timetable" });
    await user.click(await headBox("Add class teacher"));
    await user.click(await screen.findByRole("option", { name: "Meena Singh" }));
    expect(await screen.findByText("Meena Singh has left the school.")).toBeInTheDocument();
    expect(MON1()).toHaveTextContent("no teacher");
    expect(ctPuts(calls)).toHaveLength(1);
    expect(await headBox("Add class teacher")).toBeInTheDocument();
  });
});

describe("Assign class: a teacher given periods on the class's own timetable", () => {
  const ASSIGN = "/school/timetable?class=c5&section=c5-A&teacher=dev";

  it("says who is being assigned, and offers them first for the period clicked", async () => {
    const { calls, user } = openPage(GRID, {}, ASSIGN);
    await screen.findByRole("table", { name: "Weekly timetable" });
    expect(screen.getByRole("status", { name: "Assigning a class" })).toHaveTextContent("Assigning Dev Patel");
    await put(user, TUE1(), "Mathematics");
    const teachers = await screen.findByRole("radiogroup", { name: "Teacher for Mathematics" });
    const first = within(teachers).getAllByRole("radio")[0];
    expect(first).toHaveTextContent("Dev Patel");
    await user.click(first);
    await user.click(screen.getByRole("button", { name: "Save the timetable" }));
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect((puts(calls)[0].body as { cells: GridCell[] }).cells.find((c) => c.day === 2 && c.period === 1)?.lessons[0]).toMatchObject({ subjectId: "maths", teacherId: "dev" });
  });

  it("Done ends it without leaving the class, even with changes not saved", async () => {
    const { router, user } = openPage(GRID, {}, ASSIGN);
    await screen.findByRole("table", { name: "Weekly timetable" });
    await put(user, MON1(), "Mathematics");
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("status", { name: "Assigning a class" })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Save the timetable?" })).not.toBeInTheDocument();
    expect(router.state.location.search).toBe("?class=c5&section=c5-A");
    expect(screen.getByText("Not saved")).toBeInTheDocument();
  });

  it("says nothing of it when the page is opened as usual", async () => {
    openPage();
    await screen.findByRole("table", { name: "Weekly timetable" });
    expect(screen.queryByRole("status", { name: "Assigning a class" })).not.toBeInTheDocument();
  });
});
